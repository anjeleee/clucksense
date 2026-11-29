import { Router } from 'express';
import { z } from 'zod';
import { query, transaction } from '../config/db.js';
import { requireAuth, requireRoles, resolveScopedFarmId } from '../middleware/auth.js';
import {
  decryptField,
  encryptField,
  maskMobileNumber,
  normalizeMobileNumber
} from '../utils/crypto.js';
import { recordAuditLog } from '../services/auditService.js';
import { getManilaDateString } from '../utils/timezone.js';
import { HttpError, asyncHandler } from '../utils/httpError.js';

export const meDutyRouter = Router();
export const farmDutyRouter = Router();

const selfDutySchema = z.object({
  onDuty: z.boolean().optional(),
  on_duty: z.boolean().optional()
});

const selfSmsSchema = z.object({
  mobileNumber: z.string().trim().max(32).optional().nullable(),
  mobile_number: z.string().trim().max(32).optional().nullable(),
  smsOptIn: z.boolean().optional(),
  sms_opt_in: z.boolean().optional()
});

function maskEncryptedMobileSafe(encryptedValue) {
  if (!encryptedValue) return null;
  try {
    return maskMobileNumber(decryptField(encryptedValue));
  } catch {
    return '********';
  }
}

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const rosterUpdateSchema = z.union([
  z.object({
    farmId: z.string().uuid().optional(),
    farm_id: z.string().uuid().optional(),
    dutyDate: z.string().regex(dateRegex).optional(),
    duty_date: z.string().regex(dateRegex).optional(),
    userIds: z.array(z.string().uuid())
  }),
  z.object({
    farmId: z.string().uuid().optional(),
    farm_id: z.string().uuid().optional(),
    dutyDate: z.string().regex(dateRegex).optional(),
    duty_date: z.string().regex(dateRegex).optional(),
    userId: z.string().uuid().optional(),
    user_id: z.string().uuid().optional(),
    onDuty: z.boolean().optional(),
    on_duty: z.boolean().optional()
  })
]);

/**
 * GET /api/me/duty
 * Staff (or manager) checks whether they are on duty today (Asia/Manila date) for themselves.
 */
meDutyRouter.get(
  '/duty',
  requireAuth,
  asyncHandler(async (req, res) => {
    const todayManila = getManilaDateString(new Date());

    if (!req.user.farmId) {
      res.json({
        userId: req.user.id,
        farmId: null,
        dutyDate: todayManila,
        onDuty: false
      });
      return;
    }

    const { rows } = await query(
      `SELECT 1 FROM duty_assignments
       WHERE user_id = $1 AND farm_id = $2 AND duty_date = $3`,
      [req.user.id, req.user.farmId, todayManila]
    );

    res.json({
      userId: req.user.id,
      farmId: req.user.farmId,
      dutyDate: todayManila,
      onDuty: rows.length > 0
    });
  })
);

/**
 * PUT /api/me/duty
 * Staff (and farm-bound users) set whether they are on duty today for themselves.
 */
meDutyRouter.put(
  '/duty',
  requireAuth,
  requireRoles('staff', 'manager'),
  asyncHandler(async (req, res) => {
    const parsed = selfDutySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, 'Invalid duty payload.');
    }

    const onDuty = parsed.data.onDuty ?? parsed.data.on_duty;
    if (typeof onDuty !== 'boolean') {
      throw new HttpError(400, 'Boolean field "onDuty" is required.');
    }

    const todayManila = getManilaDateString(new Date());

    if (onDuty) {
      await query(
        `INSERT INTO duty_assignments (user_id, farm_id, duty_date)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, farm_id, duty_date) DO NOTHING`,
        [req.user.id, req.user.farmId, todayManila]
      );
    } else {
      await query(
        `DELETE FROM duty_assignments
         WHERE user_id = $1 AND farm_id = $2 AND duty_date = $3`,
        [req.user.id, req.user.farmId, todayManila]
      );
    }

    res.json({
      userId: req.user.id,
      farmId: req.user.farmId,
      dutyDate: todayManila,
      onDuty
    });
  })
);

/**
 * GET /api/me/sms
 * Allows any signed-in farm user (`staff` or `manager`) to view their own masked mobile
 * number and SMS opt-in status. Never returns the raw unmasked phone number.
 */
meDutyRouter.get(
  '/sms',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await query(
      `SELECT id, farm_id, mobile_number_encrypted, sms_opt_in
       FROM users
       WHERE id = $1`,
      [req.user.id]
    );
    const row = rows[0];
    if (!row) {
      throw new HttpError(404, 'Account not found.');
    }

    const hasMobile = Boolean(row.mobile_number_encrypted);
    res.json({
      userId: row.id,
      farmId: row.farm_id || null,
      hasMobile,
      mobileMasked: hasMobile ? maskEncryptedMobileSafe(row.mobile_number_encrypted) : null,
      smsOptIn: Boolean(row.sms_opt_in)
    });
  })
);

/**
 * PUT /api/me/sms
 * Self-service optional SMS preferences for `staff` and `manager` accounts:
 * users may voluntarily register, update, or remove their own mobile number and
 * opt in or opt out of SMS alerts at any time. Mobile numbers are encrypted with
 * AES-256-GCM at rest and never written into `audit_logs.metadata`.
 */
meDutyRouter.put(
  '/sms',
  requireAuth,
  requireRoles('staff', 'manager'),
  asyncHandler(async (req, res) => {
    const parsed = selfSmsSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid SMS preference payload.');
    }

    const existingRes = await query(
      `SELECT id, farm_id, username, mobile_number_encrypted, sms_opt_in
       FROM users
       WHERE id = $1`,
      [req.user.id]
    );
    if (existingRes.rows.length === 0) {
      throw new HttpError(404, 'Account not found.');
    }
    const current = existingRes.rows[0];

    const hasMobileInput =
      parsed.data.mobileNumber !== undefined || parsed.data.mobile_number !== undefined;
    const rawMobile =
      parsed.data.mobileNumber !== undefined
        ? parsed.data.mobileNumber
        : parsed.data.mobile_number;
    const optInInput =
      parsed.data.smsOptIn !== undefined ? parsed.data.smsOptIn : parsed.data.sms_opt_in;

    let nextMobileEncrypted = current.mobile_number_encrypted;
    let nextSmsOptIn =
      optInInput !== undefined ? Boolean(optInInput) : Boolean(current.sms_opt_in);
    let auditAction = 'mobile_updated';

    if (hasMobileInput) {
      if (rawMobile === null || rawMobile === '') {
        nextMobileEncrypted = null;
        nextSmsOptIn = false;
        auditAction = 'mobile_cleared';
      } else {
        let normalized;
        try {
          normalized = normalizeMobileNumber(rawMobile);
        } catch (err) {
          throw new HttpError(400, err.message);
        }
        nextMobileEncrypted = encryptField(normalized);
        if (optInInput === undefined) {
          nextSmsOptIn = true;
        }
      }
    }

    if (nextSmsOptIn && !nextMobileEncrypted) {
      throw new HttpError(400, 'Enter a mobile number before turning on SMS alerts.');
    }

    const { rows } = await query(
      `UPDATE users
       SET mobile_number_encrypted = $1,
           sms_opt_in = $2
       WHERE id = $3
       RETURNING id, farm_id, mobile_number_encrypted, sms_opt_in`,
      [nextMobileEncrypted, nextSmsOptIn, current.id]
    );

    await recordAuditLog({
      actorUserId: req.user.id,
      actorUsername: req.user.username,
      targetUserId: current.id,
      targetUsername: current.username,
      farmId: current.farm_id,
      action: auditAction,
      metadata: { smsOptIn: Boolean(nextSmsOptIn), selfService: true }
    });

    const updated = rows[0];
    const hasMobile = Boolean(updated.mobile_number_encrypted);
    res.json({
      userId: updated.id,
      farmId: updated.farm_id || null,
      hasMobile,
      mobileMasked: hasMobile ? maskEncryptedMobileSafe(updated.mobile_number_encrypted) : null,
      smsOptIn: Boolean(updated.sms_opt_in)
    });
  })
);

/**
 * GET /api/duty
 * Managers view their farm's duty roster (never exposing mobile numbers or SMS recipients).
 */
farmDutyRouter.use(requireAuth, requireRoles('manager', 'super_admin'));

farmDutyRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const farmId = resolveScopedFarmId(req, { required: true });
    const dutyDate =
      typeof req.query.date === 'string' && dateRegex.test(req.query.date)
        ? req.query.date
        : getManilaDateString(new Date());

    const staffRes = await query(
      `SELECT id, username, role
       FROM users
       WHERE farm_id = $1
       ORDER BY role ASC, username ASC`,
      [farmId]
    );

    const assignedRes = await query(
      `SELECT user_id, duty_date
       FROM duty_assignments
       WHERE farm_id = $1 AND duty_date = $2`,
      [farmId, dutyDate]
    );

    const onDutySet = new Set(assignedRes.rows.map((r) => r.user_id));

    res.json({
      farmId,
      dutyDate,
      roster: staffRes.rows.map((u) => ({
        userId: u.id,
        username: u.username,
        role: u.role,
        onDuty: onDutySet.has(u.id)
      }))
    });
  })
);

/**
 * PUT /api/duty
 * Managers edit their farm's duty roster for a date (either full `userIds` array or single `userId` + `onDuty`).
 */
farmDutyRouter.put(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = rosterUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid duty roster payload.');
    }

    const explicitFarmId = parsed.data.farmId ?? parsed.data.farm_id;
    const farmId = resolveScopedFarmId(req, { required: true, explicitFarmId });
    const dutyDate =
      parsed.data.dutyDate ?? parsed.data.duty_date ?? getManilaDateString(new Date());

    if ('userIds' in parsed.data) {
      const uniqueIds = [...new Set(parsed.data.userIds)];
      if (uniqueIds.length > 0) {
        const validUsers = await query(
          'SELECT id FROM users WHERE farm_id = $1',
          [farmId]
        );
        const validSet = new Set(validUsers.rows.map((r) => r.id));
        for (const uid of uniqueIds) {
          if (!validSet.has(uid)) {
            throw new HttpError(400, 'One or more users do not belong to this farm.');
          }
        }
      }

      await transaction(async (client) => {
        await client.query(
          'DELETE FROM duty_assignments WHERE farm_id = $1 AND duty_date = $2',
          [farmId, dutyDate]
        );
        for (const uid of uniqueIds) {
          await client.query(
            `INSERT INTO duty_assignments (user_id, farm_id, duty_date)
             VALUES ($1, $2, $3)
             ON CONFLICT (user_id, farm_id, duty_date) DO NOTHING`,
            [uid, farmId, dutyDate]
          );
        }
      });
    } else {
      const targetUserId = parsed.data.userId ?? parsed.data.user_id;
      const onDuty = parsed.data.onDuty ?? parsed.data.on_duty;
      if (!targetUserId || typeof onDuty !== 'boolean') {
        throw new HttpError(400, 'Provide either "userIds" array or "userId" with boolean "onDuty".');
      }

      const userCheck = await query('SELECT id FROM users WHERE id = $1 AND farm_id = $2', [
        targetUserId,
        farmId
      ]);
      if (userCheck.rows.length === 0) {
        throw new HttpError(404, 'User does not belong to this farm.');
      }

      if (onDuty) {
        await query(
          `INSERT INTO duty_assignments (user_id, farm_id, duty_date)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id, farm_id, duty_date) DO NOTHING`,
          [targetUserId, farmId, dutyDate]
        );
      } else {
        await query(
          `DELETE FROM duty_assignments
           WHERE user_id = $1 AND farm_id = $2 AND duty_date = $3`,
          [targetUserId, farmId, dutyDate]
        );
      }
    }

    const assignedRes = await query(
      `SELECT da.user_id, u.username, u.role
       FROM duty_assignments da
       JOIN users u ON u.id = da.user_id AND u.farm_id = da.farm_id
       WHERE da.farm_id = $1 AND da.duty_date = $2
       ORDER BY u.username ASC`,
      [farmId, dutyDate]
    );

    res.json({
      farmId,
      dutyDate,
      assignedUsers: assignedRes.rows.map((r) => ({
        userId: r.user_id,
        username: r.username,
        role: r.role
      }))
    });
  })
);
