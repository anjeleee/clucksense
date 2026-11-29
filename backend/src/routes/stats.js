import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { requireAuth, requireRoles, resolveScopedFarmId } from '../middleware/auth.js';
import { BEHAVIOR_TYPES, BEHAVIOR_META } from '../constants/domain.js';
import { getManilaDateString, MANILA_TIMEZONE } from '../utils/timezone.js';
import { parseManilaDateBound } from './alerts.js';
import { HttpError, asyncHandler } from '../utils/httpError.js';

const router = Router();
const uuidSchema = z.string().uuid('Invalid camera ID');

function buildDateCameraAndFarmWhere(req, tableAlias = 'a') {
  const farmId = resolveScopedFarmId(req, { required: false });
  const conditions = [];
  const params = [];

  if (farmId) {
    params.push(farmId);
    conditions.push(`${tableAlias}.farm_id = $${params.length}`);
  }

  const cameraRaw = req.query.cameraId || req.query.camera_id;
  let cameraId = null;
  if (cameraRaw) {
    if (!uuidSchema.safeParse(cameraRaw).success) {
      throw new HttpError(400, 'Invalid cameraId filter.');
    }
    cameraId = String(cameraRaw);
    params.push(cameraId);
    conditions.push(`${tableAlias}.camera_id = $${params.length}`);
  }

  let fromDateStr = null;
  let toDateStr = null;

  if (req.query.date) {
    const raw = String(req.query.date);
    params.push(parseManilaDateBound(raw, false));
    conditions.push(`${tableAlias}.detected_at >= $${params.length}`);
    params.push(parseManilaDateBound(raw, true));
    conditions.push(`${tableAlias}.detected_at <= $${params.length}`);
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      fromDateStr = raw;
      toDateStr = raw;
    }
  } else {
    const fromRaw = req.query.startDate || req.query.from;
    const toRaw = req.query.endDate || req.query.to;
    if (fromRaw) {
      const s = String(fromRaw);
      params.push(parseManilaDateBound(s, false));
      conditions.push(`${tableAlias}.detected_at >= $${params.length}`);
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) fromDateStr = s;
    }
    if (toRaw) {
      const s = String(toRaw);
      params.push(parseManilaDateBound(s, true));
      conditions.push(`${tableAlias}.detected_at <= $${params.length}`);
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) toDateStr = s;
    }
  }

  return {
    farmId,
    cameraId,
    fromDateStr,
    toDateStr,
    params,
    whereClause: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
  };
}

function getManilaHour(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: MANILA_TIMEZONE,
    hour: '2-digit',
    hour12: false
  }).formatToParts(date);
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value || 0);
  return rawHour === 24 ? 0 : rawHour;
}

function enumerateDateRange(startYmd, endYmd, maxDays = 92) {
  if (!startYmd || !endYmd || startYmd > endYmd) return [];
  const cursor = new Date(`${startYmd}T00:00:00.000Z`);
  const end = new Date(`${endYmd}T00:00:00.000Z`);
  const dates = [];
  while (cursor <= end && dates.length < maxDays) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

/**
 * GET /api/stats/alerts-by-type
 * Accessible to all authenticated farm-scoped roles. Also returns `topCamera`
 * (database count only) so the fixed-template header summary works for all roles.
 */
router.get(
  '/alerts-by-type',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { params, whereClause } = buildDateCameraAndFarmWhere(req, 'a');

    const { rows } = await query(
      `SELECT at.code AS behavior_type, COUNT(*) AS count
       FROM alerts a
       JOIN alert_types at ON at.id = a.alert_type_id
       ${whereClause}
       GROUP BY at.code`,
      params
    );

    const totalsByType = Object.fromEntries(BEHAVIOR_TYPES.map((t) => [t, 0]));
    for (const r of rows) {
      if (r.behavior_type in totalsByType) {
        totalsByType[r.behavior_type] = Number(r.count);
      }
    }

    const byType = BEHAVIOR_TYPES.map((code) => ({
      behaviorType: code,
      label: BEHAVIOR_META[code].label,
      count: totalsByType[code]
    }));

    const totalAlerts = byType.reduce((acc, item) => acc + item.count, 0);

    let topCamera = null;
    if (totalAlerts > 0) {
      const topCamRes = await query(
        `SELECT c.id, c.name, COUNT(*) AS alert_count
         FROM alerts a
         JOIN cameras c ON c.id = a.camera_id AND c.farm_id = a.farm_id
         ${whereClause}
         GROUP BY c.id, c.name
         ORDER BY COUNT(*) DESC, c.name ASC
         LIMIT 1`,
        params
      );
      if (topCamRes.rows.length > 0) {
        topCamera = {
          cameraId: topCamRes.rows[0].id,
          cameraName: topCamRes.rows[0].name,
          count: Number(topCamRes.rows[0].alert_count)
        };
      }
    }

    res.json({
      totalAlerts,
      totalsByType,
      byType,
      topCamera
    });
  })
);

/**
 * GET /api/stats/alerts-over-time
 * Aggregates alert counts both per calendar day AND per hour of day (0..23) in Asia/Manila time.
 */
router.get(
  '/alerts-over-time',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { params, whereClause, fromDateStr, toDateStr } = buildDateCameraAndFarmWhere(
      req,
      'a'
    );

    const { rows } = await query(
      `SELECT a.detected_at
       FROM alerts a
       ${whereClause}
       ORDER BY a.detected_at ASC`,
      params
    );

    const dayCounts = new Map();
    for (const prefilledDate of enumerateDateRange(fromDateStr, toDateStr)) {
      dayCounts.set(prefilledDate, 0);
    }

    const hourCounts = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      count: 0
    }));

    for (const row of rows) {
      const manilaDay = getManilaDateString(row.detected_at);
      dayCounts.set(manilaDay, (dayCounts.get(manilaDay) || 0) + 1);

      const manilaHour = getManilaHour(row.detected_at);
      hourCounts[manilaHour].count += 1;
    }

    const perDay = [...dayCounts.entries()]
      .sort(([d1], [d2]) => d1.localeCompare(d2))
      .map(([date, count]) => ({ date, count }));

    res.json({
      timezone: MANILA_TIMEZONE,
      totalAlerts: rows.length,
      perDay,
      perHourOfDay: hourCounts
    });
  })
);

/**
 * GET /api/stats/alerts-by-camera
 * Restricted strictly to `manager` (own farm) and `super_admin` (all or filtered farm).
 * Includes aggregate SMS status counts (`sent`, `failed`, `skipped`) without ever
 * exposing which users received an SMS.
 */
router.get(
  '/alerts-by-camera',
  requireAuth,
  requireRoles('super_admin', 'manager'),
  asyncHandler(async (req, res) => {
    const { farmId, cameraId, params: alertParams, whereClause: alertWhere } =
      buildDateCameraAndFarmWhere(req, 'a');

    const camConditions = [];
    const camParams = [];
    if (farmId) {
      camParams.push(farmId);
      camConditions.push(`c.farm_id = $${camParams.length}`);
    }
    if (cameraId) {
      camParams.push(cameraId);
      camConditions.push(`c.id = $${camParams.length}`);
    }
    const camWhere = camConditions.length > 0 ? `WHERE ${camConditions.join(' AND ')}` : '';

    const camerasRes = await query(
      `SELECT c.id, c.farm_id, c.name, c.location_label
       FROM cameras c
       ${camWhere}
       ORDER BY c.name ASC`,
      camParams
    );

    const alertRowsRes = await query(
      `SELECT a.camera_id, a.sms_status
       FROM alerts a
       ${alertWhere}`,
      alertParams
    );

    const countMap = new Map();
    const smsSummary = { sent: 0, failed: 0, skipped: 0 };

    for (const r of alertRowsRes.rows) {
      countMap.set(r.camera_id, (countMap.get(r.camera_id) || 0) + 1);
      if (r.sms_status === 'sent' || r.sms_status === 'delivered') {
        smsSummary.sent += 1;
      } else if (r.sms_status === 'failed') {
        smsSummary.failed += 1;
      } else if (r.sms_status === 'skipped') {
        smsSummary.skipped += 1;
      }
    }

    const byCamera = camerasRes.rows.map((cam) => ({
      cameraId: cam.id,
      farmId: cam.farm_id,
      cameraName: cam.name,
      locationLabel: cam.location_label,
      count: countMap.get(cam.id) || 0
    }));

    res.json({
      byCamera,
      smsSummary
    });
  })
);

export default router;
