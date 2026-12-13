import bcrypt from 'bcryptjs';
import { and, count, eq, isNull } from 'drizzle-orm';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { ensureBaseCatalogSeeded, seedSampleBookingsIfEmpty } from '../db/seed.ts';
import { refreshTokens, users } from '../db/schema.ts';
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../lib/jwt.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { AppError } from '../middleware/error.ts';
import { recordAuditLog } from '../services/audit.ts';
import { normalizeMobileNumber, validateMobileNumber } from '../utils/calculations.ts';

const router = Router();
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login requests. Please wait a few minutes and try again.' },
});

const loginSchema = z.object({
  username: z.string().trim().min(2, 'User ID is required').max(64),
  password: z.string().min(1, 'Password is required').max(128),
  portal: z.enum(['admin', 'staff']).optional(),
});

const bootstrapSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'User ID must be at least 3 characters')
    .max(32)
    .regex(/^[a-zA-Z0-9._-]+$/, 'User ID may only contain letters, numbers, dots, underscores, or hyphens'),
  fullName: z.string().trim().min(2, 'Full name is required').max(80),
  mobile: z.string().trim().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  seedSamples: z.boolean().optional().default(true),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .max(128)
    .refine(
      (val) => /[A-Za-z]/.test(val) && /[0-9]/.test(val),
      'New password must contain at least one letter and one number',
    ),
});

async function ensureEnvAdminIfConfigured(): Promise<void> {
  const envAdminPass = process.env['ADMIN_INITIAL_PASSWORD'];
  if (!envAdminPass || envAdminPass.trim().length < 8) return;

  const [{ value: adminCount }] = await db
    .select({ value: count() })
    .from(users)
    .where(eq(users.role, 'admin'));

  if (Number(adminCount) > 0) return;

  await ensureBaseCatalogSeeded();
  const passwordHash = await bcrypt.hash(envAdminPass.trim(), 12);
  const [admin] = await db
    .insert(users)
    .values({
      username: 'admin',
      passwordHash,
      fullName: 'Fleet Administrator',
      role: 'admin',
      canManageAll: true,
      isActive: true,
      mustChangePassword: false,
    })
    .onConflictDoNothing({ target: users.username })
    .returning();

  if (admin) {
    await seedSampleBookingsIfEmpty(admin.id);
  }
}

async function issueSessionTokens(user: typeof users.$inferSelect) {
  const accessToken = signAccessToken({
    sub: user.id,
    username: user.username,
    role: user.role === 'admin' ? 'admin' : 'staff',
  });
  const refresh = signRefreshToken(user.id);
  await db.insert(refreshTokens).values({
    userId: user.id,
    tokenHash: refresh.tokenHash,
    expiresAt: refresh.expiresAt,
  });

  return {
    accessToken,
    refreshToken: refresh.token,
    user: {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      mobile: user.mobile,
      email: user.email,
      role: user.role === 'admin' ? 'admin' : 'staff',
      canManageAll: user.canManageAll,
      isActive: user.isActive,
      mustChangePassword: user.mustChangePassword,
      lastLogin: user.lastLogin,
    },
  };
}

/**
 * GET /api/auth/bootstrap-status
 * Indicates whether first-run admin setup is required.
 */
router.get('/bootstrap-status', async (_req, res, next) => {
  try {
    await ensureEnvAdminIfConfigured();
    const [{ value: userCount }] = await db.select({ value: count() }).from(users);
    res.json({
      needsSetup: Number(userCount) === 0,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/bootstrap
 * One-time admin registration when zero accounts exist in the database.
 */
router.post('/bootstrap', async (req, res, next) => {
  try {
    await ensureEnvAdminIfConfigured();
    const [{ value: userCount }] = await db.select({ value: count() }).from(users);
    if (Number(userCount) > 0) {
      throw new AppError('Initial administrator setup is already complete.', 409, 'SETUP_LOCKED');
    }

    const parsed = bootstrapSchema.parse(req.body);
    let normalizedMobile: string | null = null;
    if (parsed.mobile && parsed.mobile.length > 0) {
      if (!validateMobileNumber(parsed.mobile)) {
        throw new AppError('Enter a valid 10-digit Indian mobile number.', 400);
      }
      normalizedMobile = normalizeMobileNumber(parsed.mobile);
    }

    await ensureBaseCatalogSeeded();
    const passwordHash = await bcrypt.hash(parsed.password, 12);

    const [created] = await db
      .insert(users)
      .values({
        username: parsed.username.toLowerCase(),
        passwordHash,
        fullName: parsed.fullName,
        mobile: normalizedMobile,
        role: 'admin',
        canManageAll: true,
        isActive: true,
        mustChangePassword: false,
        lastLogin: new Date(),
      })
      .returning();

    if (parsed.seedSamples) {
      await seedSampleBookingsIfEmpty(created.id);
    }

    await recordAuditLog({
      userId: created.id,
      actorUsername: created.username,
      action: 'CREATE',
      entity: 'user',
      entityId: created.id,
      newValue: { username: created.username, role: 'admin', initialBootstrap: true },
      req,
    });

    const session = await issueSessionTokens(created);
    res.status(201).json(session);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/login
 * Credential login with 5-attempt lockout protection.
 */
router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    await ensureEnvAdminIfConfigured();
    const parsed = loginSchema.parse(req.body);
    const username = parsed.username.toLowerCase();

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.username, username))
      .limit(1);

    if (!user || !user.passwordHash) {
      throw new AppError('Invalid User ID or password.', 401, 'INVALID_CREDENTIALS');
    }

    if (!user.isActive) {
      throw new AppError('Your account has been deactivated by the administrator.', 403, 'ACCOUNT_INACTIVE');
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      const remainingMinutes = Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 60000);
      throw new AppError(
        `Account temporarily locked due to failed login attempts. Try again in ${remainingMinutes} minute(s) or ask an administrator to reset your password.`,
        423,
        'ACCOUNT_LOCKED',
      );
    }

    const isMatch = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!isMatch) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;
      const lockedUntil = shouldLock ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000) : null;

      await db
        .update(users)
        .set({
          failedLoginAttempts: nextAttempts,
          lockedUntil,
          updatedAt: now,
        })
        .where(eq(users.id, user.id));

      if (shouldLock) {
        await recordAuditLog({
          userId: user.id,
          actorUsername: user.username,
          action: 'LOCKOUT',
          entity: 'auth',
          entityId: user.id,
          newValue: { reason: '5 consecutive failed login attempts', lockedUntil },
          req,
        });
        throw new AppError(
          `Account locked for ${LOCKOUT_MINUTES} minutes after 5 failed login attempts.`,
          423,
          'ACCOUNT_LOCKED',
        );
      }

      const remaining = MAX_FAILED_ATTEMPTS - nextAttempts;
      throw new AppError(
        `Invalid User ID or password. ${remaining} attempt(s) remaining before lockout.`,
        401,
        'INVALID_CREDENTIALS',
      );
    }

    if (parsed.portal === 'admin' && user.role !== 'admin') {
      throw new AppError(
        'This portal is restricted to Administrators. Please switch to Staff Login.',
        403,
        'WRONG_PORTAL',
      );
    }
    if (parsed.portal === 'staff' && user.role !== 'staff') {
      throw new AppError(
        'Administrator accounts must sign in using the Administrator Login tab.',
        403,
        'WRONG_PORTAL',
      );
    }

    const [updatedUser] = await db
      .update(users)
      .set({
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLogin: now,
        updatedAt: now,
      })
      .where(eq(users.id, user.id))
      .returning();

    await recordAuditLog({
      userId: updatedUser.id,
      actorUsername: updatedUser.username,
      action: 'LOGIN',
      entity: 'auth',
      entityId: updatedUser.id,
      newValue: { method: 'credentials' },
      req,
    });

    const session = await issueSessionTokens(updatedUser);
    res.json(session);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/refresh
 * Rotates refresh token and issues a fresh access token.
 */
router.post('/refresh', async (req, res, next) => {
  try {
    const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
    if (!refreshToken) {
      throw new AppError('Refresh token is required.', 400);
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      throw new AppError('Invalid or expired refresh token.', 401);
    }

    const tokenHash = hashToken(refreshToken);
    const [stored] = await db
      .select()
      .from(refreshTokens)
      .where(and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)))
      .limit(1);

    if (!stored || stored.expiresAt < new Date()) {
      throw new AppError('Refresh session expired or revoked. Please sign in again.', 401);
    }

    const [user] = await db.select().from(users).where(eq(users.id, decoded.sub)).limit(1);
    if (!user || !user.isActive) {
      throw new AppError('Account inactive or unavailable.', 403);
    }

    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.id, stored.id));

    const session = await issueSessionTokens(user);
    res.json(session);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/logout
 * Revokes the provided refresh token.
 */
router.post('/logout', async (req, res, next) => {
  try {
    const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken.trim() : '';
    if (refreshToken) {
      const tokenHash = hashToken(refreshToken);
      await db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.tokenHash, tokenHash));
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/me
 */
router.get('/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.user });
});

/**
 * POST /api/auth/change-password
 * Updates password and clears mustChangePassword flag.
 */
router.post('/change-password', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const userId = req.user!.id;
    const parsed = changePasswordSchema.parse(req.body);

    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      throw new AppError('User not found.', 404);
    }

    if (user.passwordHash) {
      if (!parsed.currentPassword) {
        throw new AppError('Current password is required.', 400);
      }
      const matches = await bcrypt.compare(parsed.currentPassword, user.passwordHash);
      if (!matches) {
        throw new AppError('Current password is incorrect.', 400);
      }
      const sameAsOld = await bcrypt.compare(parsed.newPassword, user.passwordHash);
      if (sameAsOld) {
        throw new AppError('New password must be different from your current password.', 400);
      }
    }

    const newHash = await bcrypt.hash(parsed.newPassword, 12);
    const now = new Date();

    await db
      .update(users)
      .set({
        passwordHash: newHash,
        mustChangePassword: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
        updatedAt: now,
      })
      .where(eq(users.id, userId));

    // Revoke previous refresh tokens for safety
    await db
      .update(refreshTokens)
      .set({ revokedAt: now })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));

    await recordAuditLog({
      userId,
      actorUsername: user.username,
      action: 'CHANGE_PASSWORD',
      entity: 'auth',
      entityId: userId,
      req,
    });

    const [refreshedUser] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const session = await issueSessionTokens(refreshedUser);
    res.json({ ok: true, ...session });
  } catch (err) {
    next(err);
  }
});

export default router;
