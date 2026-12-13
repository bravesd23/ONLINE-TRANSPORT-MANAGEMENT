import { and, desc, eq } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../db/index.ts';
import { bookings, payments, users, vehicleTypes } from '../db/schema.ts';
import { requireAuth, requirePasswordUpdated } from '../middleware/auth.ts';

const router = Router();
router.use(requireAuth, requirePasswordUpdated);

/**
 * GET /api/dashboard/summary
 */
router.get('/summary', async (_req, res, next) => {
  try {
    const activeBookings = await db
      .select({
        id: bookings.id,
        bookingNo: bookings.bookingNo,
        bookingDate: bookings.bookingDate,
        vehicleNumber: bookings.vehicleNumber,
        vehicleTypeName: vehicleTypes.name,
        ownerName: bookings.ownerName,
        ownerMobile: bookings.ownerMobile,
        fromLocation: bookings.fromLocation,
        toLocation: bookings.toLocation,
        tripDate: bookings.tripDate,
        totalFare: bookings.totalFare,
        advanceAmount: bookings.advanceAmount,
        totalPaid: bookings.totalPaid,
        balanceAmount: bookings.balanceAmount,
        paymentStatus: bookings.paymentStatus,
        creatorName: users.fullName,
      })
      .from(bookings)
      .innerJoin(vehicleTypes, eq(bookings.vehicleTypeId, vehicleTypes.id))
      .innerJoin(users, eq(bookings.createdBy, users.id))
      .where(eq(bookings.isDeleted, false))
      .orderBy(desc(bookings.bookingDate), desc(bookings.id));

    const activePayments = await db
      .select({
        amount: payments.amount,
        paidAt: payments.paidAt,
      })
      .from(payments)
      .innerJoin(bookings, eq(payments.bookingId, bookings.id))
      .where(and(eq(payments.isDeleted, false), eq(bookings.isDeleted, false)));

    let totalFare = 0;
    let totalReceived = 0;
    let totalPendingBalance = 0;
    let unpaidCount = 0;
    let partiallyPaidCount = 0;
    let fullyPaidCount = 0;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayOfWeek = now.getDay();
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    let todayCollection = 0;
    let weekCollection = 0;
    let monthCollection = 0;

    // Build last 6 months buckets
    const monthBuckets = new Map<
      string,
      { key: string; label: string; totalFare: number; totalCollected: number; bookings: number }
    >();
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const label = new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit' }).format(dt);
      monthBuckets.set(key, { key, label, totalFare: 0, totalCollected: 0, bookings: 0 });
    }

    for (const b of activeBookings) {
      const fare = Number.parseFloat(b.totalFare) || 0;
      const adv = Number.parseFloat(b.advanceAmount) || 0;
      const paid = Number.parseFloat(b.totalPaid) || 0;
      const bal = Number.parseFloat(b.balanceAmount) || 0;

      totalFare += fare;
      totalReceived += paid;
      totalPendingBalance += bal;

      if (b.paymentStatus === 'Unpaid') unpaidCount++;
      else if (b.paymentStatus === 'Partially Paid') partiallyPaidCount++;
      else fullyPaidCount++;

      const bDate = new Date(b.bookingDate);
      if (bDate >= startOfToday) todayCollection += adv;
      if (bDate >= startOfWeek) weekCollection += adv;
      if (bDate >= startOfMonth) monthCollection += adv;

      const tripD = new Date(b.tripDate);
      const mKey = `${tripD.getFullYear()}-${String(tripD.getMonth() + 1).padStart(2, '0')}`;
      const bucket = monthBuckets.get(mKey);
      if (bucket) {
        bucket.totalFare += fare;
        bucket.totalCollected += paid;
        bucket.bookings += 1;
      }
    }

    for (const p of activePayments) {
      const amt = Number.parseFloat(p.amount) || 0;
      const pDate = new Date(p.paidAt);
      if (pDate >= startOfToday) todayCollection += amt;
      if (pDate >= startOfWeek) weekCollection += amt;
      if (pDate >= startOfMonth) monthCollection += amt;
    }

    res.json({
      totals: {
        totalBookings: activeBookings.length,
        totalFare: Math.round(totalFare * 100) / 100,
        totalReceived: Math.round(totalReceived * 100) / 100,
        totalPendingBalance: Math.round(totalPendingBalance * 100) / 100,
        todayCollection: Math.round(todayCollection * 100) / 100,
        weekCollection: Math.round(weekCollection * 100) / 100,
        monthCollection: Math.round(monthCollection * 100) / 100,
      },
      statusCounts: {
        unpaid: unpaidCount,
        partiallyPaid: partiallyPaidCount,
        fullyPaid: fullyPaidCount,
      },
      monthlyRevenue: Array.from(monthBuckets.values()),
      recentBookings: activeBookings.slice(0, 8),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
