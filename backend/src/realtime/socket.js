import { Server } from 'socket.io';
import { getEnv } from '../config/env.js';
import { BEHAVIOR_META, BEHAVIOR_TYPES } from '../constants/domain.js';
import { verifyAccessToken, loadActiveUserById } from '../middleware/auth.js';
import { logger } from '../utils/logger.js';

let ioInstance = null;

export function farmRoom(farmId) {
  return `farm:${farmId}`;
}

export function initSocketServer(httpServer) {
  const cfg = getEnv();
  const allowedOrigins = cfg.corsOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins.length > 0 ? allowedOrigins : true,
      credentials: true
    }
  });

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '').trim();

      if (!token) {
        return next(new Error('Authentication token required'));
      }

      const decoded = verifyAccessToken(token);
      const user = await loadActiveUserById(decoded.sub);
      if (!user) {
        return next(new Error('User inactive or not found'));
      }

      socket.data.user = user;
      return next();
    } catch {
      return next(new Error('Invalid authentication token'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;

    // Farm-bound users (manager, staff) are strictly locked to their single farm room.
    if (user.role === 'manager' || user.role === 'staff') {
      if (user.farmId) {
        socket.join(farmRoom(user.farmId));
      }
    }

    socket.on('subscribe:farm', ({ farmId } = {}, ack) => {
      if (!farmId || typeof farmId !== 'string') {
        if (typeof ack === 'function') ack({ ok: false, error: 'Valid farmId is required.' });
        return;
      }

      if (user.role === 'manager' || user.role === 'staff') {
        if (farmId !== user.farmId) {
          if (typeof ack === 'function') {
            ack({ ok: false, error: 'Cross-farm subscription is forbidden.' });
          }
          return;
        }
        socket.join(farmRoom(user.farmId));
        if (typeof ack === 'function') ack({ ok: true, farmId: user.farmId });
        return;
      }

      if (user.role === 'super_admin') {
        for (const room of socket.rooms) {
          if (room.startsWith('farm:')) {
            socket.leave(room);
          }
        }
        socket.join(farmRoom(farmId));
        if (typeof ack === 'function') ack({ ok: true, farmId });
      }
    });

    // Farm-scoped mock pen alert broadcast for multi-device notification testing (never writes to DB)
    socket.on('demo:trigger-alert', (payload = {}, ack) => {
      const requestedFarmId = payload.farmId;
      let targetFarmId = null;

      if (user.role === 'manager' || user.role === 'staff') {
        if (!user.farmId || (requestedFarmId && requestedFarmId !== user.farmId)) {
          if (typeof ack === 'function') {
            ack({ ok: false, error: 'Cross-farm broadcast is forbidden.' });
          }
          return;
        }
        targetFarmId = user.farmId;
      } else if (user.role === 'super_admin') {
        targetFarmId = requestedFarmId;
      }

      if (!targetFarmId || typeof targetFarmId !== 'string') {
        if (typeof ack === 'function') ack({ ok: false, error: 'Valid farmId is required.' });
        return;
      }

      const behaviorType = BEHAVIOR_TYPES.includes(payload.behaviorType)
        ? payload.behaviorType
        : 'isolation';

      const demoAlert = {
        id: `demo-${behaviorType}-${Date.now()}`,
        farmId: targetFarmId,
        cameraId: typeof payload.cameraId === 'string' ? payload.cameraId : 'mock-cam',
        cameraName:
          typeof payload.cameraName === 'string' && payload.cameraName.trim()
            ? payload.cameraName.trim().slice(0, 120)
            : 'Pen Camera',
        locationLabel:
          typeof payload.locationLabel === 'string' && payload.locationLabel.trim()
            ? payload.locationLabel.trim().slice(0, 120)
            : 'Grower House',
        trackId: Number.isInteger(payload.trackId) ? payload.trackId : 101,
        behaviorType,
        behaviorLabel: (BEHAVIOR_META[behaviorType] || BEHAVIOR_META.unclassified).label,
        detectedAt: new Date().toISOString(),
        lastKnownX: Number.isFinite(Number(payload.lastKnownX)) ? Number(payload.lastKnownX) : 0.78,
        lastKnownY: Number.isFinite(Number(payload.lastKnownY)) ? Number(payload.lastKnownY) : 0.42,
        chickenCount: Number.isFinite(Number(payload.chickenCount))
          ? Number(payload.chickenCount)
          : 18,
        checkStatus: 'new',
        isMockDemo: true,
        triggeredBy: user.username
      };

      emitToFarm(targetFarmId, 'alert:demo', { alert: demoAlert });
      if (typeof ack === 'function') ack({ ok: true, alert: demoAlert });
    });

    socket.on('error', (err) => {
      logger.warn('Socket client error', err);
    });
  });

  ioInstance = io;
  return io;
}

export function getSocketServer() {
  return ioInstance;
}

export function emitToFarm(farmId, eventName, payload) {
  if (!ioInstance || !farmId) return;
  ioInstance.to(farmRoom(farmId)).emit(eventName, payload);
}
