import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { getEnv } from '../config/env.js';
import { query } from '../config/db.js';
import { HttpError } from '../utils/httpError.js';

export function signAccessToken(user) {
  const cfg = getEnv();
  return jwt.sign(
    {
      sub: user.id,
      username: user.username,
      role: user.role,
      farmId: user.farm_id ?? user.farmId ?? null,
      mustChangePassword: Boolean(user.must_change_password ?? user.mustChangePassword ?? false),
      type: 'access'
    },
    cfg.jwtSecret,
    { expiresIn: cfg.jwtExpiresIn }
  );
}

export function signStreamTicket({ userId, role, farmId, cameraId }) {
  const cfg = getEnv();
  return jwt.sign(
    {
      sub: userId,
      role,
      farmId,
      cameraId,
      type: 'mjpeg_stream'
    },
    cfg.jwtSecret,
    { expiresIn: '5m' }
  );
}

export function verifyAccessToken(token) {
  const cfg = getEnv();
  const decoded = jwt.verify(token, cfg.jwtSecret);
  if (decoded.type !== 'access' || !decoded.sub) {
    throw new HttpError(401, 'Invalid access token type.');
  }
  return decoded;
}

export function verifyStreamTicket(ticket) {
  const cfg = getEnv();
  const decoded = jwt.verify(ticket, cfg.jwtSecret);
  if (decoded.type !== 'mjpeg_stream' || !decoded.sub || !decoded.cameraId) {
    throw new HttpError(401, 'Invalid stream ticket.');
  }
  return decoded;
}

export async function loadActiveUserById(userId) {
  const { rows } = await query(
    `SELECT u.id, u.farm_id, u.username, u.role, u.active, u.must_change_password, u.created_at,
            f.name AS farm_name, f.location_label AS farm_location,
            f.active AS farm_active, f.managers_can_create_staff
     FROM users u
     LEFT JOIN farms f ON f.id = u.farm_id
     WHERE u.id = $1`,
    [userId]
  );

  if (rows.length === 0) return null;
  const u = rows[0];
  if (u.active === false) return null;
  if (u.farm_id && u.farm_active === false) return null;

  return {
    id: u.id,
    username: u.username,
    role: u.role,
    farmId: u.farm_id || null,
    farmName: u.farm_name || null,
    farmLocation: u.farm_location || null,
    mustChangePassword: Boolean(u.must_change_password),
    managersCanCreateStaff:
      u.role === 'manager' ? Boolean(u.managers_can_create_staff) : u.role === 'super_admin'
  };
}

/**
 * Authenticates Bearer JWT.
 * By default also blocks accounts with `mustChangePassword = true` from calling
 * workspace APIs until they complete `POST /api/auth/change-password`.
 */
export function createRequireAuth({ allowPasswordChangePending = false } = {}) {
  return async function requireAuthMiddleware(req, _res, next) {
    try {
      const authHeader = req.headers.authorization || '';
      if (!authHeader.startsWith('Bearer ')) {
        throw new HttpError(401, 'Authentication required.');
      }
      const token = authHeader.slice(7).trim();
      if (!token) {
        throw new HttpError(401, 'Authentication token missing.');
      }

      let decoded;
      try {
        decoded = verifyAccessToken(token);
      } catch {
        throw new HttpError(401, 'Invalid or expired authentication token.');
      }

      const activeUser = await loadActiveUserById(decoded.sub);
      if (!activeUser) {
        throw new HttpError(401, 'Account or assigned farm is disabled or does not exist.');
      }

      if (!allowPasswordChangePending && activeUser.mustChangePassword) {
        throw new HttpError(
          403,
          'You must change your temporary password before accessing the dashboard.'
        );
      }

      req.user = activeUser;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireAuth = createRequireAuth({ allowPasswordChangePending: false });
export const requireAuthAllowPendingPassword = createRequireAuth({
  allowPasswordChangePending: true
});

export function requireRoles(...allowedRoles) {
  return function roleGuard(req, _res, next) {
    if (!req.user) {
      return next(new HttpError(401, 'Authentication required.'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new HttpError(403, 'Insufficient permissions for this action.'));
    }
    return next();
  };
}

/**
 * Role middleware / helper that enforces farm scoping on every query:
 * - `manager` and `staff`: ALWAYS locked to `req.user.farmId`; rejects any cross-farm
 *   query/body parameter with 403 Forbidden.
 * - `super_admin`: returns explicit `farmId` when required (e.g. creating a farm-owned row)
 *   or optional filter `farmId` (`null` means all farms for `super_admin` when `required = false`).
 */
export function resolveScopedFarmId(req, { required = false, explicitFarmId = undefined } = {}) {
  if (!req.user) {
    throw new HttpError(401, 'Authentication required.');
  }

  const candidate =
    explicitFarmId ??
    req.query?.farmId ??
    req.query?.farm_id ??
    req.body?.farmId ??
    req.body?.farm_id ??
    undefined;

  if (req.user.role === 'manager' || req.user.role === 'staff') {
    if (!req.user.farmId) {
      throw new HttpError(403, 'Farm-bound user has no assigned farm.');
    }
    if (candidate && candidate !== req.user.farmId) {
      throw new HttpError(403, 'Access to another farm is strictly forbidden.');
    }
    return req.user.farmId;
  }

  if (req.user.role === 'super_admin') {
    if (!candidate && required) {
      throw new HttpError(400, 'Field or query parameter "farmId" is required for super_admin.');
    }
    return candidate || null;
  }

  throw new HttpError(403, 'Unrecognized user role.');
}

/**
 * Express middleware attaching `req.scopedFarmId` before route execution.
 */
export function enforceFarmScope({ requiredForSuperAdmin = false } = {}) {
  return function farmScopeMiddleware(req, _res, next) {
    try {
      req.scopedFarmId = resolveScopedFarmId(req, { required: requiredForSuperAdmin });
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Shared API key authentication (`X-ML-API-Key` or `X-API-Key`) for the Python/FastAPI ML service.
 */
export function requireMlApiKey(req, _res, next) {
  const provided = req.headers['x-ml-api-key'] ?? req.headers['x-api-key'];
  const expected = getEnv().mlServiceApiKey;

  if (typeof provided !== 'string' || !expected) {
    return next(new HttpError(401, 'Valid X-ML-API-Key header is required.'));
  }

  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');

  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return next(new HttpError(401, 'Invalid ML service API key.'));
  }

  return next();
}
