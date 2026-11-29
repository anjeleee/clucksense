import { Router } from 'express';
import { query } from '../config/db.js';
import { requireAuth, resolveScopedFarmId } from '../middleware/auth.js';
import { ALERT_DISCLAIMER, BEHAVIOR_TYPES } from '../constants/domain.js';
import { serializeAlert } from './alerts.js';
import { serializeCamera } from './cameras.js';
import { asyncHandler } from '../utils/httpError.js';

const router = Router();

router.get(
  '/summary',
  requireAuth,
  asyncHandler(async (req, res) => {
    const farmId = resolveScopedFarmId(req, { required: true });

    const farmRes = await query(
      'SELECT id, name, location_label, active FROM farms WHERE id = $1',
      [farmId]
    );
    const farmRow = farmRes.rows[0] || null;

    const camerasRes = await query(
      `SELECT c.id, c.farm_id, c.name, c.location_label, c.active,
              c.status, c.last_checked_at, c.mjpeg_stream_url
       FROM cameras c
       WHERE c.farm_id = $1
       ORDER BY c.name ASC`,
      [farmId]
    );

    const latestCountsRes = await query(
      `SELECT cc.camera_id, cc.chicken_count, cc."timestamp"
       FROM camera_counts cc
       JOIN (
         SELECT camera_id, MAX("timestamp") AS max_ts
         FROM camera_counts
         WHERE farm_id = $1
         GROUP BY camera_id
       ) latest
         ON latest.camera_id = cc.camera_id
        AND latest.max_ts = cc."timestamp"
       WHERE cc.farm_id = $1`,
      [farmId]
    );

    const countByCamera = new Map();
    for (const row of latestCountsRes.rows) {
      if (!countByCamera.has(row.camera_id)) {
        countByCamera.set(row.camera_id, row);
      }
    }

    const cameras = camerasRes.rows.map((c) => {
      const latest = countByCamera.get(c.id);
      return serializeCamera({
        ...c,
        latest_chicken_count: latest?.chicken_count ?? null,
        latest_count_at: latest?.timestamp ?? null
      });
    });

    const totalCameras = cameras.length;
    const onlineCameras = cameras.filter((c) => c.active && c.status === 'online').length;

    const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const cutoff7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const last24hRes = await query(
      'SELECT COUNT(*) AS count FROM alerts WHERE farm_id = $1 AND detected_at >= $2',
      [farmId, cutoff24h]
    );

    const uncheckedRes = await query(
      `SELECT COUNT(*) AS count
       FROM alerts a
       LEFT JOIN alert_checks ac ON ac.alert_id = a.id
       WHERE a.farm_id = $1
         AND COALESCE(ac.status, 'new') <> 'checked'`,
      [farmId]
    );

    const behaviorBreakdownRes = await query(
      `SELECT at.code AS behavior_type, COUNT(*) AS count
       FROM alerts a
       JOIN alert_types at ON at.id = a.alert_type_id
       WHERE a.farm_id = $1
         AND a.detected_at >= $2
       GROUP BY at.code`,
      [farmId, cutoff7d]
    );

    const behaviorCounts7d = Object.fromEntries(BEHAVIOR_TYPES.map((t) => [t, 0]));
    for (const row of behaviorBreakdownRes.rows) {
      if (row.behavior_type in behaviorCounts7d) {
        behaviorCounts7d[row.behavior_type] = Number(row.count);
      }
    }

    const recentAlertsRes = await query(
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
       WHERE a.farm_id = $1
       ORDER BY a.detected_at DESC
       LIMIT 8`,
      [farmId]
    );

    res.json({
      disclaimer: ALERT_DISCLAIMER,
      farm: farmRow
        ? {
            id: farmRow.id,
            name: farmRow.name,
            locationLabel: farmRow.location_label,
            active: Boolean(farmRow.active)
          }
        : null,
      metrics: {
        totalCameras,
        onlineCameras,
        alertsLast24h: Number(last24hRes.rows[0]?.count || 0),
        uncheckedAlerts: Number(uncheckedRes.rows[0]?.count || 0),
        behaviorCounts7d
      },
      cameras,
      recentAlerts: recentAlertsRes.rows.map(serializeAlert)
    });
  })
);

export default router;
