import { and, count, desc, eq, gte, lte } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { getSettingsRow, seedSampleBookingsIfEmpty } from '../db/seed.ts';
import { appSettings, auditLogs } from '../db/schema.ts';
import {
  requireAdmin,
  requireAuth,
  requirePasswordUpdated,
  type AuthRequest,
} from '../middleware/auth.ts';
import { AppError } from '../middleware/error.ts';
import { recordAuditLog } from '../services/audit.ts';

const router = Router();

const settingsUpdateSchema = z.object({
  businessName: z.string().trim().min(2).max(100),
  businessAddress: z.string().trim().max(250).optional().default(''),
  businessPhone: z.string().trim().max(40).optional().default(''),
  logoUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) => val === '' || /^https?:\/\//i.test(val),
      'Logo URL must start with http:// or https://',
    )
    .optional()
    .default(''),
  currencyCode: z.string().trim().min(2).max(10).default('INR'),
  currencySymbol: z.string().trim().min(1).max(6).default('₹'),
  currencyLocale: z.string().trim().min(2).max(20).default('en-IN'),
  receiptFooter: z.string().trim().max(300).optional().default(''),
});

/**
 * GET /api/settings/public
 * Public branding & currency settings for login and formatting.
 */
router.get('/settings/public', async (_req, res, next) => {
  try {
    const row = await getSettingsRow();
    res.json({
      settings: {
        businessName: row.businessName,
        logoUrl: row.logoUrl,
        currencyCode: row.currencyCode,
        currencySymbol: row.currencySymbol,
        currencyLocale: row.currencyLocale,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/settings (Authenticated)
 */
router.get('/settings', requireAuth, async (_req, res, next) => {
  try {
    const row = await getSettingsRow();
    res.json({ settings: row });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/settings (Admin only)
 */
router.put(
  '/settings',
  requireAuth,
  requirePasswordUpdated,
  requireAdmin,
  async (req: AuthRequest, res, next) => {
    try {
      const existing = await getSettingsRow();
      const parsed = settingsUpdateSchema.parse(req.body);

      const [updated] = await db
        .update(appSettings)
        .set({
          businessName: parsed.businessName,
          businessAddress: parsed.businessAddress,
          businessPhone: parsed.businessPhone,
          logoUrl: parsed.logoUrl,
          currencyCode: parsed.currencyCode,
          currencySymbol: parsed.currencySymbol,
          currencyLocale: parsed.currencyLocale,
          receiptFooter: parsed.receiptFooter,
          updatedBy: req.user!.id,
          updatedAt: new Date(),
        })
        .where(eq(appSettings.id, existing.id))
        .returning();

      await recordAuditLog({
        userId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'UPDATE',
        entity: 'settings',
        entityId: updated.id,
        oldValue: existing,
        newValue: updated,
        req,
      });

      res.json({ settings: updated });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /api/audit-logs (Admin only)
 */
router.get(
  '/audit-logs',
  requireAuth,
  requirePasswordUpdated,
  requireAdmin,
  async (req, res, next) => {
    try {
      const entity = typeof req.query['entity'] === 'string' ? req.query['entity'].trim() : '';
      const action = typeof req.query['action'] === 'string' ? req.query['action'].trim() : '';
      const userId = Number.parseInt(String(req.query['userId'] ?? ''), 10);
      const dateFrom = typeof req.query['dateFrom'] === 'string' ? req.query['dateFrom'].trim() : '';
      const dateTo = typeof req.query['dateTo'] === 'string' ? req.query['dateTo'].trim() : '';
      const page = Math.max(1, Number.parseInt(String(req.query['page'] ?? '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query['limit'] ?? '25'), 10) || 25));
      const offset = (page - 1) * limit;

      const conditions = [];
      if (entity) conditions.push(eq(auditLogs.entity, entity));
      if (action) conditions.push(eq(auditLogs.action, action));
      if (Number.isFinite(userId)) conditions.push(eq(auditLogs.userId, userId));
      if (dateFrom) {
        const dt = new Date(dateFrom);
        if (!Number.isNaN(dt.getTime())) conditions.push(gte(auditLogs.createdAt, dt));
      }
      if (dateTo) {
        const dt = new Date(dateTo);
        if (!Number.isNaN(dt.getTime())) {
          dt.setHours(23, 59, 59, 999);
          conditions.push(lte(auditLogs.createdAt, dt));
        }
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [{ value: total }] = await db
        .select({ value: count() })
        .from(auditLogs)
        .where(whereClause);

      const items = await db
        .select()
        .from(auditLogs)
        .where(whereClause)
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(limit)
        .offset(offset);

      res.json({
        items,
        total: Number(total),
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(Number(total) / limit)),
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * POST /api/admin/seed-samples (Admin only)
 */
router.post(
  '/admin/seed-samples',
  requireAuth,
  requirePasswordUpdated,
  requireAdmin,
  async (req: AuthRequest, res, next) => {
    try {
      const created = await seedSampleBookingsIfEmpty(req.user!.id);
      if (created === 0) {
        throw new AppError('Bookings already exist in the database.', 409);
      }
      await recordAuditLog({
        userId: req.user!.id,
        actorUsername: req.user!.username,
        action: 'CREATE',
        entity: 'booking',
        entityId: 'sample-seed',
        newValue: { seededCount: created },
        req,
      });
      res.json({ ok: true, seededCount: created });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
