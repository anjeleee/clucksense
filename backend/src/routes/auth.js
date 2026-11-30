import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, transaction } from '../config/db.js';
import { getEnv } from '../config/env.js';
import {
  signAccessToken,
  loadActiveUserById,
  requireAuthAllowPendingPassword
} from '../middleware/auth.js';
import {
  generateOpaqueRefreshToken,
  hashOpaqueToken,
  validatePasswordStrength
} from '../utils/password.js';
import { recordAuditLog } from '../services/auditService.js';
import { HttpError, asyncHandler } from '../utils/httpError.js';

const router = Router();

export const REFRESH_COOKIE_NAME = 'clucksense_refresh';
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const loginSchema = z
  .object({
    username: z.string().trim().min(1, 'Username is required').max(64),
    password: z.string().min(1, 'Password is required').max(256),
    staySignedIn: z.boolean().optional()
  })
  .strict();

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(256),
    newPassword: z.string().min(10, 'New password must be at least 10 characters').max(128)
  })
  .strict();

function resolveRefreshPolicy(role, requestedStaySignedIn) {
  const cfg = getEnv();
  const superAdminMaxMs = cfg.superAdminRefreshTtlHours * HOUR_MS; // 12h
  const longSessionMs = cfg.refreshTtlDays * DAY_MS; // 7d

  // Role-based defaults: ON for staff, OFF for managers and super_admin
  const staySignedIn =
    typeof requestedStaySignedIn === 'boolean'
      ? requestedStaySignedIn
      : role === 'staff';

  if (role === 'super_admin') {
    return {
      staySignedIn,
      ttlMs: superAdminMaxMs,
      persistentCookie: staySignedIn
    };
  }

  if (staySignedIn) {
    return {
      staySignedIn: true,
      ttlMs: longSessionMs,
      persistentCookie: true
    };
  }

  return {
    staySignedIn: false,
    ttlMs: superAdminMaxMs,
    persistentCookie: false
  };
}

function setRefreshCookie(res, rawToken, { ttlMs, persistentCookie }) {
  const cfg = getEnv();
  const sameSite = cfg.cookieSameSite;
  const options = {
    httpOnly: true,
    sameSite,
    secure: sameSite === 'none' || cfg.nodeEnv === 'production',
    path: '/api/auth'
  };
  if (persistentCookie) {
    options.maxAge = ttlMs;
  }
  res.cookie(REFRESH_COOKIE_NAME, rawToken, options);
}

function clearRefreshCookie(res) {
  const cfg = getEnv();
  const sameSite = cfg.cookieSameSite;
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    sameSite,
    secure: sameSite === 'none' || cfg.nodeEnv === 'production',
    path: '/api/auth'
  });
}

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid login payload.');
    }

    const { username, password, staySignedIn: requestedStay } = parsed.data;

    const { rows } = await query(
      `SELECT u.id, u.farm_id, u.username, u.password_hash, u.role, u.active,
              u.must_change_password, u.failed_login_attempts, u.locked_until, u.created_at,
              f.name AS farm_name, f.location_label AS farm_location,
              f.active AS farm_active, f.managers_can_create_staff
       FROM users u
       LEFT JOIN farms f ON f.id = u.farm_id
       WHERE LOWER(u.username) = LOWER($1)`,
      [username]
    );

    if (rows.length === 0) {
      throw new HttpError(401, 'Invalid username or password.');
    }

    const userRow = rows[0];
    if (userRow.active === false) {
      throw new HttpError(
        403,
        'This account has been disabled. Ask your farm manager or the research team.'
      );
    }

    if (userRow.farm_id && userRow.farm_active === false) {
      throw new HttpError(403, 'The farm assigned to this account is currently inactive.');
    }

    const now = new Date();
    if (userRow.locked_until && new Date(userRow.locked_until) > now) {
      throw new HttpError(
        423,
        'This account is temporarily locked for 15 minutes after 5 failed sign-in attempts.'
      );
    }

    const passwordMatches = await bcrypt.compare(password, userRow.password_hash);
    if (!passwordMatches) {
      const nextAttempts = Number(userRow.failed_login_attempts || 0) + 1;
      if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
        const lockedUntil = new Date(now.getTime() + LOCKOUT_MINUTES * 60 * 1000);
        await query(
          `UPDATE users
           SET failed_login_attempts = $1, locked_until = $2
           WHERE id = $3`,
          [nextAttempts, lockedUntil, userRow.id]
        );
        throw new HttpError(
          423,
          'This account is temporarily locked for 15 minutes after 5 failed sign-in attempts.'
        );
      }

      await query(
        `UPDATE users
         SET failed_login_attempts = $1, locked_until = NULL
         WHERE id = $2`,
        [nextAttempts, userRow.id]
      );
      throw new HttpError(401, 'Invalid username or password.');
    }

    // Reset failed login counter on successful sign-in
    if (Number(userRow.failed_login_attempts || 0) > 0 || userRow.locked_until) {
      await query(
        'UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1',
        [userRow.id]
      );
    }

    // Never return password_hash or mobile numbers on auth payloads
    const user = {
      id: userRow.id,
      username: userRow.username,
      role: userRow.role,
      farmId: userRow.farm_id || null,
      farmName: userRow.farm_name || null,
      farmLocation: userRow.farm_location || null,
      mustChangePassword: Boolean(userRow.must_change_password),
      managersCanCreateStaff:
        userRow.role === 'manager'
          ? Boolean(userRow.managers_can_create_staff)
          : userRow.role === 'super_admin'
    };

    const policy = resolveRefreshPolicy(user.role, requestedStay);
    const { token: rawRefreshToken, tokenHash } = generateOpaqueRefreshToken();
    const familyId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + policy.ttlMs);

    await query(
      `INSERT INTO refresh_tokens (user_id, token_hash, family_id, stay_signed_in, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [user.id, tokenHash, familyId, policy.staySignedIn, expiresAt]
    );

    setRefreshCookie(res, rawRefreshToken, policy);
    const token = signAccessToken(user);

    res.json({
      token,
      user,
      session: {
        staySignedIn: policy.staySignedIn,
        expiresAt: expiresAt.toISOString()
      }
    });
  })
);

/**
 * POST /api/auth/refresh
 * Rotates the httpOnly refresh token on every use and issues a fresh access JWT.
 * Detects replay of already-revoked tokens and revokes the entire token family.
 */
router.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const rawCookie = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!rawCookie || typeof rawCookie !== 'string') {
      clearRefreshCookie(res);
      throw new HttpError(401, 'Session refresh token is missing.');
    }

    const presentedHash = hashOpaqueToken(rawCookie);
    const existingRes = await query(
      `SELECT id, user_id, family_id, stay_signed_in, expires_at, revoked_at
       FROM refresh_tokens
       WHERE token_hash = $1`,
      [presentedHash]
    );

    if (existingRes.rows.length === 0) {
      clearRefreshCookie(res);
      throw new HttpError(401, 'Invalid session refresh token.');
    }

    const record = existingRes.rows[0];

    // Reuse detection: if a rotated/revoked token is replayed, revoke the entire session family
    if (record.revoked_at) {
      await query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL',
        [record.family_id]
      );
      clearRefreshCookie(res);
      throw new HttpError(401, 'Session token reuse detected. Please sign in again.');
    }

    if (new Date(record.expires_at) <= new Date()) {
      await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [record.id]);
      clearRefreshCookie(res);
      throw new HttpError(401, 'Session has expired. Please sign in again.');
    }

    const activeUser = await loadActiveUserById(record.user_id);
    if (!activeUser) {
      await query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL',
        [record.family_id]
      );
      clearRefreshCookie(res);
      throw new HttpError(401, 'Account is disabled or unavailable.');
    }

    const policy = resolveRefreshPolicy(activeUser.role, Boolean(record.stay_signed_in));
    const { token: nextRawToken, tokenHash: nextHash } = generateOpaqueRefreshToken();

    // Super admin sessions never exceed 12h from original creation or policy window
    const nextExpiresAt =
      activeUser.role === 'super_admin'
        ? new Date(Math.min(new Date(record.expires_at).getTime(), Date.now() + policy.ttlMs))
        : new Date(Date.now() + policy.ttlMs);

    await transaction(async (client) => {
      const insertRes = await client.query(
        `INSERT INTO refresh_tokens (user_id, token_hash, family_id, stay_signed_in, expires_at)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [activeUser.id, nextHash, record.family_id, policy.staySignedIn, nextExpiresAt]
      );
      const nextId = insertRes.rows[0].id;

      await client.query(
        'UPDATE refresh_tokens SET revoked_at = NOW(), replaced_by_id = $1 WHERE id = $2',
        [nextId, record.id]
      );
    });

    const remainingMs = Math.max(1000, nextExpiresAt.getTime() - Date.now());
    setRefreshCookie(res, nextRawToken, {
      ttlMs: remainingMs,
      persistentCookie: policy.persistentCookie
    });

    const accessToken = signAccessToken(activeUser);
    res.json({
      token: accessToken,
      user: activeUser,
      session: {
        staySignedIn: policy.staySignedIn,
        expiresAt: nextExpiresAt.toISOString()
      }
    });
  })
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const rawCookie = req.cookies?.[REFRESH_COOKIE_NAME];
    if (rawCookie && typeof rawCookie === 'string') {
      const tokenHash = hashOpaqueToken(rawCookie);
      const found = await query('SELECT family_id FROM refresh_tokens WHERE token_hash = $1', [
        tokenHash
      ]);
      if (found.rows.length > 0) {
        await query(
          'UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL',
          [found.rows[0].family_id]
        );
      }
    }
    clearRefreshCookie(res);
    res.json({ ok: true });
  })
);

router.get(
  '/me',
  requireAuthAllowPendingPassword,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  })
);

/**
 * POST /api/auth/change-password
 * Required on first login when `must_change_password = TRUE` (and available anytime).
 * Enforces minimum 10 characters and bcrypt hashing.
 */
router.post(
  '/change-password',
  requireAuthAllowPendingPassword,
  asyncHandler(async (req, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(
        400,
        parsed.error.issues[0]?.message || 'Invalid password change request.'
      );
    }

    const { currentPassword, newPassword } = parsed.data;
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }
    if (currentPassword === newPassword) {
      throw new HttpError(400, 'New password must be different from your current password.');
    }

    const userRes = await query(
      'SELECT id, username, farm_id, password_hash FROM users WHERE id = $1',
      [req.user.id]
    );
    if (userRes.rows.length === 0) {
      throw new HttpError(404, 'Account not found.');
    }

    const matches = await bcrypt.compare(currentPassword, userRes.rows[0].password_hash);
    if (!matches) {
      throw new HttpError(401, 'Current password is incorrect.');
    }

    const nextHash = await bcrypt.hash(newPassword, 10);
    await query(
      `UPDATE users
       SET password_hash = $1,
           must_change_password = FALSE,
           password_changed_at = NOW(),
           failed_login_attempts = 0,
           locked_until = NULL
       WHERE id = $2`,
      [nextHash, req.user.id]
    );

    await recordAuditLog({
      actorUserId: req.user.id,
      actorUsername: req.user.username,
      targetUserId: req.user.id,
      targetUsername: req.user.username,
      farmId: req.user.farmId,
      action: 'password_changed',
      metadata: { firstLoginCompletion: Boolean(req.user.mustChangePassword) }
    });

    const refreshedUser = await loadActiveUserById(req.user.id);
    const token = signAccessToken(refreshedUser);
    res.json({ token, user: refreshedUser });
  })
);

export default router;
