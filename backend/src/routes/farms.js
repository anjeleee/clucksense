import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { recordAuditLog } from '../services/auditService.js';
import { HttpError, asyncHandler } from '../utils/httpError.js';

const router = Router();

const uuidParamSchema = z.string().uuid('Invalid farm ID');

const createFarmSchema = z.object({
  name: z.string().trim().min(2).max(120),
  locationLabel: z.string().trim().min(2).max(200).optional(),
  location_label: z.string().trim().min(2).max(200).optional(),
  smsEnabled: z.boolean().optional(),
  sms_enabled: z.boolean().optional(),
  smsDailyLimit: z.number().int().min(0).max(10_000).optional(),
  sms_daily_limit: z.number().int().min(0).max(10_000).optional(),
  managersCanCreateStaff: z.boolean().optional(),
  managers_can_create_staff: z.boolean().optional(),
  active: z.boolean().optional()
});

const updateFarmSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  locationLabel: z.string().trim().min(2).max(200).optional(),
  location_label: z.string().trim().min(2).max(200).optional(),
  smsEnabled: z.boolean().optional(),
  sms_enabled: z.boolean().optional(),
  smsDailyLimit: z.number().int().min(0).max(10_000).optional(),
  sms_daily_limit: z.number().int().min(0).max(10_000).optional(),
  managersCanCreateStaff: z.boolean().optional(),
  managers_can_create_staff: z.boolean().optional(),
  active: z.boolean().optional()
});

function serializeFarm(row) {
  return {
    id: row.id,
    name: row.name,
    locationLabel: row.location_label,
    smsEnabled: Boolean(row.sms_enabled),
    smsDailyLimit: Number(row.sms_daily_limit ?? 20),
    managersCanCreateStaff: Boolean(row.managers_can_create_staff),
    active: Boolean(row.active),
    cameraCount: Number(row.camera_count || 0),
    createdAt: row.created_at
  };
}

// All farms CRUD endpoints are restricted strictly to super_admin
router.use(requireAuth, requireRoles('super_admin'));

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT f.id, f.name, f.location_label, f.sms_enabled, f.sms_daily_limit,
              f.managers_can_create_staff, f.active, f.created_at,
              COUNT(c.id) AS camera_count
       FROM farms f
       LEFT JOIN cameras c ON c.farm_id = f.id
       GROUP BY f.id, f.name, f.location_label, f.sms_enabled, f.sms_daily_limit,
                f.managers_can_create_staff, f.active, f.created_at
       ORDER BY f.name ASC`
    );
    res.json({ farms: rows.map(serializeFarm) });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const idCheck = uuidParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid farm ID.');
    }

    const { rows } = await query(
      `SELECT f.id, f.name, f.location_label, f.sms_enabled, f.sms_daily_limit,
              f.managers_can_create_staff, f.active, f.created_at,
              COUNT(c.id) AS camera_count
       FROM farms f
       LEFT JOIN cameras c ON c.farm_id = f.id
       WHERE f.id = $1
       GROUP BY f.id, f.name, f.location_label, f.sms_enabled, f.sms_daily_limit,
                f.managers_can_create_staff, f.active, f.created_at`,
      [req.params.id]
    );

    if (rows.length === 0) {
      throw new HttpError(404, 'Farm not found.');
    }

    res.json({ farm: serializeFarm(rows[0]) });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = createFarmSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid farm data.');
    }

    const locationLabel = parsed.data.locationLabel ?? parsed.data.location_label;
    if (!locationLabel) {
      throw new HttpError(400, 'locationLabel is required.');
    }

    const smsEnabled = parsed.data.smsEnabled ?? parsed.data.sms_enabled ?? true;
    const smsDailyLimit = parsed.data.smsDailyLimit ?? parsed.data.sms_daily_limit ?? 20;
    const managersCanCreateStaff =
      parsed.data.managersCanCreateStaff ?? parsed.data.managers_can_create_staff ?? false;
    const active = parsed.data.active ?? true;

    const { rows } = await query(
      `INSERT INTO farms (
         name, location_label, sms_enabled, sms_daily_limit, managers_can_create_staff, active
       )
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, location_label, sms_enabled, sms_daily_limit,
                 managers_can_create_staff, active, created_at`,
      [parsed.data.name, locationLabel, smsEnabled, smsDailyLimit, managersCanCreateStaff, active]
    );

    const created = rows[0];
    await recordAuditLog({
      actorUserId: req.user.id,
      actorUsername: req.user.username,
      targetUserId: null,
      targetUsername: created.name,
      farmId: created.id,
      action: 'farm_created',
      metadata: { managersCanCreateStaff }
    });

    res.status(201).json({ farm: serializeFarm({ ...created, camera_count: 0 }) });
  })
);

async function handleUpdateFarm(req, res) {
  const idCheck = uuidParamSchema.safeParse(req.params.id);
  if (!idCheck.success) {
    throw new HttpError(400, 'Invalid farm ID.');
  }

  const parsed = updateFarmSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid update payload.');
  }

  const existingRes = await query('SELECT * FROM farms WHERE id = $1', [req.params.id]);
  if (existingRes.rows.length === 0) {
    throw new HttpError(404, 'Farm not found.');
  }
  const current = existingRes.rows[0];

  const nextLocation =
    parsed.data.locationLabel ?? parsed.data.location_label ?? current.location_label;
  const nextSmsEnabled =
    parsed.data.smsEnabled ?? parsed.data.sms_enabled ?? current.sms_enabled;
  const nextSmsLimit =
    parsed.data.smsDailyLimit ?? parsed.data.sms_daily_limit ?? current.sms_daily_limit;
  const nextManagersCanCreateStaff =
    parsed.data.managersCanCreateStaff ??
    parsed.data.managers_can_create_staff ??
    Boolean(current.managers_can_create_staff);

  const { rows } = await query(
    `UPDATE farms
     SET name = $1,
         location_label = $2,
         sms_enabled = $3,
         sms_daily_limit = $4,
         managers_can_create_staff = $5,
         active = $6
     WHERE id = $7
     RETURNING id, name, location_label, sms_enabled, sms_daily_limit,
               managers_can_create_staff, active, created_at`,
    [
      parsed.data.name ?? current.name,
      nextLocation,
      nextSmsEnabled,
      nextSmsLimit,
      nextManagersCanCreateStaff,
      parsed.data.active ?? current.active,
      req.params.id
    ]
  );

  await recordAuditLog({
    actorUserId: req.user.id,
    actorUsername: req.user.username,
    targetUserId: null,
    targetUsername: rows[0].name,
    farmId: rows[0].id,
    action: 'farm_updated',
    metadata: { managersCanCreateStaff: nextManagersCanCreateStaff, active: rows[0].active }
  });

  const camCountRes = await query('SELECT COUNT(*) AS camera_count FROM cameras WHERE farm_id = $1', [
    req.params.id
  ]);

  res.json({
    farm: serializeFarm({
      ...rows[0],
      camera_count: camCountRes.rows[0]?.camera_count || 0
    })
  });
}

router.put('/:id', asyncHandler(handleUpdateFarm));
router.patch('/:id', asyncHandler(handleUpdateFarm));

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const idCheck = uuidParamSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      throw new HttpError(400, 'Invalid farm ID.');
    }

    const { rowCount } = await query('DELETE FROM farms WHERE id = $1', [req.params.id]);
    if (rowCount === 0) {
      throw new HttpError(404, 'Farm not found.');
    }

    res.json({ deleted: true });
  })
);

export default router;
