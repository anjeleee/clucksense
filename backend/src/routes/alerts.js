import { Router } from 'express';
import { z } from 'zod';
import { query, transaction } from '../config/db.js';
import { requireAuth, resolveScopedFarmId } from '../middleware/auth.js';
import {
  BEHAVIOR_TYPES,
  BEHAVIOR_META,
  ALERT_DISCLAIMER
} from '../constants/domain.js';
import { formatInManila, truncateToSecond } from '../utils/timezone.js';
import { emitToFarm } from '../realtime/socket.js';
import { HttpError, asyncHandler } from '../utils/httpError.js';

const router = Router();
const uuidSchema = z.string().uuid('Invalid UUID');
const TRACK_REUSE_WINDOW_MS = 10 * 60 * 1000;

export const CHECK_STATUSES = ['new', 'checking', 'checked'];

const alertCheckSchema = z.object({
  farmId: z.string().uuid().optional(),
  status: z.enum(CHECK_STATUSES),
  note: z.string().trim().max(500).optional().nullable()
});

const simulateAlertSchema = z.object({
  farmId: z.string().uuid().optional(),
  cameraId: z.string().uuid('Valid cameraId is required'),
  behaviorType: z.enum(BEHAVIOR_TYPES),
  trackId: z.number().int().min(1).max(999_999).optional(),
  lastKnownX: z.number().min(0).max(1).optional(),
  lastKnownY: z.number().min(0).max(1).optional(),
  chickenCount: z.number().int().min(0).max(100_000).optional()
});

/**
 * Parses a YYYY-MM-DD calendar date (interpreted in Asia/Manila UTC+8) or full ISO timestamp.
 */
export function parseManilaDateBound(rawValue, endOfDay = false) {
  if (!rawValue || typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const suffix = endOfDay ? 'T23:59:59.999+08:00' : 'T00:00:00.000+08:00';
    const d = new Date(`${trimmed}${suffix}`);
    if (Number.isNaN(d.getTime())) {
      throw new HttpError(400, `Invalid date filter "${trimmed}".`);
    }
    return d;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new HttpError(400, `Invalid timestamp filter "${trimmed}".`);
  }
  return parsed;
}

/**
 * Serializes an alert row. Never exposes which users received an SMS.
 */
export function serializeAlert(row) {
  const code = row.alert_type_code || 'unclassified';
  const meta = BEHAVIOR_META[code] || BEHAVIOR_META.unclassified;

  let parsedTrail = [];
  if (Array.isArray(row.trail)) {
    parsedTrail = row.trail;
  } else if (typeof row.trail === 'string') {
    try {
      parsedTrail = JSON.parse(row.trail);
    } catch {
      parsedTrail = [];
    }
  }

  return {
    id: row.id,
    farmId: row.farm_id,
    cameraId: row.camera_id,
    cameraName: row.camera_name || null,
    locationLabel: row.location_label || null,
    chickenId: row.chicken_id || null,
    trackId: Number(row.track_id),
    alertTypeId: Number(row.alert_type_id),
    behaviorType: code,
    behaviorLabel: meta.label,
    alertDescription: row.alert_type_description || meta.guidance,
    ruleSummary: row.alert_type_rule_summary || null,
    inspectionGuidance: meta.guidance,
    disclaimer: ALERT_DISCLAIMER,
    detectedAt: row.detected_at,
    detectedAtManila: formatInManila(row.detected_at),
    reconstructionError:
      row.reconstruction_error !== null && row.reconstruction_error !== undefined
        ? Number(row.reconstruction_error)
        : null,
    lastKnownX:
      row.last_known_x !== null && row.last_known_x !== undefined
        ? Number(row.last_known_x)
        : null,
    lastKnownY:
      row.last_known_y !== null && row.last_known_y !== undefined
        ? Number(row.last_known_y)
        : null,
    trail: parsedTrail,
    chickenCount: Number(row.chicken_count ?? 0),
    checkStatus: CHECK_STATUSES.includes(row.check_status) ? row.check_status : 'new',
    checkedBy: row.check_updated_by || null,
    checkedByUsername: row.check_updated_by_username || null,
    checkedAt: row.check_updated_at || null,
    checkedAtManila: row.check_updated_at ? formatInManila(row.check_updated_at) : null,
    checkNote: row.check_note || null,
    snapshotData: row.snapshot_data || null,
    hasSnapshot: Boolean(row.snapshot_data)
  };
}

router.get(
  '/types',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      'SELECT id, code, description, rule_summary FROM alert_types ORDER BY id ASC'
    );
    res.json({
      alertTypes: rows.map((r) => ({
        id: Number(r.id),
        code: r.code,
        description: r.description,
        ruleSummary: r.rule_summary
      }))
    });
  })
);

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const farmId = resolveScopedFarmId(req, { required: false });

    const conditions = [];
    const params = [];

    if (farmId) {
      params.push(farmId);
      conditions.push(`a.farm_id = $${params.length}`);
    }

    const codeFilter =
      req.query.behaviorType || req.query.behavior_type || req.query.alertTypeCode;
    if (codeFilter) {
      if (!BEHAVIOR_TYPES.includes(codeFilter)) {
        throw new HttpError(400, 'Invalid behaviorType filter.');
      }
      params.push(codeFilter);
      conditions.push(`at.code = $${params.length}`);
    }

    const cameraFilter = req.query.cameraId || req.query.camera_id;
    if (cameraFilter) {
      if (!uuidSchema.safeParse(cameraFilter).success) {
        throw new HttpError(400, 'Invalid cameraId filter.');
      }
      params.push(cameraFilter);
      conditions.push(`a.camera_id = $${params.length}`);
    }

    const checkStatusFilter =
      req.query.checkStatus || req.query.check_status || req.query.status;
    if (checkStatusFilter) {
      const normalizedStatus = String(checkStatusFilter).trim().toLowerCase();
      if (normalizedStatus === 'new') {
        conditions.push(`COALESCE(ac.status, 'new') = 'new'`);
      } else if (normalizedStatus === 'checking') {
        conditions.push(`ac.status = 'checking'`);
      } else if (normalizedStatus === 'checked') {
        conditions.push(`ac.status = 'checked'`);
      } else if (normalizedStatus === 'unchecked') {
        conditions.push(`COALESCE(ac.status, 'new') <> 'checked'`);
      } else {
        throw new HttpError(
          400,
          'Invalid checkStatus filter. Allowed values: new, checking, checked, unchecked.'
        );
      }
    }

    // Date filters (single `date` YYYY-MM-DD in Asia/Manila, or `startDate`/`from` & `endDate`/`to`)
    if (req.query.date) {
      const dayStart = parseManilaDateBound(String(req.query.date), false);
      const dayEnd = parseManilaDateBound(String(req.query.date), true);
      params.push(dayStart);
      conditions.push(`a.detected_at >= $${params.length}`);
      params.push(dayEnd);
      conditions.push(`a.detected_at <= $${params.length}`);
    } else {
      const fromRaw = req.query.startDate || req.query.from;
      const toRaw = req.query.endDate || req.query.to;
      if (fromRaw) {
        params.push(parseManilaDateBound(String(fromRaw), false));
        conditions.push(`a.detected_at >= $${params.length}`);
      }
      if (toRaw) {
        params.push(parseManilaDateBound(String(toRaw), true));
        conditions.push(`a.detected_at <= $${params.length}`);
      }
    }

    const limit = Math.min(Math.max(Number(req.query.limit || 20), 1), 100);
    const page = Math.max(Number(req.query.page || 1), 1);
    const offset =
      req.query.offset !== undefined
        ? Math.max(Number(req.query.offset), 0)
        : (page - 1) * limit;

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countRes = await query(
      `SELECT COUNT(*) AS total
       FROM alerts a
       JOIN alert_types at ON at.id = a.alert_type_id
       LEFT JOIN alert_checks ac ON ac.alert_id = a.id
       ${whereClause}`,
      params
    );
    const total = Number(countRes.rows[0]?.total || 0);

    const uncheckedParams = [];
    const uncheckedWhere = farmId
      ? (() => {
          uncheckedParams.push(farmId);
          return `WHERE a.farm_id = $1 AND COALESCE(ac.status, 'new') <> 'checked'`;
        })()
      : `WHERE COALESCE(ac.status, 'new') <> 'checked'`;
    const uncheckedRes = await query(
      `SELECT COUNT(*) AS unchecked_total
       FROM alerts a
       LEFT JOIN alert_checks ac ON ac.alert_id = a.id
       ${uncheckedWhere}`,
      uncheckedParams
    );
    const uncheckedTotal = Number(uncheckedRes.rows[0]?.unchecked_total || 0);

    const listParams = [...params, limit, offset];
    const { rows } = await query(
      `SELECT a.id, a.farm_id, a.camera_id, a.chicken_id, a.track_id, a.alert_type_id,
              a.detected_at, a.reconstruction_error, a.last_known_x, a.last_known_y,
              a.trail, a.chicken_count, a.snapshot_data,
              at.code AS alert_type_code,
              at.description AS alert_type_description,
              at.rule_summary AS alert_type_rule_summary,
              c.name AS camera_name,
              c.location_label,
              ac.status AS check_status,
              ac.updated_by AS check_updated_by,
              ac.updated_by_username AS check_updated_by_username,
              ac.note AS check_note,
              ac.updated_at AS check_updated_at
       FROM alerts a
       JOIN alert_types at ON at.id = a.alert_type_id
       JOIN cameras c ON c.id = a.camera_id AND c.farm_id = a.farm_id
       LEFT JOIN alert_checks ac ON ac.alert_id = a.id
       ${whereClause}
       ORDER BY a.detected_at DESC
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );

    res.json({
      disclaimer: ALERT_DISCLAIMER,
      page,
      limit,
      total,
      uncheckedTotal,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      alerts: rows.map(serializeAlert)
    });
  })
);

router.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!uuidSchema.safeParse(req.params.id).success) {
      throw new HttpError(400, 'Invalid alert ID.');
    }

    const farmId = resolveScopedFarmId(req, { required: false });
    const params = [req.params.id];
    let farmCondition = '';
    if (farmId) {
      params.push(farmId);
      farmCondition = 'AND a.farm_id = $2';
    }

    const { rows } = await query(
      `SELECT a.id, a.farm_id, a.camera_id, a.chicken_id, a.track_id, a.alert_type_id,
              a.detected_at, a.reconstruction_error, a.last_known_x, a.last_known_y,
              a.trail, a.chicken_count, a.snapshot_data,
              at.code AS alert_type_code,
              at.description AS alert_type_description,
              at.rule_summary AS alert_type_rule_summary,
              c.name AS camera_name,
              c.location_label,
              ac.status AS check_status,
              ac.updated_by AS check_updated_by,
              ac.updated_by_username AS check_updated_by_username,
              ac.note AS check_note,
              ac.updated_at AS check_updated_at
       FROM alerts a
       JOIN alert_types at ON at.id = a.alert_type_id
       JOIN cameras c ON c.id = a.camera_id AND c.farm_id = a.farm_id
       LEFT JOIN alert_checks ac ON ac.alert_id = a.id
       WHERE a.id = $1 ${farmCondition}`,
      params
    );

    if (rows.length === 0) {
      throw new HttpError(404, 'Alert not found.');
    }

    const alert = serializeAlert(rows[0]);

    let trackingRecords = [];
    if (alert.chickenId) {
      const windowStart = new Date(new Date(alert.detectedAt).getTime() - 60_000);
      const trRes = await query(
        `SELECT id, chicken_id, camera_id, "timestamp", center_x, center_y, speed
         FROM tracking_records
         WHERE farm_id = $1
           AND chicken_id = $2
           AND "timestamp" >= $3
           AND "timestamp" <= $4
         ORDER BY "timestamp" ASC`,
        [alert.farmId, alert.chickenId, windowStart, new Date(alert.detectedAt)]
      );
      trackingRecords = trRes.rows.map((tr) => ({
        id: tr.id,
        chickenId: tr.chicken_id,
        cameraId: tr.camera_id,
        timestamp: tr.timestamp,
        centerX: Number(tr.center_x),
        centerY: Number(tr.center_y),
        speed: Number(tr.speed)
      }));
    }

    res.json({ alert, trackingRecords });
  })
);

/**
 * PUT /api/alerts/:id/check
 * Shared farm-wide alert check workflow for staff, managers, and super_admin
 * (strictly scoped to the caller's farm). Updates `alert_checks` status
 * (`new`, `checking`, `checked`) and optional shift handoff note, then broadcasts
 * `alert:updated` to the farm room via Socket.IO.
 */
router.put(
  '/:id/check',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!uuidSchema.safeParse(req.params.id).success) {
      throw new HttpError(400, 'Invalid alert ID.');
    }

    const parsed = alertCheckSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid alert check update.');
    }

    const farmId = resolveScopedFarmId(req, { required: false });
    const lookupParams = [req.params.id];
    let farmCondition = '';
    if (farmId) {
      lookupParams.push(farmId);
      farmCondition = 'AND a.farm_id = $2';
    }

    const existingRes = await query(
      `SELECT a.id, a.farm_id, ac.note AS existing_note
       FROM alerts a
       LEFT JOIN alert_checks ac ON ac.alert_id = a.id
       WHERE a.id = $1 ${farmCondition}`,
      lookupParams
    );

    if (existingRes.rows.length === 0) {
      throw new HttpError(404, 'Alert not found.');
    }

    const target = existingRes.rows[0];
    const hasExplicitNote = Object.prototype.hasOwnProperty.call(req.body, 'note');
    const nextNote = hasExplicitNote
      ? parsed.data.note
        ? parsed.data.note.trim()
        : null
      : target.existing_note || null;

    await query(
      `INSERT INTO alert_checks (
         alert_id, farm_id, status, updated_by, updated_by_username, note, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (alert_id) DO UPDATE
         SET status = EXCLUDED.status,
             updated_by = EXCLUDED.updated_by,
             updated_by_username = EXCLUDED.updated_by_username,
             note = EXCLUDED.note,
             updated_at = NOW()`,
      [target.id, target.farm_id, parsed.data.status, req.user.id, req.user.username, nextNote]
    );

    const updatedRes = await query(
      `SELECT a.id, a.farm_id, a.camera_id, a.chicken_id, a.track_id, a.alert_type_id,
              a.detected_at, a.reconstruction_error, a.last_known_x, a.last_known_y,
              a.trail, a.chicken_count, a.snapshot_data,
              at.code AS alert_type_code,
              at.description AS alert_type_description,
              at.rule_summary AS alert_type_rule_summary,
              c.name AS camera_name,
              c.location_label,
              ac.status AS check_status,
              ac.updated_by AS check_updated_by,
              ac.updated_by_username AS check_updated_by_username,
              ac.note AS check_note,
              ac.updated_at AS check_updated_at
       FROM alerts a
       JOIN alert_types at ON at.id = a.alert_type_id
       JOIN cameras c ON c.id = a.camera_id AND c.farm_id = a.farm_id
       LEFT JOIN alert_checks ac ON ac.alert_id = a.id
       WHERE a.id = $1 AND a.farm_id = $2`,
      [target.id, target.farm_id]
    );

    const alert = serializeAlert(updatedRes.rows[0]);
    emitToFarm(alert.farmId, 'alert:updated', { alert });

    res.json({ alert });
  })
);

/**
 * POST /api/alerts/simulate
 * Saves a simulated alert triggered from the temporary Mock Pen preview into PostgreSQL
 * (with snapshot + compact pre-alert trail) and broadcasts `alert:new` to all connected
 * devices in the caller's farm room. Never dispatches real SMS credits.
 */
router.post(
  '/simulate',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = simulateAlertSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid simulated alert payload.');
    }

    const farmId = resolveScopedFarmId(req, { required: true });
    const d = parsed.data;

    const [camRes, alertTypeRes] = await Promise.all([
      query(
        `SELECT id, farm_id, name, location_label
         FROM cameras
         WHERE id = $1 AND farm_id = $2`,
        [d.cameraId, farmId]
      ),
      query('SELECT id, code, description, rule_summary FROM alert_types WHERE code = $1', [
        d.behaviorType
      ])
    ]);

    if (camRes.rows.length === 0) {
      throw new HttpError(404, 'Camera not found in your farm.');
    }
    const camera = camRes.rows[0];

    if (alertTypeRes.rows.length === 0) {
      throw new HttpError(400, `Alert type "${d.behaviorType}" is not registered.`);
    }
    const alertType = alertTypeRes.rows[0];

    const detectedAtDate = truncateToSecond(new Date());
    const trackId = d.trackId ?? 101;
    const endX = Number((d.lastKnownX ?? 0.78).toFixed(4));
    const endY = Number((d.lastKnownY ?? 0.42).toFixed(4));
    const chickenCount = d.chickenCount ?? 18;

    const records = [];
    for (let i = 14; i >= 0; i -= 1) {
      const ts = new Date(detectedAtDate.getTime() - i * 1000);
      const frac = (14 - i) / 14;
      const x = Number(
        Math.min(0.95, Math.max(0.05, endX - (1 - frac) * 0.1 + Math.sin(i * 0.7) * 0.015)).toFixed(4)
      );
      const y = Number(
        Math.min(0.95, Math.max(0.05, endY + (1 - frac) * 0.06 + Math.cos(i * 0.6) * 0.015)).toFixed(4)
      );
      const speed =
        d.behaviorType === 'prolonged_inactivity'
          ? 0.005
          : d.behaviorType === 'erratic_movement'
            ? 0.46
            : 0.06;
      records.push({ timestamp: ts, x, y, speed });
    }

    const compactTrail = records.map((r) => ({
      t: r.timestamp.toISOString(),
      x: r.x,
      y: r.y,
      speed: r.speed
    }));
    const firstSeenDate = records[0].timestamp;

    const inserted = await transaction(async (client) => {
      const existingChickenRes = await client.query(
        `SELECT id, first_seen, last_seen
         FROM chickens
         WHERE farm_id = $1 AND camera_id = $2 AND track_id = $3
         ORDER BY last_seen DESC
         LIMIT 1`,
        [farmId, camera.id, trackId]
      );

      let chickenId;
      const existing = existingChickenRes.rows[0] || null;
      if (
        existing &&
        Math.abs(detectedAtDate.getTime() - new Date(existing.last_seen).getTime()) <=
          TRACK_REUSE_WINDOW_MS
      ) {
        chickenId = existing.id;
        await client.query(
          `UPDATE chickens SET last_seen = $1 WHERE id = $2 AND farm_id = $3`,
          [detectedAtDate, chickenId, farmId]
        );
      } else {
        const createdChicken = await client.query(
          `INSERT INTO chickens (farm_id, camera_id, track_id, first_seen, last_seen)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id`,
          [farmId, camera.id, trackId, firstSeenDate, detectedAtDate]
        );
        chickenId = createdChicken.rows[0].id;
      }

      // Single batched multi-row INSERT instead of 15 sequential round-trips to Supabase
      if (records.length > 0) {
        const valueClauses = [];
        const batchParams = [];
        for (const rec of records) {
          const offset = batchParams.length;
          valueClauses.push(
            `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7})`
          );
          batchParams.push(farmId, chickenId, camera.id, rec.timestamp, rec.x, rec.y, rec.speed);
        }
        await client.query(
          `INSERT INTO tracking_records (
             farm_id, chicken_id, camera_id, "timestamp", center_x, center_y, speed
           )
           VALUES ${valueClauses.join(', ')}
           ON CONFLICT (chicken_id, "timestamp") DO NOTHING`,
          batchParams
        );
      }

      const alertInsertRes = await client.query(
        `INSERT INTO alerts (
           farm_id, camera_id, chicken_id, track_id, alert_type_id,
           detected_at, reconstruction_error, last_known_x, last_known_y,
           trail, chicken_count, sms_status, snapshot_data
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, 'none', $12)
         RETURNING *`,
        [
          farmId,
          camera.id,
          chickenId,
          trackId,
          alertType.id,
          detectedAtDate,
          0.118,
          endX,
          endY,
          JSON.stringify(compactTrail),
          chickenCount,
          '/brand/sample-pen-camera.jpg'
        ]
      );

      return alertInsertRes.rows[0];
    });

    const alert = serializeAlert({
      ...inserted,
      alert_type_code: alertType.code,
      alert_type_description: alertType.description,
      alert_type_rule_summary: alertType.rule_summary,
      camera_name: camera.name,
      location_label: camera.location_label,
      check_status: 'new',
      check_updated_by: null,
      check_updated_by_username: null,
      check_note: null,
      check_updated_at: null
    });

    emitToFarm(farmId, 'alert:new', { alert });

    res.status(201).json({
      disclaimer: ALERT_DISCLAIMER,
      alert
    });
  })
);

export default router;
