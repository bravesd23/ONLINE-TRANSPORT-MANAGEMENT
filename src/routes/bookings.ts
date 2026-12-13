import { and, asc, count, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { getSettingsRow } from '../db/seed.ts';
import { bookings, factories, materials, payments, users, vehicleTypes } from '../db/schema.ts';
import {
  requireAdmin,
  requireAuth,
  requirePasswordUpdated,
  type AuthRequest,
} from '../middleware/auth.ts';
import { AppError } from '../middleware/error.ts';
import { recordAuditLog } from '../services/audit.ts';
import { generateBookingReceiptPdf } from '../services/pdfReceipt.ts';
import {
  calculatePaymentSummary,
  generateBookingNumber,
  normalizeMobileNumber,
  normalizeVehicleNumber,
  roundCurrency,
  validateMobileNumber,
  validateNewPayment,
  validateVehicleNumber,
} from '../utils/calculations.ts';
import { canModifyBooking } from '../utils/authorization.ts';

const router = Router();
router.use(requireAuth, requirePasswordUpdated);

const bookingCreateSchema = z.object({
  bookingDate: z.string().optional(),
  vehicleNumber: z.string().trim().min(4, 'Vehicle number is required').max(20),
  vehicleTypeId: z.coerce.number().int().positive('Vehicle type is required'),
  ownerName: z.string().trim().min(2, 'Vehicle owner name is required').max(80),
  ownerMobile: z.string().trim().min(10, 'Vehicle owner mobile is required').max(20),
  customerName: z.string().trim().max(80).optional().or(z.literal('')),
  customerMobile: z.string().trim().max(20).optional().or(z.literal('')),
  factoryName: z.string().trim().max(120).optional().or(z.literal('')),
  materials: z.string().trim().max(250).optional().or(z.literal('')),
  fromLocation: z.string().trim().min(2, 'Pickup location is required').max(120),
  toLocation: z.string().trim().min(2, 'Destination is required').max(120),
  tripDate: z.string().min(1, 'Trip date and time is required'),
  totalFare: z.coerce.number().positive('Total fare must be greater than 0'),
  advanceAmount: z.coerce.number().min(0, 'Advance cannot be negative').default(0),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});

const bookingUpdateSchema = bookingCreateSchema.partial();

function normalizeCatalogValue(value?: string | null): string | null {
  if (!value) return null;
  const cleaned = value.trim().replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned : null;
}

async function syncSharedBookingMasterData(
  executor: Pick<typeof db, 'insert'>,
  userId: number,
  factoryName: string | null,
  materialsValue: string | null,
) {
  if (factoryName) {
    await executor
      .insert(factories)
      .values({
        name: factoryName,
        normalizedName: factoryName.toLowerCase(),
        createdBy: userId,
      })
      .onConflictDoNothing({ target: factories.normalizedName });
  }
  if (materialsValue) {
    await executor
      .insert(materials)
      .values({
        name: materialsValue,
        normalizedName: materialsValue.toLowerCase(),
        createdBy: userId,
      })
      .onConflictDoNothing({ target: materials.normalizedName });
  }
}

const paymentCreateSchema = z.object({
  amount: z.coerce.number().positive('Payment amount must be greater than 0'),
  mode: z.enum(['Cash', 'UPI', 'Bank Transfer', 'Cheque']),
  referenceNo: z.string().trim().max(80).optional().or(z.literal('')),
  paidAt: z.string().optional(),
  note: z.string().trim().max(300).optional().or(z.literal('')),
});

/**
 * GET /api/bookings/staff-options
 * Lightweight list of users for filter dropdowns.
 */
router.get('/staff-options', async (_req, res, next) => {
  try {
    const rows = await db
      .select({ id: users.id, fullName: users.fullName, username: users.username })
      .from(users)
      .orderBy(asc(users.fullName));

    res.json({ users: rows });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/bookings/suggestions
 * Shared booking autocomplete entries collected across all staff bookings.
 */
router.get('/suggestions', async (_req, res, next) => {
  try {
    const [factoryRows, materialRows, recentBookings] = await Promise.all([
      db.select({ name: factories.name }).from(factories).orderBy(asc(factories.name)),
      db.select({ name: materials.name }).from(materials).orderBy(asc(materials.name)),
      db
        .select({
          vehicleNumber: bookings.vehicleNumber,
          vehicleTypeId: bookings.vehicleTypeId,
          ownerName: bookings.ownerName,
          ownerMobile: bookings.ownerMobile,
          customerName: bookings.customerName,
          customerMobile: bookings.customerMobile,
          factoryName: bookings.factoryName,
          materials: bookings.materials,
          fromLocation: bookings.fromLocation,
          toLocation: bookings.toLocation,
        })
        .from(bookings)
        .where(eq(bookings.isDeleted, false))
        .orderBy(desc(bookings.id))
        .limit(500),
    ]);

    const factoryMap = new Map<string, string>();
    for (const row of factoryRows) {
      const cleaned = normalizeCatalogValue(row.name);
      if (cleaned && !factoryMap.has(cleaned.toLowerCase())) {
        factoryMap.set(cleaned.toLowerCase(), cleaned);
      }
    }

    const materialMap = new Map<string, string>();
    for (const row of materialRows) {
      const cleaned = normalizeCatalogValue(row.name);
      if (cleaned && !materialMap.has(cleaned.toLowerCase())) {
        materialMap.set(cleaned.toLowerCase(), cleaned);
      }
    }

    const locationMap = new Map<string, string>();
    const customerMap = new Map<string, { name: string; mobile: string | null }>();
    const vehicleMap = new Map<
      string,
      { vehicleNumber: string; vehicleTypeId: number; ownerName: string; ownerMobile: string }
    >();

    for (const b of recentBookings) {
      const fac = normalizeCatalogValue(b.factoryName);
      if (fac && !factoryMap.has(fac.toLowerCase())) {
        factoryMap.set(fac.toLowerCase(), fac);
      }
      const mat = normalizeCatalogValue(b.materials);
      if (mat && !materialMap.has(mat.toLowerCase())) {
        materialMap.set(mat.toLowerCase(), mat);
      }
      for (const loc of [b.fromLocation, b.toLocation]) {
        const cleanedLoc = normalizeCatalogValue(loc);
        if (cleanedLoc && !locationMap.has(cleanedLoc.toLowerCase())) {
          locationMap.set(cleanedLoc.toLowerCase(), cleanedLoc);
        }
      }
      const cust = normalizeCatalogValue(b.customerName);
      if (cust && !customerMap.has(cust.toLowerCase())) {
        customerMap.set(cust.toLowerCase(), { name: cust, mobile: b.customerMobile ?? null });
      }
      if (b.vehicleNumber && !vehicleMap.has(b.vehicleNumber)) {
        vehicleMap.set(b.vehicleNumber, {
          vehicleNumber: b.vehicleNumber,
          vehicleTypeId: b.vehicleTypeId,
          ownerName: b.ownerName,
          ownerMobile: b.ownerMobile,
        });
      }
    }

    res.json({
      factories: Array.from(factoryMap.values()).sort((a, b) => a.localeCompare(b)),
      materials: Array.from(materialMap.values()).sort((a, b) => a.localeCompare(b)),
      locations: Array.from(locationMap.values()).sort((a, b) => a.localeCompare(b)),
      customers: Array.from(customerMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
      vehicles: Array.from(vehicleMap.values()).sort((a, b) =>
        a.vehicleNumber.localeCompare(b.vehicleNumber),
      ),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/bookings
 * Paginated, searchable, filterable, sortable bookings sheet.
 */
router.get('/', async (req: AuthRequest, res, next) => {
  try {
    const search = typeof req.query['search'] === 'string' ? req.query['search'].trim() : '';
    const status = typeof req.query['status'] === 'string' ? req.query['status'].trim() : '';
    const vehicleTypeId = Number.parseInt(String(req.query['vehicleTypeId'] ?? ''), 10);
    const createdBy = Number.parseInt(String(req.query['createdBy'] ?? ''), 10);
    const fromLocation =
      typeof req.query['fromLocation'] === 'string' ? req.query['fromLocation'].trim() : '';
    const toLocation =
      typeof req.query['toLocation'] === 'string' ? req.query['toLocation'].trim() : '';
    const dateFrom = typeof req.query['dateFrom'] === 'string' ? req.query['dateFrom'].trim() : '';
    const dateTo = typeof req.query['dateTo'] === 'string' ? req.query['dateTo'].trim() : '';

    const sortBy = typeof req.query['sortBy'] === 'string' ? req.query['sortBy'] : 'bookingDate';
    const sortDir = req.query['sortDir'] === 'asc' ? 'asc' : 'desc';

    const page = Math.max(1, Number.parseInt(String(req.query['page'] ?? '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query['limit'] ?? '15'), 10) || 15));
    const offset = (page - 1) * limit;

    const conditions = [eq(bookings.isDeleted, false)];

    if (search) {
      const pattern = `%${search}%`;
      const searchCond = or(
        ilike(bookings.bookingNo, pattern),
        ilike(bookings.vehicleNumber, pattern),
        ilike(bookings.ownerName, pattern),
        ilike(bookings.ownerMobile, pattern),
        ilike(bookings.customerName, pattern),
        ilike(bookings.factoryName, pattern),
        ilike(bookings.materials, pattern),
      );
      if (searchCond) conditions.push(searchCond);
    }

    if (status && ['Unpaid', 'Partially Paid', 'Fully Paid'].includes(status)) {
      conditions.push(eq(bookings.paymentStatus, status));
    }

    if (Number.isFinite(vehicleTypeId)) {
      conditions.push(eq(bookings.vehicleTypeId, vehicleTypeId));
    }

    if (Number.isFinite(createdBy)) {
      conditions.push(eq(bookings.createdBy, createdBy));
    }

    if (fromLocation) {
      conditions.push(ilike(bookings.fromLocation, `%${fromLocation}%`));
    }

    if (toLocation) {
      conditions.push(ilike(bookings.toLocation, `%${toLocation}%`));
    }

    if (dateFrom) {
      const parsedFrom = new Date(dateFrom);
      if (!Number.isNaN(parsedFrom.getTime())) {
        conditions.push(gte(bookings.tripDate, parsedFrom));
      }
    }

    if (dateTo) {
      const parsedTo = new Date(dateTo);
      if (!Number.isNaN(parsedTo.getTime())) {
        parsedTo.setHours(23, 59, 59, 999);
        conditions.push(lte(bookings.tripDate, parsedTo));
      }
    }

    const whereClause = and(...conditions);

    const sortColumnMap = {
      bookingNo: bookings.bookingNo,
      bookingDate: bookings.bookingDate,
      tripDate: bookings.tripDate,
      totalFare: bookings.totalFare,
      balanceAmount: bookings.balanceAmount,
      vehicleNumber: bookings.vehicleNumber,
      paymentStatus: bookings.paymentStatus,
    };
    const sortColumn =
      sortColumnMap[sortBy as keyof typeof sortColumnMap] ?? bookings.bookingDate;
    const orderExpr = sortDir === 'asc' ? asc(sortColumn) : desc(sortColumn);

    const [{ value: total }] = await db
      .select({ value: count() })
      .from(bookings)
      .where(whereClause);

    const rows = await db
      .select({
        id: bookings.id,
        bookingNo: bookings.bookingNo,
        bookingDate: bookings.bookingDate,
        vehicleNumber: bookings.vehicleNumber,
        vehicleTypeId: bookings.vehicleTypeId,
        vehicleTypeName: vehicleTypes.name,
        ownerName: bookings.ownerName,
        ownerMobile: bookings.ownerMobile,
        customerName: bookings.customerName,
        customerMobile: bookings.customerMobile,
        factoryName: bookings.factoryName,
        materials: bookings.materials,
        fromLocation: bookings.fromLocation,
        toLocation: bookings.toLocation,
        tripDate: bookings.tripDate,
        totalFare: bookings.totalFare,
        advanceAmount: bookings.advanceAmount,
        totalPaid: bookings.totalPaid,
        balanceAmount: bookings.balanceAmount,
        paymentStatus: bookings.paymentStatus,
        remarks: bookings.remarks,
        createdBy: bookings.createdBy,
        creatorName: users.fullName,
        creatorUsername: users.username,
        createdAt: bookings.createdAt,
        updatedAt: bookings.updatedAt,
      })
      .from(bookings)
      .innerJoin(vehicleTypes, eq(bookings.vehicleTypeId, vehicleTypes.id))
      .innerJoin(users, eq(bookings.createdBy, users.id))
      .where(whereClause)
      .orderBy(orderExpr, desc(bookings.id))
      .limit(limit)
      .offset(offset);

    const items = rows.map((row) => ({
      ...row,
      canEdit: canModifyBooking(req.user!, row.createdBy),
      canDelete: canModifyBooking(req.user!, row.createdBy),
    }));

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
});

/**
 * POST /api/bookings
 */
router.post('/', async (req: AuthRequest, res, next) => {
  try {
    const parsed = bookingCreateSchema.parse(req.body);

    const normalizedVehicle = normalizeVehicleNumber(parsed.vehicleNumber);
    if (!validateVehicleNumber(normalizedVehicle)) {
      throw new AppError(
        'Invalid vehicle number format. Example valid format: OD02AB1234 or MH12DE1433.',
        400,
      );
    }

    if (!validateMobileNumber(parsed.ownerMobile)) {
      throw new AppError('Enter a valid 10-digit vehicle owner mobile number.', 400);
    }
    const ownerMobile = normalizeMobileNumber(parsed.ownerMobile);

    let customerMobile: string | null = null;
    if (parsed.customerMobile && parsed.customerMobile.length > 0) {
      if (!validateMobileNumber(parsed.customerMobile)) {
        throw new AppError('Enter a valid 10-digit customer mobile number.', 400);
      }
      customerMobile = normalizeMobileNumber(parsed.customerMobile);
    }

    const tripDate = new Date(parsed.tripDate);
    if (Number.isNaN(tripDate.getTime())) {
      throw new AppError('Invalid trip date and time.', 400);
    }

    let bookingDate = new Date();
    if (parsed.bookingDate && req.user!.role === 'admin') {
      const customDate = new Date(parsed.bookingDate);
      if (Number.isNaN(customDate.getTime())) {
        throw new AppError('Invalid booking date.', 400);
      }
      bookingDate = customDate;
    }

    const [vType] = await db
      .select()
      .from(vehicleTypes)
      .where(eq(vehicleTypes.id, parsed.vehicleTypeId))
      .limit(1);
    if (!vType) {
      throw new AppError('Selected vehicle type does not exist.', 400);
    }

    let summary;
    try {
      summary = calculatePaymentSummary(parsed.totalFare, parsed.advanceAmount, []);
    } catch (e) {
      throw new AppError(e instanceof Error ? e.message : 'Invalid fare or advance amount.', 400);
    }

    const created = await db.transaction(async (tx) => {
      const year = bookingDate.getFullYear();
      const prefix = `VSM-${year}-`;
      const [latest] = await tx
        .select({ bookingNo: bookings.bookingNo })
        .from(bookings)
        .where(ilike(bookings.bookingNo, `${prefix}%`))
        .orderBy(desc(bookings.bookingNo))
        .limit(1);

      let nextSeq = 1;
      if (latest?.bookingNo) {
        const suffix = latest.bookingNo.slice(prefix.length);
        const parsedSeq = Number.parseInt(suffix, 10);
        if (Number.isFinite(parsedSeq)) nextSeq = parsedSeq + 1;
      }
      const bookingNo = generateBookingNumber(year, nextSeq);

      const factoryName = normalizeCatalogValue(parsed.factoryName);
      const materialsValue = normalizeCatalogValue(parsed.materials);

      const [row] = await tx
        .insert(bookings)
        .values({
          bookingNo,
          bookingDate,
          vehicleNumber: normalizedVehicle,
          vehicleTypeId: parsed.vehicleTypeId,
          ownerName: parsed.ownerName,
          ownerMobile,
          customerName: parsed.customerName || null,
          customerMobile,
          factoryName,
          materials: materialsValue,
          fromLocation: parsed.fromLocation,
          toLocation: parsed.toLocation,
          tripDate,
          totalFare: summary.totalFare.toFixed(2),
          advanceAmount: summary.advanceAmount.toFixed(2),
          totalPaid: summary.totalPaid.toFixed(2),
          balanceAmount: summary.balanceAmount.toFixed(2),
          paymentStatus: summary.paymentStatus,
          remarks: parsed.remarks || null,
          createdBy: req.user!.id,
        })
        .returning();

      await syncSharedBookingMasterData(tx, req.user!.id, factoryName, materialsValue);

      return row;
    });

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'CREATE',
      entity: 'booking',
      entityId: created.bookingNo,
      newValue: created,
      req,
    });

    res.status(201).json({ booking: created });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/bookings/:id
 */
router.get('/:id', async (req: AuthRequest, res, next) => {
  try {
    const id = Number.parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(id)) throw new AppError('Invalid booking ID.', 400);

    const [row] = await db
      .select({
        id: bookings.id,
        bookingNo: bookings.bookingNo,
        bookingDate: bookings.bookingDate,
        vehicleNumber: bookings.vehicleNumber,
        vehicleTypeId: bookings.vehicleTypeId,
        vehicleTypeName: vehicleTypes.name,
        ownerName: bookings.ownerName,
        ownerMobile: bookings.ownerMobile,
        customerName: bookings.customerName,
        customerMobile: bookings.customerMobile,
        factoryName: bookings.factoryName,
        materials: bookings.materials,
        fromLocation: bookings.fromLocation,
        toLocation: bookings.toLocation,
        tripDate: bookings.tripDate,
        totalFare: bookings.totalFare,
        advanceAmount: bookings.advanceAmount,
        totalPaid: bookings.totalPaid,
        balanceAmount: bookings.balanceAmount,
        paymentStatus: bookings.paymentStatus,
        remarks: bookings.remarks,
        createdBy: bookings.createdBy,
        creatorName: users.fullName,
        creatorUsername: users.username,
        createdAt: bookings.createdAt,
        updatedAt: bookings.updatedAt,
      })
      .from(bookings)
      .innerJoin(vehicleTypes, eq(bookings.vehicleTypeId, vehicleTypes.id))
      .innerJoin(users, eq(bookings.createdBy, users.id))
      .where(and(eq(bookings.id, id), eq(bookings.isDeleted, false)))
      .limit(1);

    if (!row) throw new AppError('Booking not found.', 404);

    const paymentRows = await db
      .select({
        id: payments.id,
        bookingId: payments.bookingId,
        amount: payments.amount,
        mode: payments.mode,
        referenceNo: payments.referenceNo,
        paidAt: payments.paidAt,
        receivedBy: payments.receivedBy,
        receivedByName: users.fullName,
        note: payments.note,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .innerJoin(users, eq(payments.receivedBy, users.id))
      .where(and(eq(payments.bookingId, id), eq(payments.isDeleted, false)))
      .orderBy(asc(payments.paidAt), asc(payments.id));

    res.json({
      booking: {
        ...row,
        canEdit: canModifyBooking(req.user!, row.createdBy),
        canDelete: canModifyBooking(req.user!, row.createdBy),
      },
      payments: paymentRows,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/bookings/:id
 */
router.put('/:id', async (req: AuthRequest, res, next) => {
  try {
    const id = Number.parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(id)) throw new AppError('Invalid booking ID.', 400);

    const [existing] = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, id), eq(bookings.isDeleted, false)))
      .limit(1);

    if (!existing) throw new AppError('Booking not found.', 404);
    if (!canModifyBooking(req.user!, existing.createdBy)) {
      throw new AppError('Forbidden: You can only edit bookings you created.', 403);
    }

    const parsed = bookingUpdateSchema.parse(req.body);

    let vehicleNumber = existing.vehicleNumber;
    if (parsed.vehicleNumber !== undefined) {
      vehicleNumber = normalizeVehicleNumber(parsed.vehicleNumber);
      if (!validateVehicleNumber(vehicleNumber)) {
        throw new AppError('Invalid vehicle number format (e.g., OD02AB1234).', 400);
      }
    }

    let ownerMobile = existing.ownerMobile;
    if (parsed.ownerMobile !== undefined) {
      if (!validateMobileNumber(parsed.ownerMobile)) {
        throw new AppError('Enter a valid 10-digit owner mobile number.', 400);
      }
      ownerMobile = normalizeMobileNumber(parsed.ownerMobile);
    }

    let customerMobile = existing.customerMobile;
    if (parsed.customerMobile !== undefined) {
      if (parsed.customerMobile === '') {
        customerMobile = null;
      } else {
        if (!validateMobileNumber(parsed.customerMobile)) {
          throw new AppError('Enter a valid 10-digit customer mobile number.', 400);
        }
        customerMobile = normalizeMobileNumber(parsed.customerMobile);
      }
    }

    let tripDate = existing.tripDate;
    if (parsed.tripDate !== undefined) {
      const dt = new Date(parsed.tripDate);
      if (Number.isNaN(dt.getTime())) throw new AppError('Invalid trip date.', 400);
      tripDate = dt;
    }

    let bookingDate = existing.bookingDate;
    if (parsed.bookingDate !== undefined && req.user!.role === 'admin') {
      const dt = new Date(parsed.bookingDate);
      if (Number.isNaN(dt.getTime())) throw new AppError('Invalid booking date.', 400);
      bookingDate = dt;
    }

    const activePayments = await db
      .select({ amount: payments.amount })
      .from(payments)
      .where(and(eq(payments.bookingId, id), eq(payments.isDeleted, false)));

    const nextFare = parsed.totalFare ?? Number.parseFloat(existing.totalFare);
    const nextAdvance = parsed.advanceAmount ?? Number.parseFloat(existing.advanceAmount);

    let summary;
    try {
      summary = calculatePaymentSummary(
        nextFare,
        nextAdvance,
        activePayments.map((p) => p.amount),
      );
    } catch (e) {
      throw new AppError(e instanceof Error ? e.message : 'Invalid fare calculation.', 400);
    }

    const nextFactoryName =
      parsed.factoryName !== undefined
        ? normalizeCatalogValue(parsed.factoryName)
        : existing.factoryName;
    const nextMaterials =
      parsed.materials !== undefined
        ? normalizeCatalogValue(parsed.materials)
        : existing.materials;

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(bookings)
        .set({
          bookingDate,
          vehicleNumber,
          vehicleTypeId: parsed.vehicleTypeId ?? existing.vehicleTypeId,
          ownerName: parsed.ownerName ?? existing.ownerName,
          ownerMobile,
          customerName:
            parsed.customerName !== undefined ? parsed.customerName || null : existing.customerName,
          customerMobile,
          factoryName: nextFactoryName,
          materials: nextMaterials,
          fromLocation: parsed.fromLocation ?? existing.fromLocation,
          toLocation: parsed.toLocation ?? existing.toLocation,
          tripDate,
          totalFare: summary.totalFare.toFixed(2),
          advanceAmount: summary.advanceAmount.toFixed(2),
          totalPaid: summary.totalPaid.toFixed(2),
          balanceAmount: summary.balanceAmount.toFixed(2),
          paymentStatus: summary.paymentStatus,
          remarks: parsed.remarks !== undefined ? parsed.remarks || null : existing.remarks,
          updatedBy: req.user!.id,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, id))
        .returning();

      await syncSharedBookingMasterData(tx, req.user!.id, nextFactoryName, nextMaterials);
      return row;
    });

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'UPDATE',
      entity: 'booking',
      entityId: existing.bookingNo,
      oldValue: existing,
      newValue: updated,
      req,
    });

    res.json({ booking: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/bookings/:id (Soft delete)
 */
router.delete('/:id', async (req: AuthRequest, res, next) => {
  try {
    const id = Number.parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(id)) throw new AppError('Invalid booking ID.', 400);

    const [existing] = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, id), eq(bookings.isDeleted, false)))
      .limit(1);

    if (!existing) throw new AppError('Booking not found.', 404);
    if (!canModifyBooking(req.user!, existing.createdBy)) {
      throw new AppError('Forbidden: You can only delete bookings you created.', 403);
    }

    const now = new Date();
    await db
      .update(bookings)
      .set({
        isDeleted: true,
        deletedAt: now,
        deletedBy: req.user!.id,
        updatedAt: now,
      })
      .where(eq(bookings.id, id));

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'DELETE',
      entity: 'booking',
      entityId: existing.bookingNo,
      oldValue: existing,
      req,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/bookings/:id/payments
 */
router.get('/:id/payments', async (req: AuthRequest, res, next) => {
  try {
    const id = Number.parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(id)) throw new AppError('Invalid booking ID.', 400);

    const [booking] = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(eq(bookings.id, id), eq(bookings.isDeleted, false)))
      .limit(1);

    if (!booking) throw new AppError('Booking not found.', 404);

    const rows = await db
      .select({
        id: payments.id,
        bookingId: payments.bookingId,
        amount: payments.amount,
        mode: payments.mode,
        referenceNo: payments.referenceNo,
        paidAt: payments.paidAt,
        receivedBy: payments.receivedBy,
        receivedByName: users.fullName,
        note: payments.note,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .innerJoin(users, eq(payments.receivedBy, users.id))
      .where(and(eq(payments.bookingId, id), eq(payments.isDeleted, false)))
      .orderBy(asc(payments.paidAt), asc(payments.id));

    res.json({ payments: rows });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/bookings/:id/payments
 * Records a payment entry, enforces overpayment guard, and recalculates balance & status atomically.
 */
router.post('/:id/payments', async (req: AuthRequest, res, next) => {
  try {
    const bookingId = Number.parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(bookingId)) throw new AppError('Invalid booking ID.', 400);

    const parsed = paymentCreateSchema.parse(req.body);
    const paidAt = parsed.paidAt ? new Date(parsed.paidAt) : new Date();
    if (Number.isNaN(paidAt.getTime())) {
      throw new AppError('Invalid payment date.', 400);
    }

    const result = await db.transaction(async (tx) => {
      // Lock the booking row for update to prevent concurrent overpayment races
      await tx.execute(sql`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`);

      const [booking] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.isDeleted, false)))
        .limit(1);

      if (!booking) throw new AppError('Booking not found.', 404);
      if (!canModifyBooking(req.user!, booking.createdBy)) {
        throw new AppError(
          'Forbidden: You can only record payments for bookings you created.',
          403,
        );
      }

      const existingPayments = await tx
        .select({ amount: payments.amount })
        .from(payments)
        .where(and(eq(payments.bookingId, bookingId), eq(payments.isDeleted, false)));

      const currentSummary = calculatePaymentSummary(
        booking.totalFare,
        booking.advanceAmount,
        existingPayments.map((p) => p.amount),
      );

      const check = validateNewPayment(parsed.amount, currentSummary.balanceAmount);
      if (!check.valid) {
        throw new AppError(check.error, 400, 'OVERPAYMENT_BLOCKED');
      }

      const roundedAmount = roundCurrency(parsed.amount);
      const [paymentRow] = await tx
        .insert(payments)
        .values({
          bookingId,
          amount: roundedAmount.toFixed(2),
          mode: parsed.mode,
          referenceNo: parsed.referenceNo || null,
          paidAt,
          receivedBy: req.user!.id,
          note: parsed.note || null,
        })
        .returning();

      const nextSummary = calculatePaymentSummary(
        booking.totalFare,
        booking.advanceAmount,
        [...existingPayments.map((p) => p.amount), roundedAmount],
      );

      const [updatedBooking] = await tx
        .update(bookings)
        .set({
          totalPaid: nextSummary.totalPaid.toFixed(2),
          balanceAmount: nextSummary.balanceAmount.toFixed(2),
          paymentStatus: nextSummary.paymentStatus,
          updatedBy: req.user!.id,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      return { payment: paymentRow, booking: updatedBooking };
    });

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'CREATE',
      entity: 'payment',
      entityId: `${result.booking.bookingNo}#${result.payment.id}`,
      newValue: result.payment,
      req,
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/bookings/:bookingId/payments/:paymentId (Admin only)
 */
router.delete('/:bookingId/payments/:paymentId', requireAdmin, async (req: AuthRequest, res, next) => {
  try {
    const bookingId = Number.parseInt(String(req.params['bookingId']), 10);
    const paymentId = Number.parseInt(String(req.params['paymentId']), 10);
    if (!Number.isFinite(bookingId) || !Number.isFinite(paymentId)) {
      throw new AppError('Invalid booking or payment ID.', 400);
    }

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`);

      const [booking] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.isDeleted, false)))
        .limit(1);
      if (!booking) throw new AppError('Booking not found.', 404);

      const [payment] = await tx
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.id, paymentId),
            eq(payments.bookingId, bookingId),
            eq(payments.isDeleted, false),
          ),
        )
        .limit(1);
      if (!payment) throw new AppError('Payment record not found.', 404);

      await tx
        .update(payments)
        .set({
          isDeleted: true,
          deletedAt: new Date(),
          deletedBy: req.user!.id,
        })
        .where(eq(payments.id, paymentId));

      const remainingPayments = await tx
        .select({ amount: payments.amount })
        .from(payments)
        .where(and(eq(payments.bookingId, bookingId), eq(payments.isDeleted, false)));

      const summary = calculatePaymentSummary(
        booking.totalFare,
        booking.advanceAmount,
        remainingPayments.map((p) => p.amount),
      );

      const [updatedBooking] = await tx
        .update(bookings)
        .set({
          totalPaid: summary.totalPaid.toFixed(2),
          balanceAmount: summary.balanceAmount.toFixed(2),
          paymentStatus: summary.paymentStatus,
          updatedBy: req.user!.id,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      return { deletedPayment: payment, booking: updatedBooking };
    });

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'DELETE',
      entity: 'payment',
      entityId: `${result.booking.bookingNo}#${paymentId}`,
      oldValue: result.deletedPayment,
      req,
    });

    res.json({ ok: true, booking: result.booking });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/bookings/:id/receipt/pdf
 * Printable PDF invoice for booking or individual payment (?paymentId=...).
 */
router.get('/:id/receipt/pdf', async (req: AuthRequest, res, next) => {
  try {
    const id = Number.parseInt(String(req.params['id']), 10);
    if (!Number.isFinite(id)) throw new AppError('Invalid booking ID.', 400);

    const [booking] = await db
      .select({
        bookingNo: bookings.bookingNo,
        bookingDate: bookings.bookingDate,
        vehicleNumber: bookings.vehicleNumber,
        vehicleTypeName: vehicleTypes.name,
        ownerName: bookings.ownerName,
        ownerMobile: bookings.ownerMobile,
        customerName: bookings.customerName,
        customerMobile: bookings.customerMobile,
        factoryName: bookings.factoryName,
        materials: bookings.materials,
        fromLocation: bookings.fromLocation,
        toLocation: bookings.toLocation,
        tripDate: bookings.tripDate,
        totalFare: bookings.totalFare,
        advanceAmount: bookings.advanceAmount,
        totalPaid: bookings.totalPaid,
        balanceAmount: bookings.balanceAmount,
        paymentStatus: bookings.paymentStatus,
        remarks: bookings.remarks,
        creatorName: users.fullName,
      })
      .from(bookings)
      .innerJoin(vehicleTypes, eq(bookings.vehicleTypeId, vehicleTypes.id))
      .innerJoin(users, eq(bookings.createdBy, users.id))
      .where(and(eq(bookings.id, id), eq(bookings.isDeleted, false)))
      .limit(1);

    if (!booking) throw new AppError('Booking not found.', 404);

    const paymentRows = await db
      .select({
        id: payments.id,
        amount: payments.amount,
        mode: payments.mode,
        referenceNo: payments.referenceNo,
        paidAt: payments.paidAt,
        receivedByName: users.fullName,
        note: payments.note,
      })
      .from(payments)
      .innerJoin(users, eq(payments.receivedBy, users.id))
      .where(and(eq(payments.bookingId, id), eq(payments.isDeleted, false)))
      .orderBy(asc(payments.paidAt), asc(payments.id));

    const paymentIdParam = Number.parseInt(String(req.query['paymentId'] ?? ''), 10);
    const focusPayment = Number.isFinite(paymentIdParam)
      ? paymentRows.find((p) => p.id === paymentIdParam)
      : undefined;

    if (req.query['paymentId'] && !focusPayment) {
      throw new AppError('Payment record not found on this booking.', 404);
    }

    const settings = await getSettingsRow();
    const pdfBuffer = await generateBookingReceiptPdf(booking, paymentRows, settings, focusPayment);

    const filename = focusPayment
      ? `${booking.bookingNo}-payment-${focusPayment.id}.pdf`
      : `${booking.bookingNo}-invoice.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
});

export default router;
