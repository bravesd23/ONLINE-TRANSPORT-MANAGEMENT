import type { NextFunction, Request, Response } from 'express';
import { count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifyAccessToken } from '../lib/jwt.ts';
import { ensureBaseCatalogSeeded } from '../db/seed.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string | null;
  username: string;
  fullName: string;
  mobile: string | null;
  email: string | null;
  role: 'admin' | 'staff';
  canManageAll: boolean;
  isActive: boolean;
  mustChangePassword: boolean;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

function toAuthenticatedUser(row: typeof users.$inferSelect): AuthenticatedUser {
  return {
    id: row.id,
    uid: row.uid ?? null,
    username: row.username,
    fullName: row.fullName,
    mobile: row.mobile ?? null,
    email: row.email ?? null,
    role: row.role === 'admin' ? 'admin' : 'staff',
    canManageAll: row.canManageAll,
    isActive: row.isActive,
    mustChangePassword: row.mustChangePassword,
  };
}

/**
 * Authenticates requests via either:
 * 1. Application JWT access token (issued by /api/auth/login)
 * 2. Firebase ID token (Google Sign-In via Firebase Auth, linked atomically to users.uid)
 */
export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing bearer token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty bearer token' });
    return;
  }

  try {
    // Attempt local application JWT verification first
    try {
      const payload = verifyAccessToken(token);
      const [userRow] = await db
        .select()
        .from(users)
        .where(eq(users.id, payload.sub))
        .limit(1);

      if (!userRow) {
        res.status(401).json({ error: 'Unauthorized: Account not found' });
        return;
      }
      if (!userRow.isActive) {
        res.status(403).json({ error: 'Account is deactivated. Contact administrator.' });
        return;
      }

      req.user = toAuthenticatedUser(userRow);
      next();
      return;
    } catch {
      // Fall through to Firebase ID token verification
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const uid = decoded.uid;
    const email = decoded.email ?? '';
    const displayName = decoded.name ?? (email ? email.split('@')[0] : 'Admin User');

    // Look up existing user by Firebase UID or email
    let [existing] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);

    if (!existing && email) {
      const [byEmail] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (byEmail) {
        const [updated] = await db
          .update(users)
          .set({ uid, lastLogin: new Date(), updatedAt: new Date() })
          .where(eq(users.id, byEmail.id))
          .returning();
        existing = updated;
      }
    }

    // No public sign-up: only allow automatic provisioning if ZERO admin accounts exist yet
    if (!existing) {
      const [{ value: totalUsers }] = await db.select({ value: count() }).from(users);
      if (Number(totalUsers) === 0) {
        await ensureBaseCatalogSeeded();
        const usernameBase = (email ? email.split('@')[0] : 'admin').replace(/[^a-zA-Z0-9._-]/g, '');
        const [created] = await db
          .insert(users)
          .values({
            uid,
            username: usernameBase || 'admin',
            fullName: displayName,
            email: email || null,
            role: 'admin',
            canManageAll: true,
            isActive: true,
            mustChangePassword: false,
            lastLogin: new Date(),
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: { email: email || null, lastLogin: new Date(), updatedAt: new Date() },
          })
          .returning();
        existing = created;
      } else {
        res.status(403).json({
          error: 'No account is linked to this Google profile. Ask an administrator to create your account.',
        });
        return;
      }
    }

    if (!existing.isActive) {
      res.status(403).json({ error: 'Account is deactivated. Contact administrator.' });
      return;
    }

    req.user = toAuthenticatedUser(existing);
    next();
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
};

/**
 * Enforces forced password change on first login before accessing workspace APIs.
 */
export const requirePasswordUpdated = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (req.user?.mustChangePassword) {
    res.status(403).json({
      error: 'You must change your temporary password before continuing.',
      code: 'MUST_CHANGE_PASSWORD',
    });
    return;
  }
  next();
};

/**
 * Restricts route access to Admin role only.
 */
export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden: Administrator access required' });
    return;
  }
  next();
};
