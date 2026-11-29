import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { serializeAuditLog } from '../services/auditService.js';
import { HttpError, asyncHandler } from '../utils/httpError.js';

const router = Router();
const uuidSchema = z.string().uuid('Invalid UUID');

// Audit logs are strictly visible ONLY to super_admin
router.use(requireAuth, requireRoles('super_admin'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const conditions = [];
    const params = [];

    const farmFilter = req.query.farmId || req.query.farm_id;
    if (farmFilter) {
      if (!uuidSchema.safeParse(farmFilter).success) {
        throw new HttpError(400, 'Invalid farmId filter.');
      }
      params.push(farmFilter);
      conditions.push(`al.farm_id = $${params.length}`);
    }

    if (req.query.action && typeof req.query.action === 'string') {
      params.push(req.query.action.trim());
      conditions.push(`al.action = $${params.length}`);
    }

    const limit = Math.min(Math.max(Number(req.query.limit || 50), 1), 200);
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit);

    const { rows } = await query(
      `SELECT al.id, al.actor_user_id, al.actor_username,
              al.target_user_id, al.target_username,
              al.farm_id, al.action, al.metadata, al.created_at,
              f.name AS farm_name
       FROM audit_logs al
       LEFT JOIN farms f ON f.id = al.farm_id
       ${whereClause}
       ORDER BY al.created_at DESC
       LIMIT $${params.length}`,
      params
    );

    res.json({ logs: rows.map(serializeAuditLog) });
  })
);

export default router;
