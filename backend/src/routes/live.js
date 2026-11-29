import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { requireAuth, resolveScopedFarmId } from '../middleware/auth.js';
import { formatInManila } from '../utils/timezone.js';
import { HttpError, asyncHandler } from '../utils/httpError.js';

const router = Router();
const uuidSchema = z.string().uuid('Invalid camera ID');

/**
 * GET /api/live/count/:cameraId
 * Returns the latest sampled chicken_count for the requested camera, strictly scoped by farm.
 */
router.get(
  '/count/:cameraId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.cameraId);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid cameraId.');
    }

    const scopedFarmId = resolveScopedFarmId(req, { required: false });

    const camRes = scopedFarmId
      ? await query(
          `SELECT id, farm_id, name, location_label, status, last_checked_at
           FROM cameras
           WHERE id = $1 AND farm_id = $2`,
          [req.params.cameraId, scopedFarmId]
        )
      : await query(
          `SELECT id, farm_id, name, location_label, status, last_checked_at
           FROM cameras
           WHERE id = $1`,
          [req.params.cameraId]
        );

    if (camRes.rows.length === 0) {
      throw new HttpError(404, 'Camera not found.');
    }
    const cam = camRes.rows[0];

    const countRes = await query(
      `SELECT id, chicken_count, "timestamp"
       FROM camera_counts
       WHERE farm_id = $1 AND camera_id = $2
       ORDER BY "timestamp" DESC
       LIMIT 1`,
      [cam.farm_id, cam.id]
    );

    const latest = countRes.rows[0] || null;

    res.json({
      cameraId: cam.id,
      farmId: cam.farm_id,
      cameraName: cam.name,
      locationLabel: cam.location_label,
      chickenCount: latest ? Number(latest.chicken_count) : null,
      timestamp: latest ? latest.timestamp : null,
      timestampManila: latest ? formatInManila(latest.timestamp) : null
    });
  })
);

export default router;
