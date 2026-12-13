import bcrypt from 'bcryptjs';
import { count, desc, eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { bookings, payments, refreshTokens, users } from '../db/schema.ts';
import {
  requireAdmin,
  requireAuth,
  requirePasswordUpdated,
  type AuthRequest,
} from '../middleware/auth.ts';
import { AppError } from '../middleware/error.ts';
import { recordAuditLog } from '../services/audit.ts';
import { normalizeMobileNumber, validateMobileNumber } from '../utils/calculations.ts';

const router = Router();

router.use(requireAuth, requirePasswordUpdated, requireAdmin);

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'User ID must be at least 3 characters')
    .max(32)
    .regex(/^[a-zA-Z0-9._-]+$/, 'User ID may only contain letters, numbers, dots, underscores, or hyphens'),
  password: z.string().min(6, 'Initial password must be at least 6 characters').max(128),
  fullName: z.string().trim().min(2, 'Full name is required').max(80),
  mobile: z.string().trim().optional().or(z.literal('')),
  email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
  role: z.enum(['admin', 'staff']).default('staff'),
  canManageAll: z.boolean().default(false),
  mustChangePassword: z.boolean().default(true),
});

const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  mobile: z.string().trim().optional().or(z.literal('')),
  email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
  role: z.enum(['admin', 'staff']).optional(),
  canManageAll: z.boolean().optional(),
  isActive: z.boolean().optional(),
  unlockAccount: z.boolean().optional(),
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(6, 'Password must be at least 6 characters').max(128),
  mustChangePassword: z.boolean().default(true),
});

function sanitizeUser(row: typeof users.$inferSelect) {
  return {
    id: row.id,
    username: row.username,
    fullName: row.fullName,
    mobile: row.mobile,
    email: row.email,
    role: row.role,
    canManageAll: row.canManageAll,
    isActive: row.isActive,
    mustChangePassword: row.mustChangePassword,
    failedLoginAttempts: row.failedLoginAttempts,
    lockedUntil: row.lockedUntil,
    lastLogin: row.lastLogin,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * GET /api/users
 */
router.get('/', async (_req, res, next) => {
  try {
    const rows = await db.select().from(users).orderBy(desc(users.createdAt));
    res.json({ users: rows.map(sanitizeUser) });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/users
 */
router.post('/', async (req: AuthRequest, res, next) => {
  try {
    const parsed = createUserSchema.parse(req.body);
    const username = parsed.username.toLowerCase();

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, username))
      .limit(1);

    if (existing) {
      throw new AppError(`User ID "${username}" already exists.`, 409);
    }

    let mobile: string | null = null;
    if (parsed.mobile && parsed.mobile.length > 0) {
      if (!validateMobileNumber(parsed.mobile)) {
        throw new AppError('Enter a valid 10-digit mobile number.', 400);
      }
      mobile = normalizeMobileNumber(parsed.mobile);
    }

    const passwordHash = await bcrypt.hash(parsed.password, 12);

    const [created] = await db
      .insert(users)
      .values({
        username,
        passwordHash,
        fullName: parsed.fullName,
        mobile,
        email: parsed.email || null,
        role: parsed.role,
        canManageAll: parsed.role === 'admin' ? true : parsed.canManageAll,
        isActive: true,
        mustChangePassword: parsed.mustChangePassword,
        createdBy: req.user!.id,
      })
      .returning();

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'CREATE',
      entity: 'user',
      entityId: created.id,
      newValue: sanitizeUser(created),
      req,
    });

    res.status(201).json({ user: sanitizeUser(created) });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/users/:id
 */
router.put('/:id', async (req: AuthRequest, res, next) => {
  try {
    const targetId = Number.parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(targetId)) {
      throw new AppError('Invalid user ID.', 400);
    }

    const [existing] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!existing) {
      throw new AppError('User not found.', 404);
    }

    const parsed = updateUserSchema.parse(req.body);

    if (targetId === req.user!.id) {
      if (parsed.isActive === false) {
        throw new AppError('You cannot deactivate your own administrator account.', 400);
      }
      if (parsed.role === 'staff') {
        throw new AppError('You cannot downgrade your own administrator role.', 400);
      }
    }

    let mobile = existing.mobile;
    if (parsed.mobile !== undefined) {
      if (parsed.mobile === '') {
        mobile = null;
      } else {
        if (!validateMobileNumber(parsed.mobile)) {
          throw new AppError('Enter a valid 10-digit mobile number.', 400);
        }
        mobile = normalizeMobileNumber(parsed.mobile);
      }
    }

    const nextRole = parsed.role ?? existing.role;
    const nextCanManageAll =
      nextRole === 'admin' ? true : (parsed.canManageAll ?? existing.canManageAll);

    const [updated] = await db
      .update(users)
      .set({
        fullName: parsed.fullName ?? existing.fullName,
        mobile,
        email: parsed.email !== undefined ? parsed.email || null : existing.email,
        role: nextRole,
        canManageAll: nextCanManageAll,
        isActive: parsed.isActive ?? existing.isActive,
        failedLoginAttempts:
          parsed.unlockAccount || parsed.isActive === true ? 0 : existing.failedLoginAttempts,
        lockedUntil: parsed.unlockAccount || parsed.isActive === true ? null : existing.lockedUntil,
        updatedAt: new Date(),
      })
      .where(eq(users.id, targetId))
      .returning();

    if (parsed.isActive === false) {
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.userId, targetId));
    }

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'UPDATE',
      entity: 'user',
      entityId: targetId,
      oldValue: sanitizeUser(existing),
      newValue: sanitizeUser(updated),
      req,
    });

    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/users/:id/reset-password
 */
router.post('/:id/reset-password', async (req: AuthRequest, res, next) => {
  try {
    const targetId = Number.parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(targetId)) {
      throw new AppError('Invalid user ID.', 400);
    }

    const [existing] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!existing) {
      throw new AppError('User not found.', 404);
    }

    const parsed = resetPasswordSchema.parse(req.body);
    const passwordHash = await bcrypt.hash(parsed.newPassword, 12);
    const now = new Date();

    const [updated] = await db
      .update(users)
      .set({
        passwordHash,
        mustChangePassword: parsed.mustChangePassword,
        failedLoginAttempts: 0,
        lockedUntil: null,
        updatedAt: now,
      })
      .where(eq(users.id, targetId))
      .returning();

    await db
      .update(refreshTokens)
      .set({ revokedAt: now })
      .where(eq(refreshTokens.userId, targetId));

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'RESET_PASSWORD',
      entity: 'user',
      entityId: targetId,
      newValue: { username: existing.username, mustChangePassword: parsed.mustChangePassword },
      req,
    });

    res.json({ ok: true, user: sanitizeUser(updated) });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/users/:id
 */
router.delete('/:id', async (req: AuthRequest, res, next) => {
  try {
    const targetId = Number.parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(targetId)) {
      throw new AppError('Invalid user ID.', 400);
    }
    if (targetId === req.user!.id) {
      throw new AppError('You cannot delete your own account.', 400);
    }

    const [existing] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!existing) {
      throw new AppError('User not found.', 404);
    }

    const [{ value: bookingRefs }] = await db
      .select({ value: count() })
      .from(bookings)
      .where(eq(bookings.createdBy, targetId));

    const [{ value: paymentRefs }] = await db
      .select({ value: count() })
      .from(payments)
      .where(eq(payments.receivedBy, targetId));

    if (Number(bookingRefs) > 0 || Number(paymentRefs) > 0) {
      throw new AppError(
        'Cannot delete user with historical bookings or payments. Deactivate the account instead to preserve financial audit records.',
        409,
      );
    }

    await db.delete(users).where(eq(users.id, targetId));

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'DELETE',
      entity: 'user',
      entityId: targetId,
      oldValue: sanitizeUser(existing),
      req,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
