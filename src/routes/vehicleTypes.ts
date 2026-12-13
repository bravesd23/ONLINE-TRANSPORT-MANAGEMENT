import { and, asc, count, eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { ensureBaseCatalogSeeded } from '../db/seed.ts';
import { bookings, vehicleTypes } from '../db/schema.ts';
import {
  requireAdmin,
  requireAuth,
  requirePasswordUpdated,
  type AuthRequest,
} from '../middleware/auth.ts';
import { AppError } from '../middleware/error.ts';
import { recordAuditLog } from '../services/audit.ts';

const router = Router();
router.use(requireAuth, requirePasswordUpdated);

const vehicleTypeSchema = z.object({
  name: z.string().trim().min(2, 'Vehicle type name is required').max(40),
  description: z.string().trim().max(160).optional().or(z.literal('')),
  isActive: z.boolean().optional().default(true),
});

/**
 * GET /api/vehicle-types
 */
router.get('/', async (req, res, next) => {
  try {
    await ensureBaseCatalogSeeded();
    const activeOnly = req.query['activeOnly'] === 'true';
    const rows = activeOnly
      ? await db
          .select()
          .from(vehicleTypes)
          .where(eq(vehicleTypes.isActive, true))
          .orderBy(asc(vehicleTypes.id))
      : await db.select().from(vehicleTypes).orderBy(asc(vehicleTypes.id));

    res.json({ vehicleTypes: rows });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/vehicle-types (Admin only)
 */
router.post('/', requireAdmin, async (req: AuthRequest, res, next) => {
  try {
    const parsed = vehicleTypeSchema.parse(req.body);

    const [existing] = await db
      .select()
      .from(vehicleTypes)
      .where(eq(vehicleTypes.name, parsed.name))
      .limit(1);

    if (existing) {
      throw new AppError(`Vehicle type "${parsed.name}" already exists.`, 409);
    }

    const [created] = await db
      .insert(vehicleTypes)
      .values({
        name: parsed.name,
        description: parsed.description || null,
        isActive: parsed.isActive,
      })
      .returning();

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'CREATE',
      entity: 'vehicle_type',
      entityId: created.id,
      newValue: created,
      req,
    });

    res.status(201).json({ vehicleType: created });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/vehicle-types/:id (Admin only)
 */
router.put('/:id', requireAdmin, async (req: AuthRequest, res, next) => {
  try {
    const id = Number.parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(id)) throw new AppError('Invalid vehicle type ID.', 400);

    const [existing] = await db
      .select()
      .from(vehicleTypes)
      .where(eq(vehicleTypes.id, id))
      .limit(1);

    if (!existing) throw new AppError('Vehicle type not found.', 404);

    const parsed = vehicleTypeSchema.partial().parse(req.body);

    const [updated] = await db
      .update(vehicleTypes)
      .set({
        name: parsed.name ?? existing.name,
        description:
          parsed.description !== undefined ? parsed.description || null : existing.description,
        isActive: parsed.isActive ?? existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(vehicleTypes.id, id))
      .returning();

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'UPDATE',
      entity: 'vehicle_type',
      entityId: id,
      oldValue: existing,
      newValue: updated,
      req,
    });

    res.json({ vehicleType: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/vehicle-types/:id (Admin only)
 */
router.delete('/:id', requireAdmin, async (req: AuthRequest, res, next) => {
  try {
    const id = Number.parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(id)) throw new AppError('Invalid vehicle type ID.', 400);

    const [existing] = await db
      .select()
      .from(vehicleTypes)
      .where(eq(vehicleTypes.id, id))
      .limit(1);

    if (!existing) throw new AppError('Vehicle type not found.', 404);

    const [{ value: bookingRefs }] = await db
      .select({ value: count() })
      .from(bookings)
      .where(and(eq(bookings.vehicleTypeId, id), eq(bookings.isDeleted, false)));

    if (Number(bookingRefs) > 0) {
      throw new AppError(
        'Cannot delete vehicle type that is used in active bookings. Deactivate it instead.',
        409,
      );
    }

    await db.delete(vehicleTypes).where(eq(vehicleTypes.id, id));

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'DELETE',
      entity: 'vehicle_type',
      entityId: id,
      oldValue: existing,
      req,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
