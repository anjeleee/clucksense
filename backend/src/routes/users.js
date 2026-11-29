import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, transaction } from '../config/db.js';
import { requireAuth, requireRoles, resolveScopedFarmId } from '../middleware/auth.js';
import {
  encryptField,
  decryptField,
  normalizeMobileNumber,
  maskMobileNumber
} from '../utils/crypto.js';
import {
  generateTemporaryPassword,
  validatePasswordStrength,
  MIN_PASSWORD_LENGTH
} from '../utils/password.js';
import { recordAuditLog } from '../services/auditService.js';
import * as smsService from '../services/smsService.js';
import { ROLES } from '../constants/domain.js';
import { HttpError, asyncHandler } from '../utils/httpError.js';

const router = Router();
const uuidSchema = z.string().uuid('Invalid user ID');

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .regex(
      /^[a-zA-Z0-9_.-]+$/,
      'Username may contain letters, numbers, dots, hyphens, and underscores'
    ),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(128)
    .optional(),
  role: z.enum(ROLES).optional(),
  farmId: z.string().uuid().optional().nullable(),
  farm_id: z.string().uuid().optional().nullable(),
  mobileNumber: z.string().trim().max(24).optional().nullable(),
  mobile_number: z.string().trim().max(24).optional().nullable(),
  smsOptIn: z.boolean().optional(),
  sms_opt_in: z.boolean().optional()
});

const updateUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .regex(
      /^[a-zA-Z0-9_.-]+$/,
      'Username may contain letters, numbers, dots, hyphens, and underscores'
    )
    .optional(),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
    .max(128)
    .optional(),
  role: z.enum(ROLES).optional(),
  farmId: z.string().uuid().optional().nullable(),
  farm_id: z.string().uuid().optional().nullable(),
  mobileNumber: z.string().trim().max(24).optional().nullable(),
  mobile_number: z.string().trim().max(24).optional().nullable(),
  smsOptIn: z.boolean().optional(),
  sms_opt_in: z.boolean().optional()
});

const withdrawDeleteSchema = z.object({
  confirmUsername: z.string().trim().min(1, 'confirmUsername is required')
});

function maskEncryptedMobileForSuperAdmin(encryptedPayload) {
  if (!encryptedPayload) return null;
  try {
    return maskMobileNumber(decryptField(encryptedPayload));
  } catch {
    return '***********';
  }
}

/**
 * Serializes user records according to strict privacy rules:
 * - Full mobile numbers are NEVER returned to anyone.
 * - Masked mobile numbers (`0917*****23`) and `smsOptIn` are returned ONLY to `super_admin`.
 * - Managers and staff NEVER read mobile numbers (not even masked) or SMS opt-in state.
 */
function serializeUser(row, viewerRole) {
  const lockedUntil =
    row.locked_until && new Date(row.locked_until) > new Date() ? row.locked_until : null;

  const base = {
    id: row.id,
    farmId: row.farm_id || null,
    farmName: row.farm_name || null,
    username: row.username,
    role: row.role,
    active: row.active !== false,
    disabledAt: row.disabled_at || null,
    mustChangePassword: Boolean(row.must_change_password),
    lockedUntil,
    createdAt: row.created_at
  };

  if (viewerRole === 'super_admin') {
    base.mobileMasked = maskEncryptedMobileForSuperAdmin(row.mobile_number_encrypted);
    base.smsOptIn = Boolean(row.sms_opt_in);
  }

  return base;
}

function hasMobileOrOptInFields(body) {
  if (!body || typeof body !== 'object') return false;
  return (
    Object.prototype.hasOwnProperty.call(body, 'mobileNumber') ||
    Object.prototype.hasOwnProperty.call(body, 'mobile_number') ||
    Object.prototype.hasOwnProperty.call(body, 'smsOptIn') ||
    Object.prototype.hasOwnProperty.call(body, 'sms_opt_in')
  );
}

router.use(requireAuth, requireRoles('super_admin', 'manager'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const farmId = resolveScopedFarmId(req, { required: false });

    if (req.user.role === 'manager') {
      // Managers view their own farm's staff ONLY; never select mobile_number_encrypted or sms_opt_in
      const farmMeta = await query(
        'SELECT managers_can_create_staff FROM farms WHERE id = $1',
        [farmId]
      );
      const { rows } = await query(
        `SELECT u.id, u.farm_id, u.username, u.role, u.active, u.disabled_at,
                u.must_change_password, u.locked_until, u.created_at,
                f.name AS farm_name
         FROM users u
         LEFT JOIN farms f ON f.id = u.farm_id
         WHERE u.farm_id = $1 AND u.role = 'staff'
         ORDER BY u.username ASC`,
        [farmId]
      );
      res.json({
        managersCanCreateStaff: Boolean(farmMeta.rows[0]?.managers_can_create_staff),
        users: rows.map((r) => serializeUser(r, req.user.role))
      });
      return;
    }

    // super_admin: all users (optionally filtered by ?farmId=)
    const params = [];
    let whereSql = '';
    if (farmId) {
      params.push(farmId);
      whereSql = 'WHERE u.farm_id = $1';
    }

    const { rows } = await query(
      `SELECT u.id, u.farm_id, u.username, u.role, u.active, u.disabled_at,
              u.must_change_password, u.locked_until,
              u.mobile_number_encrypted, u.sms_opt_in, u.created_at,
              f.name AS farm_name
       FROM users u
       LEFT JOIN farms f ON f.id = u.farm_id
       ${whereSql}
       ORDER BY u.role ASC, u.username ASC`,
      params
    );

    res.json({ users: rows.map((r) => serializeUser(r, req.user.role)) });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid user ID.');
    }

    if (req.user.role === 'manager') {
      const { rows } = await query(
        `SELECT u.id, u.farm_id, u.username, u.role, u.active, u.disabled_at,
                u.must_change_password, u.locked_until, u.created_at,
                f.name AS farm_name
         FROM users u
         LEFT JOIN farms f ON f.id = u.farm_id
         WHERE u.id = $1 AND u.farm_id = $2 AND u.role = 'staff'`,
        [req.params.id, req.user.farmId]
      );
      if (rows.length === 0) {
        throw new HttpError(404, 'Staff user not found in your farm.');
      }
      res.json({ user: serializeUser(rows[0], req.user.role) });
      return;
    }

    const { rows } = await query(
      `SELECT u.id, u.farm_id, u.username, u.role, u.active, u.disabled_at,
              u.must_change_password, u.locked_until,
              u.mobile_number_encrypted, u.sms_opt_in, u.created_at,
              f.name AS farm_name
       FROM users u
       LEFT JOIN farms f ON f.id = u.farm_id
       WHERE u.id = $1`,
      [req.params.id]
    );
    if (rows.length === 0) {
      throw new HttpError(404, 'User not found.');
    }

    res.json({ user: serializeUser(rows[0], req.user.role) });
  })
);

/**
 * POST /api/users
 * - super_admin creates managers, staff (for any farm), or super_admin accounts.
 * - manager creates staff ONLY for their own farm AND ONLY when `farms.managers_can_create_staff = TRUE`.
 * - Generates a temporary password shown ONCE to the creator (`must_change_password = TRUE`).
 */
router.post(
  '/',
  asyncHandler(async (req, res) => {
    if (req.user.role !== 'super_admin' && hasMobileOrOptInFields(req.body)) {
      throw new HttpError(
        403,
        'Only super_admin can set, replace, or clear mobile numbers and sms_opt_in.'
      );
    }

    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid user payload.');
    }

    const { username } = parsed.data;
    const role = parsed.data.role ?? (req.user.role === 'manager' ? 'staff' : undefined);
    if (!role) {
      throw new HttpError(400, 'Role is required.');
    }

    const rawFarmId =
      parsed.data.farmId !== undefined ? parsed.data.farmId : parsed.data.farm_id;
    let targetFarmId = rawFarmId ?? null;

    if (req.user.role === 'manager') {
      if (role !== 'staff') {
        throw new HttpError(403, 'Farm managers can only create staff accounts for their own farm.');
      }
      if (targetFarmId && targetFarmId !== req.user.farmId) {
        throw new HttpError(403, 'Cannot create users for another farm.');
      }
      targetFarmId = req.user.farmId;

      const farmPerm = await query(
        'SELECT managers_can_create_staff FROM farms WHERE id = $1',
        [targetFarmId]
      );
      if (!farmPerm.rows[0]?.managers_can_create_staff) {
        throw new HttpError(
          403,
          'Creating staff accounts is disabled for your farm. Ask the research team to enable it.'
        );
      }
    } else {
      if (role === 'super_admin') {
        if (targetFarmId !== null) {
          throw new HttpError(400, 'super_admin accounts cannot belong to a farm.');
        }
      } else {
        if (!targetFarmId) {
          throw new HttpError(400, `Role "${role}" must be assigned to a valid farmId.`);
        }
        const farmCheck = await query('SELECT id FROM farms WHERE id = $1', [targetFarmId]);
        if (farmCheck.rows.length === 0) {
          throw new HttpError(404, 'Assigned farm does not exist.');
        }
      }
    }

    const existing = await query('SELECT id FROM users WHERE LOWER(username) = LOWER($1)', [
      username
    ]);
    if (existing.rows.length > 0) {
      throw new HttpError(409, `Username "${username}" is already taken.`);
    }

    let mobileEncrypted = null;
    let smsOptIn = false;

    if (req.user.role === 'super_admin') {
      const rawMobile =
        parsed.data.mobileNumber !== undefined
          ? parsed.data.mobileNumber
          : parsed.data.mobile_number;
      const requestedOptIn =
        parsed.data.smsOptIn !== undefined ? parsed.data.smsOptIn : parsed.data.sms_opt_in;

      if (typeof rawMobile === 'string' && rawMobile.trim().length > 0) {
        try {
          mobileEncrypted = encryptField(normalizeMobileNumber(rawMobile.trim()));
        } catch (err) {
          throw new HttpError(400, err.message);
        }
        smsOptIn = Boolean(requestedOptIn);
      } else {
        mobileEncrypted = null;
        smsOptIn = false;
      }
    }

    const temporaryPassword = parsed.data.password || generateTemporaryPassword(14);
    const pwdErr = validatePasswordStrength(temporaryPassword);
    if (pwdErr) {
      throw new HttpError(400, pwdErr);
    }

    const passwordHash = await bcrypt.hash(temporaryPassword, 10);

    const { rows } = await query(
      `INSERT INTO users (
         farm_id, username, password_hash, role,
         mobile_number_encrypted, sms_opt_in, active, must_change_password
       )
       VALUES ($1, $2, $3, $4, $5, $6, TRUE, TRUE)
       RETURNING id, farm_id, username, role, active, disabled_at,
                 must_change_password, locked_until,
                 mobile_number_encrypted, sms_opt_in, created_at`,
      [targetFarmId, username, passwordHash, role, mobileEncrypted, smsOptIn]
    );

    const created = rows[0];
    await recordAuditLog({
      actorUserId: req.user.id,
      actorUsername: req.user.username,
      targetUserId: created.id,
      targetUsername: created.username,
      farmId: targetFarmId,
      action: 'user_created',
      metadata: { role, generatedTemporaryPassword: !parsed.data.password }
    });

    res.status(201).json({
      user: serializeUser(created, req.user.role),
      temporaryPassword
    });
  })
);

async function handleUpdateUser(req, res) {
  const idCheck = uuidSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    throw new HttpError(400, 'Invalid user ID.');
  }

  if (req.user.role !== 'super_admin' && hasMobileOrOptInFields(req.body)) {
    throw new HttpError(
      403,
      'Only super_admin can set, replace, or clear mobile numbers and sms_opt_in.'
    );
  }

  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid update payload.');
  }

  const targetRes = await query('SELECT * FROM users WHERE id = $1', [req.params.id]);
  if (targetRes.rows.length === 0) {
    throw new HttpError(404, 'User not found.');
  }
  const target = targetRes.rows[0];

  if (req.user.role === 'manager') {
    if (target.farm_id !== req.user.farmId || target.role !== 'staff') {
      throw new HttpError(
        403,
        'Farm managers may only update staff accounts within their own farm.'
      );
    }
    if (parsed.data.role && parsed.data.role !== 'staff') {
      throw new HttpError(403, 'Farm managers cannot change user roles.');
    }
    const reqFarm =
      parsed.data.farmId !== undefined ? parsed.data.farmId : parsed.data.farm_id;
    if (reqFarm !== undefined && reqFarm !== req.user.farmId) {
      throw new HttpError(403, 'Farm managers cannot reassign users to another farm.');
    }
  }

  const nextUsername = parsed.data.username ?? target.username;
  if (nextUsername.toLowerCase() !== target.username.toLowerCase()) {
    const dup = await query(
      'SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND id <> $2',
      [nextUsername, req.params.id]
    );
    if (dup.rows.length > 0) {
      throw new HttpError(409, `Username "${nextUsername}" is already taken.`);
    }
  }

  const nextRole = parsed.data.role ?? target.role;
  const rawFarmId =
    parsed.data.farmId !== undefined ? parsed.data.farmId : parsed.data.farm_id;
  const nextFarmId = rawFarmId !== undefined ? rawFarmId : target.farm_id;

  if (nextRole === 'super_admin' && nextFarmId !== null) {
    throw new HttpError(400, 'super_admin accounts cannot belong to a farm.');
  }
  if (nextRole !== 'super_admin' && !nextFarmId) {
    throw new HttpError(400, `Role "${nextRole}" must belong to a farm.`);
  }

  const nextPasswordHash = parsed.data.password
    ? await bcrypt.hash(parsed.data.password, 10)
    : target.password_hash;

  let nextMobileEncrypted = target.mobile_number_encrypted;
  let nextSmsOptIn = target.sms_opt_in;
  let mobileAuditAction = null;

  if (req.user.role === 'super_admin') {
    const hasMobileProp =
      Object.prototype.hasOwnProperty.call(req.body, 'mobileNumber') ||
      Object.prototype.hasOwnProperty.call(req.body, 'mobile_number');
    const rawMobile = Object.prototype.hasOwnProperty.call(req.body, 'mobileNumber')
      ? parsed.data.mobileNumber
      : parsed.data.mobile_number;

    const hasOptInProp =
      Object.prototype.hasOwnProperty.call(req.body, 'smsOptIn') ||
      Object.prototype.hasOwnProperty.call(req.body, 'sms_opt_in');
    const rawOptIn = Object.prototype.hasOwnProperty.call(req.body, 'smsOptIn')
      ? parsed.data.smsOptIn
      : parsed.data.sms_opt_in;

    if (hasMobileProp) {
      if (rawMobile === null || (typeof rawMobile === 'string' && rawMobile.trim() === '')) {
        nextMobileEncrypted = null;
        nextSmsOptIn = false;
        mobileAuditAction = 'mobile_cleared';
      } else if (typeof rawMobile === 'string') {
        try {
          nextMobileEncrypted = encryptField(normalizeMobileNumber(rawMobile.trim()));
        } catch (err) {
          throw new HttpError(400, err.message);
        }
        mobileAuditAction = 'mobile_updated';
        if (hasOptInProp) {
          nextSmsOptIn = Boolean(rawOptIn);
        }
      }
    } else if (hasOptInProp) {
      if (!nextMobileEncrypted && rawOptIn === true) {
        throw new HttpError(400, 'Cannot enable sms_opt_in when no mobile number is set.');
      }
      nextSmsOptIn = nextMobileEncrypted ? Boolean(rawOptIn) : false;
      mobileAuditAction = 'mobile_updated';
    }
  }

  const { rows } = await query(
    `UPDATE users
     SET farm_id = $1,
         username = $2,
         password_hash = $3,
         role = $4,
         mobile_number_encrypted = $5,
         sms_opt_in = $6
     WHERE id = $7
     RETURNING id, farm_id, username, role, active, disabled_at,
               must_change_password, locked_until,
               mobile_number_encrypted, sms_opt_in, created_at`,
    [
      nextFarmId,
      nextUsername,
      nextPasswordHash,
      nextRole,
      nextMobileEncrypted,
      nextSmsOptIn,
      req.params.id
    ]
  );

  if (mobileAuditAction) {
    await recordAuditLog({
      actorUserId: req.user.id,
      actorUsername: req.user.username,
      targetUserId: rows[0].id,
      targetUsername: rows[0].username,
      farmId: nextFarmId,
      action: mobileAuditAction,
      metadata: { smsOptIn: Boolean(nextSmsOptIn) }
    });
  }

  res.json({ user: serializeUser(rows[0], req.user.role) });
}

router.put('/:id', asyncHandler(handleUpdateUser));
router.patch('/:id', asyncHandler(handleUpdateUser));

/**
 * POST /api/users/:id/reset-password
 * Issues a new temporary password shown ONCE (no email flow), forces password change on next login,
 * clears any lockout, revokes existing refresh sessions, and writes an audit entry.
 */
router.post(
  '/:id/reset-password',
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid user ID.');
    }

    const targetRes = await query('SELECT * FROM users WHERE id = $1', [req.params.id]);
    if (targetRes.rows.length === 0) {
      throw new HttpError(404, 'User not found.');
    }
    const target = targetRes.rows[0];

    if (req.user.role === 'manager') {
      if (target.farm_id !== req.user.farmId || target.role !== 'staff') {
        throw new HttpError(
          403,
          'Farm managers may only reset passwords for staff accounts in their own farm.'
        );
      }
    }

    const temporaryPassword = generateTemporaryPassword(14);
    const nextHash = await bcrypt.hash(temporaryPassword, 10);

    const { rows } = await query(
      `UPDATE users
       SET password_hash = $1,
           must_change_password = TRUE,
           failed_login_attempts = 0,
           locked_until = NULL
       WHERE id = $2
       RETURNING id, farm_id, username, role, active, disabled_at,
                 must_change_password, locked_until,
                 mobile_number_encrypted, sms_opt_in, created_at`,
      [nextHash, target.id]
    );

    await query(
      'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
      [target.id]
    );

    await recordAuditLog({
      actorUserId: req.user.id,
      actorUsername: req.user.username,
      targetUserId: target.id,
      targetUsername: target.username,
      farmId: target.farm_id,
      action: 'password_reset',
      metadata: { targetRole: target.role }
    });

    res.json({
      user: serializeUser(rows[0], req.user.role),
      temporaryPassword
    });
  })
);

/**
 * POST /api/users/:id/disable
 * Super Admin ONLY: disables an account (instead of deleting), revokes all sessions, and logs audit event.
 */
router.post(
  '/:id/disable',
  requireRoles('super_admin'),
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid user ID.');
    }
    if (req.params.id === req.user.id) {
      throw new HttpError(400, 'You cannot disable your own active account.');
    }

    const { rows } = await query(
      `UPDATE users
       SET active = FALSE, disabled_at = NOW()
       WHERE id = $1
       RETURNING id, farm_id, username, role, active, disabled_at,
                 must_change_password, locked_until,
                 mobile_number_encrypted, sms_opt_in, created_at`,
      [req.params.id]
    );

    if (rows.length === 0) {
      throw new HttpError(404, 'User not found.');
    }

    await query(
      'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
      [rows[0].id]
    );

    await recordAuditLog({
      actorUserId: req.user.id,
      actorUsername: req.user.username,
      targetUserId: rows[0].id,
      targetUsername: rows[0].username,
      farmId: rows[0].farm_id,
      action: 'user_disabled',
      metadata: { targetRole: rows[0].role }
    });

    res.json({ user: serializeUser(rows[0], req.user.role) });
  })
);

/**
 * POST /api/users/:id/enable
 * Super Admin ONLY: re-enables a disabled account and clears any lockout.
 */
router.post(
  '/:id/enable',
  requireRoles('super_admin'),
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid user ID.');
    }

    const { rows } = await query(
      `UPDATE users
       SET active = TRUE, disabled_at = NULL, failed_login_attempts = 0, locked_until = NULL
       WHERE id = $1
       RETURNING id, farm_id, username, role, active, disabled_at,
                 must_change_password, locked_until,
                 mobile_number_encrypted, sms_opt_in, created_at`,
      [req.params.id]
    );

    if (rows.length === 0) {
      throw new HttpError(404, 'User not found.');
    }

    await recordAuditLog({
      actorUserId: req.user.id,
      actorUsername: req.user.username,
      targetUserId: rows[0].id,
      targetUsername: rows[0].username,
      farmId: rows[0].farm_id,
      action: 'user_enabled',
      metadata: { targetRole: rows[0].role }
    });

    res.json({ user: serializeUser(rows[0], req.user.role) });
  })
);

/**
 * POST /api/users/:id/test-sms
 * Super Admin ONLY: sends a test SMS to the user's registered encrypted mobile number.
 * Never returns or logs the full number.
 */
router.post(
  '/:id/test-sms',
  requireRoles('super_admin'),
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid user ID.');
    }

    const targetRes = await query(
      'SELECT id, farm_id, username, mobile_number_encrypted FROM users WHERE id = $1',
      [req.params.id]
    );
    if (targetRes.rows.length === 0) {
      throw new HttpError(404, 'User not found.');
    }
    const target = targetRes.rows[0];

    if (!target.mobile_number_encrypted) {
      throw new HttpError(400, 'No mobile number is registered for this account.');
    }

    const result = await smsService.sendTestSms({
      mobileEncrypted: target.mobile_number_encrypted,
      username: target.username
    });

    await recordAuditLog({
      actorUserId: req.user.id,
      actorUsername: req.user.username,
      targetUserId: target.id,
      targetUsername: target.username,
      farmId: target.farm_id,
      action: 'test_sms_sent',
      metadata: { status: result.status }
    });

    res.json(result);
  })
);

/**
 * DELETE /api/users/:id/data
 * Super Admin ONLY: "Delete all data for this account" for participant withdrawal requests.
 * Requires explicit `confirmUsername` in request body. Removes user record, duty rows,
 * SMS queue entries, and refresh tokens while keeping an anonymized withdrawal record in
 * `audit_logs`.
 */
router.delete(
  '/:id/data',
  requireRoles('super_admin'),
  asyncHandler(async (req, res) => {
    const idCheck = uuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid user ID.');
    }
    if (req.params.id === req.user.id) {
      throw new HttpError(400, 'You cannot delete all data for your own active account.');
    }

    const parsed = withdrawDeleteSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, 'Field "confirmUsername" is required to delete all account data.');
    }

    const targetRes = await query(
      'SELECT id, farm_id, username, role FROM users WHERE id = $1',
      [req.params.id]
    );
    if (targetRes.rows.length === 0) {
      throw new HttpError(404, 'User not found.');
    }
    const target = targetRes.rows[0];

    if (parsed.data.confirmUsername.toLowerCase() !== target.username.toLowerCase()) {
      throw new HttpError(400, 'Confirmation username does not match target account.');
    }

    await transaction(async (client) => {
      await client.query('DELETE FROM refresh_tokens WHERE user_id = $1', [target.id]);
      await client.query('DELETE FROM duty_assignments WHERE user_id = $1', [target.id]);
      await client.query('DELETE FROM sms_queue WHERE recipient_user_id = $1', [target.id]);
      await client.query(
        `UPDATE alert_checks
         SET updated_by = NULL, updated_by_username = '[deleted-on-withdrawal]'
         WHERE updated_by = $1`,
        [target.id]
      );
      await client.query('UPDATE audit_logs SET target_user_id = NULL WHERE target_user_id = $1', [
        target.id
      ]);
      await client.query('DELETE FROM users WHERE id = $1', [target.id]);

      await recordAuditLog(
        {
          actorUserId: req.user.id,
          actorUsername: req.user.username,
          targetUserId: null,
          targetUsername: '[deleted-on-withdrawal]',
          farmId: target.farm_id,
          action: 'user_data_deleted',
          metadata: { role: target.role, reason: 'withdrawal_request' }
        },
        client
      );
    });

    res.json({ deletedAllData: true });
  })
);

/**
 * Direct DELETE /api/users/:id is intentionally disabled:
 * super_admin disables accounts via POST /api/users/:id/disable,
 * or fulfills withdrawal requests via DELETE /api/users/:id/data.
 */
router.delete(
  '/:id',
  asyncHandler(async (_req, _res) => {
    throw new HttpError(
      405,
      'Accounts cannot be deleted directly. Disable the account instead, or use withdrawal data deletion.'
    );
  })
);

export default router;
