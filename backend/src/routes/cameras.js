import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import {
  requireAuth,
  requireRoles,
  resolveScopedFarmId,
  signStreamTicket,
  verifyAccessToken,
  verifyStreamTicket,
  loadActiveUserById
} from '../middleware/auth.js';
import {
  encryptField,
  decryptField,
  validateRtspUrl,
  maskRtspUrl
} from '../utils/crypto.js';
import { CAMERA_STATUSES } from '../constants/domain.js';
import { emitToFarm } from '../realtime/socket.js';
import { HttpError, asyncHandler } from '../utils/httpError.js';

const router = Router();
const uuidSchema = z.string().uuid('Invalid camera ID');

function validateHttpMjpegUrl(value) {
  if (!value) return null;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new HttpError(400, 'MJPEG stream URL must be a valid HTTP(S) URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HttpError(
      400,
      'MJPEG stream URL must use http:// or https:// (never place RTSP URLs in MJPEG fields).'
    );
  }
  return value;
}

/**
 * Probes TCP reachability of a decrypted RTSP URL host:port without ever exposing
 * the URL, credentials, or IP address to responses or logs.
 */
export function probeRtspTcp(rtspPlain, timeoutMs = 2000) {
  return new Promise((resolve) => {
    let parsed;
    try {
      parsed = new URL(rtspPlain);
    } catch {
      resolve({ reachable: false, latencyMs: null });
      return;
    }

    const host = parsed.hostname;
    const port = parsed.port ? Number(parsed.port) : 554;
    const startedAt = Date.now();
    const socket = new net.Socket();
    let settled = false;

    const finish = (reachable) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({
        reachable,
        latencyMs: reachable ? Date.now() - startedAt : null
      });
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));

    try {
      socket.connect(port, host);
    } catch {
      finish(false);
    }
  });
}

const createCameraSchema = z.object({
  farmId: z.string().uuid().optional(),
  farm_id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  locationLabel: z.string().trim().min(2).max(160).optional(),
  location_label: z.string().trim().min(2).max(160).optional(),
  rtspUrl: z.string().trim().min(8).max(512).optional(),
  rtsp_url: z.string().trim().min(8).max(512).optional(),
  mjpegStreamUrl: z.string().trim().max(512).optional().nullable(),
  mjpeg_stream_url: z.string().trim().max(512).optional().nullable(),
  active: z.boolean().optional(),
  status: z.enum(CAMERA_STATUSES).optional()
});

const updateCameraSchema = z.object({
  farmId: z.string().uuid().optional(),
  farm_id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120).optional(),
  locationLabel: z.string().trim().min(2).max(160).optional(),
  location_label: z.string().trim().min(2).max(160).optional(),
  rtspUrl: z.string().trim().max(512).optional(),
  rtsp_url: z.string().trim().max(512).optional(),
  mjpegStreamUrl: z.string().trim().max(512).optional().nullable(),
  mjpeg_stream_url: z.string().trim().max(512).optional().nullable(),
  active: z.boolean().optional(),
  status: z.enum(CAMERA_STATUSES).optional()
});

/**
 * Serializes a camera row WITHOUT ever exposing `rtsp_url` or `rtsp_url_encrypted`.
 */
export function serializeCamera(row) {
  return {
    id: row.id,
    farmId: row.farm_id,
    name: row.name,
    locationLabel: row.location_label,
    active: Boolean(row.active),
    status: row.status,
    lastCheckedAt: row.last_checked_at ?? null,
    hasRtspUrl: true,
    rtspUrlMasked: maskRtspUrl(),
    mjpegConfigured: Boolean(row.mjpeg_stream_url),
    latestChickenCount:
      row.latest_chicken_count !== undefined && row.latest_chicken_count !== null
        ? Number(row.latest_chicken_count)
        : null,
    latestCountAt: row.latest_count_at ?? null
  };
}

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const farmId = resolveScopedFarmId(req, { required: false });

    const params = [];
    let whereSql = '';
    if (farmId) {
      params.push(farmId);
      whereSql = 'WHERE c.farm_id = $1';
    }

    const { rows: cameraRows } = await query(
      `SELECT c.id, c.farm_id, c.name, c.location_label, c.active,
              c.status, c.last_checked_at, c.mjpeg_stream_url
       FROM cameras c
       ${whereSql}
       ORDER BY c.name ASC`,
      params
    );

    const { rows: latestCounts } = farmId
      ? await query(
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
        )
      : await query(
          `SELECT cc.camera_id, cc.chicken_count, cc."timestamp"
           FROM camera_counts cc
           JOIN (
             SELECT camera_id, MAX("timestamp") AS max_ts
             FROM camera_counts
             GROUP BY camera_id
           ) latest
             ON latest.camera_id = cc.camera_id
            AND latest.max_ts = cc."timestamp"`
        );

    const countByCamera = new Map();
    for (const row of latestCounts) {
      if (!countByCamera.has(row.camera_id)) {
        countByCamera.set(row.camera_id, row);
      }
    }

    const cameras = cameraRows.map((c) => {
      const latest = countByCamera.get(c.id);
      return serializeCamera({
        ...c,
        latest_chicken_count: latest?.chicken_count ?? null,
        latest_count_at: latest?.timestamp ?? null
      });
    });

    res.json({ cameras });
  })
);

router.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid camera ID.');
    }

    const farmId = resolveScopedFarmId(req, { required: false });
    const { rows } = farmId
      ? await query(
          `SELECT id, farm_id, name, location_label, active, status, last_checked_at, mjpeg_stream_url
           FROM cameras
           WHERE id = $1 AND farm_id = $2`,
          [req.params.id, farmId]
        )
      : await query(
          `SELECT id, farm_id, name, location_label, active, status, last_checked_at, mjpeg_stream_url
           FROM cameras
           WHERE id = $1`,
          [req.params.id]
        );

    if (rows.length === 0) {
      throw new HttpError(404, 'Camera not found.');
    }

    res.json({ camera: serializeCamera(rows[0]) });
  })
);

router.post(
  '/',
  requireAuth,
  requireRoles('super_admin', 'manager'),
  asyncHandler(async (req, res) => {
    const parsed = createCameraSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid camera payload.');
    }

    const explicitFarmId = parsed.data.farmId ?? parsed.data.farm_id;
    const farmId = resolveScopedFarmId(req, { required: true, explicitFarmId });

    const locationLabel = parsed.data.locationLabel ?? parsed.data.location_label;
    const rawRtsp = parsed.data.rtspUrl ?? parsed.data.rtsp_url;
    if (!locationLabel || !rawRtsp) {
      throw new HttpError(400, 'locationLabel and rtspUrl are required.');
    }

    let validatedRtsp;
    try {
      validatedRtsp = validateRtspUrl(rawRtsp);
    } catch (err) {
      throw new HttpError(400, err.message);
    }

    const farmCheck = await query('SELECT id FROM farms WHERE id = $1', [farmId]);
    if (farmCheck.rows.length === 0) {
      throw new HttpError(404, 'Target farm not found.');
    }

    const rawMjpeg = parsed.data.mjpegStreamUrl ?? parsed.data.mjpeg_stream_url ?? null;
    const mjpegUrl = validateHttpMjpegUrl(rawMjpeg);
    const encryptedRtsp = encryptField(validatedRtsp);

    const { rows } = await query(
      `INSERT INTO cameras (
         farm_id, name, rtsp_url_encrypted, location_label, active, status, last_checked_at, mjpeg_stream_url
       )
       VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7)
       RETURNING id, farm_id, name, location_label, active, status, last_checked_at, mjpeg_stream_url`,
      [
        farmId,
        parsed.data.name,
        encryptedRtsp,
        locationLabel,
        parsed.data.active ?? true,
        parsed.data.status || 'online',
        mjpegUrl
      ]
    );

    const camera = serializeCamera(rows[0]);
    emitToFarm(farmId, 'camera:updated', { camera });
    res.status(201).json({ camera });
  })
);

async function handleUpdateCamera(req, res) {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    throw new HttpError(400, 'Invalid camera ID.');
  }

  const parsed = updateCameraSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid camera update payload.');
  }

  const explicitFarmId = parsed.data.farmId ?? parsed.data.farm_id;
  const scopedFarmId = resolveScopedFarmId(req, { required: false, explicitFarmId });

  const existingRes = scopedFarmId
    ? await query(
        `SELECT id, farm_id, name, rtsp_url_encrypted, location_label, active, status, mjpeg_stream_url
         FROM cameras
         WHERE id = $1 AND farm_id = $2`,
        [req.params.id, scopedFarmId]
      )
    : await query(
        `SELECT id, farm_id, name, rtsp_url_encrypted, location_label, active, status, mjpeg_stream_url
         FROM cameras
         WHERE id = $1`,
        [req.params.id]
      );

  if (existingRes.rows.length === 0) {
    throw new HttpError(404, 'Camera not found.');
  }
  const current = existingRes.rows[0];

  let nextRtspEncrypted = current.rtsp_url_encrypted;
  const rawRtsp = parsed.data.rtspUrl ?? parsed.data.rtsp_url;
  if (rawRtsp && rawRtsp.trim().length > 0) {
    let validatedRtsp;
    try {
      validatedRtsp = validateRtspUrl(rawRtsp);
    } catch (err) {
      throw new HttpError(400, err.message);
    }
    nextRtspEncrypted = encryptField(validatedRtsp);
  }

  const hasMjpegField =
    parsed.data.mjpegStreamUrl !== undefined || parsed.data.mjpeg_stream_url !== undefined;
  const rawMjpeg = parsed.data.mjpegStreamUrl ?? parsed.data.mjpeg_stream_url;
  const nextMjpeg = hasMjpegField
    ? validateHttpMjpegUrl(rawMjpeg || null)
    : current.mjpeg_stream_url;

  const nextLocation =
    parsed.data.locationLabel ?? parsed.data.location_label ?? current.location_label;

  const { rows } = await query(
    `UPDATE cameras
     SET name = $1,
         location_label = $2,
         rtsp_url_encrypted = $3,
         active = $4,
         status = $5,
         mjpeg_stream_url = $6
     WHERE id = $7 AND farm_id = $8
     RETURNING id, farm_id, name, location_label, active, status, last_checked_at, mjpeg_stream_url`,
    [
      parsed.data.name ?? current.name,
      nextLocation,
      nextRtspEncrypted,
      parsed.data.active ?? current.active,
      parsed.data.status ?? current.status,
      nextMjpeg,
      req.params.id,
      current.farm_id
    ]
  );

  const camera = serializeCamera(rows[0]);
  emitToFarm(current.farm_id, 'camera:updated', { camera });
  res.json({ camera });
}

router.put('/:id', requireAuth, requireRoles('super_admin', 'manager'), asyncHandler(handleUpdateCamera));
router.patch('/:id', requireAuth, requireRoles('super_admin', 'manager'), asyncHandler(handleUpdateCamera));

router.delete(
  '/:id',
  requireAuth,
  requireRoles('super_admin', 'manager'),
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid camera ID.');
    }

    const scopedFarmId = resolveScopedFarmId(req, { required: false });
    const { rowCount } = scopedFarmId
      ? await query('DELETE FROM cameras WHERE id = $1 AND farm_id = $2', [
          req.params.id,
          scopedFarmId
        ])
      : await query('DELETE FROM cameras WHERE id = $1', [req.params.id]);

    if (rowCount === 0) {
      throw new HttpError(404, 'Camera not found.');
    }

    res.json({ deleted: true });
  })
);

/**
 * POST /api/cameras/:id/test
 * Decrypts RTSP URL strictly server-side, tests TCP reachability, updates `status` & `last_checked_at`,
 * and returns connectivity status WITHOUT exposing any RTSP URL, host, or credentials.
 */
router.post(
  '/:id/test',
  requireAuth,
  requireRoles('super_admin', 'manager'),
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid camera ID.');
    }

    const scopedFarmId = resolveScopedFarmId(req, { required: false });
    const camRes = scopedFarmId
      ? await query(
          `SELECT id, farm_id, name, rtsp_url_encrypted, location_label, active, status, mjpeg_stream_url
           FROM cameras
           WHERE id = $1 AND farm_id = $2`,
          [req.params.id, scopedFarmId]
        )
      : await query(
          `SELECT id, farm_id, name, rtsp_url_encrypted, location_label, active, status, mjpeg_stream_url
           FROM cameras
           WHERE id = $1`,
          [req.params.id]
        );

    if (camRes.rows.length === 0) {
      throw new HttpError(404, 'Camera not found.');
    }
    const cam = camRes.rows[0];

    let decryptedRtsp;
    try {
      decryptedRtsp = decryptField(cam.rtsp_url_encrypted);
    } catch {
      throw new HttpError(500, 'Stored camera stream configuration could not be decrypted.');
    }

    const probe = await probeRtspTcp(decryptedRtsp, 1500);
    const nextStatus = probe.reachable ? 'online' : 'offline';
    const checkedAt = new Date();

    const updatedRes = await query(
      `UPDATE cameras
       SET status = $1, last_checked_at = $2
       WHERE id = $3 AND farm_id = $4
       RETURNING id, farm_id, name, location_label, active, status, last_checked_at, mjpeg_stream_url`,
      [nextStatus, checkedAt, cam.id, cam.farm_id]
    );

    const camera = serializeCamera(updatedRes.rows[0]);
    emitToFarm(cam.farm_id, 'camera:updated', { camera });

    res.json({
      cameraId: cam.id,
      farmId: cam.farm_id,
      reachable: probe.reachable,
      status: nextStatus,
      latencyMs: probe.latencyMs,
      checkedAt: checkedAt.toISOString(),
      rtspUrlMasked: maskRtspUrl(),
      camera
    });
  })
);

router.post(
  '/:id/stream-ticket',
  requireAuth,
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid camera ID.');
    }

    const scopedFarmId = resolveScopedFarmId(req, { required: false });
    const { rows } = scopedFarmId
      ? await query(
          `SELECT c.id, c.farm_id
           FROM cameras c
           JOIN farms f ON f.id = c.farm_id
           WHERE c.id = $1 AND c.farm_id = $2 AND c.active = TRUE AND f.active = TRUE`,
          [req.params.id, scopedFarmId]
        )
      : await query(
          `SELECT c.id, c.farm_id
           FROM cameras c
           JOIN farms f ON f.id = c.farm_id
           WHERE c.id = $1 AND c.active = TRUE AND f.active = TRUE`,
          [req.params.id]
        );

    if (rows.length === 0) {
      throw new HttpError(404, 'Camera not found.');
    }

    const ticket = signStreamTicket({
      userId: req.user.id,
      role: req.user.role,
      farmId: rows[0].farm_id,
      cameraId: rows[0].id
    });

    res.json({
      ticket,
      expiresInSeconds: 300,
      streamPath: `/api/cameras/${rows[0].id}/stream?ticket=${encodeURIComponent(ticket)}`
    });
  })
);

router.get(
  '/:id/stream',
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid camera ID.');
    }

    const ticket = typeof req.query.ticket === 'string' ? req.query.ticket.trim() : '';
    const authHeader = req.headers.authorization || '';
    let user;
    let targetFarmId = null;

    if (ticket) {
      let decoded;
      try {
        decoded = verifyStreamTicket(ticket);
      } catch {
        throw new HttpError(401, 'Invalid or expired stream ticket.');
      }

      if (decoded.cameraId !== req.params.id) {
        throw new HttpError(403, 'Stream ticket does not match requested camera.');
      }

      user = await loadActiveUserById(decoded.sub);
      if (!user) {
        throw new HttpError(401, 'User account is inactive.');
      }

      if ((user.role === 'manager' || user.role === 'staff') && user.farmId !== decoded.farmId) {
        throw new HttpError(403, 'Cross-farm stream access is forbidden.');
      }
      targetFarmId = decoded.farmId;
    } else if (authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      let decoded;
      try {
        decoded = verifyAccessToken(token);
      } catch {
        throw new HttpError(401, 'Invalid or expired authentication token.');
      }

      user = await loadActiveUserById(decoded.sub);
      if (!user) {
        throw new HttpError(401, 'User account is inactive.');
      }
      if (user.mustChangePassword) {
        throw new HttpError(
          403,
          'You must change your temporary password before accessing live streams.'
        );
      }

      req.user = user;
      targetFarmId = resolveScopedFarmId(req, { required: false });
    } else {
      throw new HttpError(401, 'Stream ticket or Bearer token is required.');
    }

    const { rows } = targetFarmId
      ? await query(
          `SELECT c.id, c.farm_id, c.mjpeg_stream_url
           FROM cameras c
           JOIN farms f ON f.id = c.farm_id
           WHERE c.id = $1 AND c.farm_id = $2 AND c.active = TRUE AND f.active = TRUE`,
          [req.params.id, targetFarmId]
        )
      : await query(
          `SELECT c.id, c.farm_id, c.mjpeg_stream_url
           FROM cameras c
           JOIN farms f ON f.id = c.farm_id
           WHERE c.id = $1 AND c.active = TRUE AND f.active = TRUE`,
          [req.params.id]
        );
    if (rows.length === 0) {
      throw new HttpError(404, 'Camera not found.');
    }

    const upstreamUrl = rows[0].mjpeg_stream_url;
    if (!upstreamUrl) {
      throw new HttpError(503, 'MJPEG stream URL is not configured for this camera.');
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(upstreamUrl);
    } catch {
      throw new HttpError(503, 'Configured MJPEG stream endpoint is invalid.');
    }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new HttpError(503, 'Configured MJPEG stream endpoint is not HTTP(S).');
    }

    const clientModule = parsedUrl.protocol === 'https:' ? https : http;

    const upstreamReq = clientModule.get(upstreamUrl, (upstreamRes) => {
      if (upstreamRes.statusCode && upstreamRes.statusCode >= 300) {
        if (!res.headersSent) {
          res.status(502).json({ error: 'Upstream ML MJPEG stream returned an error.' });
        }
        upstreamRes.resume();
        return;
      }

      res.status(200);
      res.setHeader(
        'Content-Type',
        upstreamRes.headers['content-type'] || 'multipart/x-mixed-replace; boundary=frame'
      );
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      upstreamRes.pipe(res);
    });

    upstreamReq.on('error', () => {
      if (!res.headersSent) {
        res.status(503).json({
          error: 'Live MJPEG stream is currently unreachable (ensure ML service or mock-ml-service is running).'
        });
      } else {
        res.end();
      }
    });

    req.on('close', () => {
      upstreamReq.destroy();
    });
  })
);

export default router;
