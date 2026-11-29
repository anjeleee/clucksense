import { Router } from 'express';
import { z } from 'zod';
import { query, transaction } from '../config/db.js';
import { requireMlApiKey } from '../middleware/auth.js';
import { BEHAVIOR_TYPES, ALERT_DISCLAIMER } from '../constants/domain.js';
import { decryptField } from '../utils/crypto.js';
import { truncateToMinute, truncateToSecond } from '../utils/timezone.js';
import { serializeAlert } from './alerts.js';
import { emitToFarm } from '../realtime/socket.js';
import * as smsService from '../services/smsService.js';
import { HttpError, asyncHandler } from '../utils/httpError.js';
import { logger } from '../utils/logger.js';

const router = Router();
export const CHICKEN_TRACK_REUSE_WINDOW_MS = 10 * 60 * 1000;
export const MAX_ALERT_SNAPSHOT_CHARS = 350_000;

const BASE64_RASTER_DATA_URI_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_LOCAL_DEMO_SNAPSHOT_RE = /^\/brand\/[a-z0-9._-]+\.(jpg|jpeg|png|webp)$/i;

/**
 * Validates optional alert snapshot payload.
 * Accepts compact raster data URIs (JPEG/PNG/WebP <= 350k chars) or safe local demo
 * `/brand/...` asset paths. Explicitly rejects RTSP URLs, arbitrary http(s) URLs, and SVG/XSS payloads.
 */
export function validateSnapshotData(rawValue) {
  if (rawValue === undefined || rawValue === null) return null;
  if (typeof rawValue !== 'string') {
    throw new HttpError(400, 'Invalid snapshot_data format.');
  }
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  if (trimmed.length > MAX_ALERT_SNAPSHOT_CHARS) {
    throw new HttpError(400, 'Alert snapshot exceeds maximum allowed size (250 KB).');
  }

  if (
    BASE64_RASTER_DATA_URI_RE.test(trimmed) ||
    (SAFE_LOCAL_DEMO_SNAPSHOT_RE.test(trimmed) && !trimmed.includes('..'))
  ) {
    return trimmed;
  }

  throw new HttpError(
    400,
    'snapshot_data must be a base64 JPEG/PNG/WebP data URI or safe /brand/ asset path (never an RTSP or external URL).'
  );
}

/**
 * Resolves a chicken row for `(farm_id, camera_id, track_id)` under Migration 004:
 * `(camera_id, track_id)` is no longer unique, so we reuse the most recent chicken row
 * ONLY if its `last_seen` is within the last 10 minutes of the arriving track event;
 * otherwise we insert a brand-new chicken row.
 */
async function resolveOrCreateChickenRow(
  client,
  { farmId, cameraId, trackId, firstSeenDate, detectedAtDate }
) {
  const existingRes = await client.query(
    `SELECT id, first_seen, last_seen
     FROM chickens
     WHERE farm_id = $1
       AND camera_id = $2
       AND track_id = $3
     ORDER BY last_seen DESC
     LIMIT 1`,
    [farmId, cameraId, trackId]
  );

  const existing = existingRes.rows[0] || null;
  if (existing) {
    const existingLastSeenMs = new Date(existing.last_seen).getTime();
    const detectedAtMs = detectedAtDate.getTime();
    const elapsedMs = detectedAtMs - existingLastSeenMs;

    if (
      !Number.isNaN(existingLastSeenMs) &&
      elapsedMs >= -CHICKEN_TRACK_REUSE_WINDOW_MS &&
      elapsedMs <= CHICKEN_TRACK_REUSE_WINDOW_MS
    ) {
      const nextFirstSeen =
        firstSeenDate.getTime() < new Date(existing.first_seen).getTime()
          ? firstSeenDate
          : new Date(existing.first_seen);
      const nextLastSeen =
        detectedAtMs > existingLastSeenMs ? detectedAtDate : new Date(existing.last_seen);

      await client.query(
        `UPDATE chickens
         SET first_seen = $1,
             last_seen = $2
         WHERE id = $3 AND farm_id = $4`,
        [nextFirstSeen, nextLastSeen, existing.id, farmId]
      );

      return existing.id;
    }
  }

  const createdRes = await client.query(
    `INSERT INTO chickens (farm_id, camera_id, track_id, first_seen, last_seen)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [farmId, cameraId, trackId, firstSeenDate, detectedAtDate]
  );

  return createdRes.rows[0].id;
}

const trailPointSchema = z.object({
  t: z.string().datetime({ offset: true }).optional(),
  timestamp: z.string().datetime({ offset: true }).optional(),
  x: z.number().finite(),
  y: z.number().finite(),
  speed: z.number().min(0).finite().optional()
});

const mlAlertSchema = z.object({
  camera_id: z.string().uuid().optional(),
  cameraId: z.string().uuid().optional(),
  track_id: z.number().int().min(0).optional(),
  trackId: z.number().int().min(0).optional(),
  behavior_type: z.enum(BEHAVIOR_TYPES).optional(),
  behaviorType: z.enum(BEHAVIOR_TYPES).optional(),
  alertTypeCode: z.enum(BEHAVIOR_TYPES).optional(),
  detected_at: z.string().datetime({ offset: true }).optional(),
  detectedAt: z.string().datetime({ offset: true }).optional(),
  reconstruction_error: z.number().min(0).optional().nullable(),
  reconstructionError: z.number().min(0).optional().nullable(),
  last_known_x: z.number().finite().optional().nullable(),
  lastKnownX: z.number().finite().optional().nullable(),
  last_known_y: z.number().finite().optional().nullable(),
  lastKnownY: z.number().finite().optional().nullable(),
  trail: z.array(trailPointSchema).max(300).optional(),
  chicken_count: z.number().int().min(0).max(100_000).optional(),
  chickenCount: z.number().int().min(0).max(100_000).optional(),
  snapshot_data: z.string().max(400_000).optional().nullable(),
  snapshotData: z.string().max(400_000).optional().nullable()
});

const mlCountSchema = z.object({
  camera_id: z.string().uuid().optional(),
  cameraId: z.string().uuid().optional(),
  chicken_count: z.number().int().min(0).max(100_000).optional(),
  chickenCount: z.number().int().min(0).max(100_000).optional(),
  timestamp: z.string().datetime({ offset: true }).optional()
});

/**
 * Resolves a camera and derives `farm_id` strictly from the `cameras` table.
 */
async function resolveCameraAndFarm(cameraId) {
  const { rows } = await query(
    `SELECT c.id, c.farm_id, c.name, c.location_label, c.active, c.status
     FROM cameras c
     JOIN farms f ON f.id = c.farm_id
     WHERE c.id = $1`,
    [cameraId]
  );

  if (rows.length === 0) {
    throw new HttpError(404, 'Target camera not found for ML ingestion.');
  }

  return rows[0];
}

/**
 * Downsamples/bounds incoming flagged trail points to AT MOST 1 row per second
 * within `[detectedAt - 59s, detectedAt]` (60 seconds max — never per-frame rows).
 */
export function normalizeFlaggedPreAlertTrail(rawTrail, detectedAtDate) {
  if (!Array.isArray(rawTrail) || rawTrail.length === 0) {
    return { records: [], compactTrail: [] };
  }

  const endSec = truncateToSecond(detectedAtDate);
  const startSec = new Date(endSec.getTime() - 59 * 1000);
  const bySecondEpoch = new Map();

  for (let i = 0; i < rawTrail.length; i += 1) {
    const pt = rawTrail[i];
    const rawTs = pt.t || pt.timestamp;
    const candidateDate = rawTs
      ? truncateToSecond(rawTs)
      : new Date(endSec.getTime() - (rawTrail.length - 1 - i) * 1000);

    if (
      Number.isNaN(candidateDate.getTime()) ||
      candidateDate < startSec ||
      candidateDate > endSec
    ) {
      continue;
    }

    const epochSec = candidateDate.getTime();
    if (!bySecondEpoch.has(epochSec)) {
      bySecondEpoch.set(epochSec, {
        timestamp: candidateDate,
        x: Number(Number(pt.x).toFixed(4)),
        y: Number(Number(pt.y).toFixed(4)),
        speed: Number(Math.max(0, Number(pt.speed ?? 0)).toFixed(4))
      });
    }
  }

  const sorted = [...bySecondEpoch.values()]
    .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
    .slice(-60);

  return {
    records: sorted,
    compactTrail: sorted.map((r) => ({
      t: r.timestamp.toISOString(),
      x: r.x,
      y: r.y,
      speed: r.speed
    }))
  };
}

router.use(requireMlApiKey);

/**
 * GET /api/ml/cameras
 * ML service ONLY (protected by API key header): returns active cameras with decrypted RTSP URLs.
 */
router.get(
  '/cameras',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT c.id, c.farm_id, c.name, c.rtsp_url_encrypted, c.location_label,
              c.active, c.status, c.last_checked_at
       FROM cameras c
       JOIN farms f ON f.id = c.farm_id
       WHERE f.active = TRUE AND c.active = TRUE
       ORDER BY c.farm_id ASC, c.name ASC`
    );

    const cameras = rows.map((r) => ({
      id: r.id,
      farm_id: r.farm_id,
      farmId: r.farm_id,
      name: r.name,
      location_label: r.location_label,
      locationLabel: r.location_label,
      rtsp_url: decryptField(r.rtsp_url_encrypted),
      active: Boolean(r.active),
      status: r.status,
      last_checked_at: r.last_checked_at ?? null
    }));

    res.json({ cameras });
  })
);

/**
 * POST /api/ml/alerts
 * Payload: camera_id, track_id, behavior_type, detected_at, reconstruction_error,
 *          last_known_x, last_known_y, trail, chicken_count.
 * Derives farm_id from camera, saves alert, emits to farm room via Socket.IO,
 * and calls notifyAlert(alert) without ever failing the alert if notifyAlert errors.
 */
router.post(
  '/alerts',
  asyncHandler(async (req, res) => {
    const parsed = mlAlertSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid ML alert JSON.');
    }

    const d = parsed.data;
    const cameraId = d.camera_id ?? d.cameraId;
    const trackId = d.track_id ?? d.trackId;
    const behaviorType = d.behavior_type ?? d.behaviorType ?? d.alertTypeCode;

    if (!cameraId || trackId === undefined || !behaviorType) {
      throw new HttpError(
        400,
        'Fields camera_id, track_id, and behavior_type are required.'
      );
    }

    // Derive farm_id strictly from the camera and resolve alert_type in parallel
    const [camera, alertTypeRes] = await Promise.all([
      resolveCameraAndFarm(cameraId),
      query('SELECT id, code, description, rule_summary FROM alert_types WHERE code = $1', [
        behaviorType
      ])
    ]);
    const detectedAtDate = truncateToSecond(d.detected_at ?? d.detectedAt ?? new Date());
    const reconstructionError =
      d.reconstruction_error !== undefined
        ? d.reconstruction_error
        : d.reconstructionError ?? null;
    const chickenCount = d.chicken_count ?? d.chickenCount ?? 0;
    const rawSnapshot = d.snapshot_data !== undefined ? d.snapshot_data : d.snapshotData;
    const snapshotData = validateSnapshotData(rawSnapshot);

    if (alertTypeRes.rows.length === 0) {
      throw new HttpError(400, `Alert type "${behaviorType}" is not registered in alert_types.`);
    }
    const alertType = alertTypeRes.rows[0];

    const { records, compactTrail } = normalizeFlaggedPreAlertTrail(
      d.trail || [],
      detectedAtDate
    );

    const lastTrailPoint = records.length > 0 ? records[records.length - 1] : null;
    const firstSeenDate = records.length > 0 ? records[0].timestamp : detectedAtDate;
    const lastKnownX =
      d.last_known_x ?? d.lastKnownX ?? lastTrailPoint?.x ?? null;
    const lastKnownY =
      d.last_known_y ?? d.lastKnownY ?? lastTrailPoint?.y ?? null;

    // 1. Save flagged chicken (reusing existing track only within 10 min), 60s 1Hz tracking_records, and alert
    const inserted = await transaction(async (client) => {
      const chickenId = await resolveOrCreateChickenRow(client, {
        farmId: camera.farm_id,
        cameraId: camera.id,
        trackId,
        firstSeenDate,
        detectedAtDate
      });

      // Single batched multi-row INSERT instead of up to 60 sequential round-trips to Supabase
      if (records.length > 0) {
        const valueClauses = [];
        const batchParams = [];
        for (const rec of records) {
          const offset = batchParams.length;
          valueClauses.push(
            `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7})`
          );
          batchParams.push(
            camera.farm_id,
            chickenId,
            camera.id,
            rec.timestamp,
            rec.x,
            rec.y,
            rec.speed
          );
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
          camera.farm_id,
          camera.id,
          chickenId,
          trackId,
          alertType.id,
          detectedAtDate,
          reconstructionError,
          lastKnownX,
          lastKnownY,
          JSON.stringify(compactTrail),
          chickenCount,
          snapshotData
        ]
      );

      await client.query(
        `UPDATE cameras SET status = 'online', last_checked_at = NOW() WHERE id = $1`,
        [camera.id]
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

    // 2. Emit by Socket.IO ONLY to that farm's room
    emitToFarm(camera.farm_id, 'alert:new', { alert });

    // 3. Call notifyAlert(alert) stub — failures must NEVER block or fail the alert
    try {
      await smsService.notifyAlert(alert);
    } catch (err) {
      logger.warn('notifyAlert failed without blocking alert', err);
    }

    res.status(201).json({
      disclaimer: ALERT_DISCLAIMER,
      alert,
      trackingRecordsWritten: records.length
    });
  })
);

/**
 * POST /api/ml/counts
 * Derives farm_id from camera_id and samples camera_counts once per minute.
 */
router.post(
  '/counts',
  asyncHandler(async (req, res) => {
    const parsed = mlCountSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid ML count JSON.');
    }

    const d = parsed.data;
    const cameraId = d.camera_id ?? d.cameraId;
    const chickenCount = d.chicken_count ?? d.chickenCount;

    if (!cameraId || chickenCount === undefined) {
      throw new HttpError(400, 'Fields camera_id and chicken_count are required.');
    }

    const camera = await resolveCameraAndFarm(cameraId);
    const minuteBucket = truncateToMinute(d.timestamp || new Date());

    const { rows } = await query(
      `INSERT INTO camera_counts (farm_id, camera_id, "timestamp", chicken_count)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (camera_id, "timestamp") DO UPDATE
         SET chicken_count = EXCLUDED.chicken_count
       RETURNING id, farm_id, camera_id, "timestamp", chicken_count`,
      [camera.farm_id, camera.id, minuteBucket, chickenCount]
    );

    await query(
      `UPDATE cameras SET status = 'online', last_checked_at = NOW() WHERE id = $1`,
      [camera.id]
    );

    const countPayload = {
      id: rows[0].id,
      farmId: camera.farm_id,
      cameraId: camera.id,
      cameraName: camera.name,
      locationLabel: camera.location_label,
      chickenCount: Number(rows[0].chicken_count),
      timestamp: rows[0].timestamp
    };

    emitToFarm(camera.farm_id, 'counts:updated', { count: countPayload });

    res.status(201).json({ count: countPayload });
  })
);

export default router;
