import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { appSettings, bookings, payments, vehicleTypes } from './schema.ts';
import { calculatePaymentSummary, generateBookingNumber } from '../utils/calculations.ts';

const DEFAULT_VEHICLE_TYPES = [
  { name: 'Truck', description: 'Heavy and medium commercial goods carrier' },
  { name: 'Car', description: 'Sedan or SUV passenger vehicle' },
  { name: 'Bus', description: 'AC/Non-AC passenger coach or tourist bus' },
  { name: 'Tempo', description: 'Light commercial traveller or mini-truck' },
  { name: 'Pickup', description: 'Utility pickup van for local cargo' },
  { name: 'Other', description: 'Specialized or custom transport vehicle' },
];

/**
 * Ensures baseline vehicle types and default INR settings exist.
 * Idempotent and safe to invoke multiple times.
 */
export async function ensureBaseCatalogSeeded() {
  for (const vt of DEFAULT_VEHICLE_TYPES) {
    await db
      .insert(vehicleTypes)
      .values({ name: vt.name, description: vt.description, isActive: true })
      .onConflictDoNothing({ target: vehicleTypes.name });
  }

  const [{ value: settingsCount }] = await db.select({ value: count() }).from(appSettings);
  if (Number(settingsCount) === 0) {
    await db.insert(appSettings).values({
      businessName: 'Vehicle Service Manager',
      businessAddress: 'Plot 42, Transport Nagar, Bhubaneswar, Odisha 751010',
      businessPhone: '9861000001',
      currencyCode: 'INR',
      currencySymbol: '₹',
      currencyLocale: 'en-IN',
      receiptFooter: 'Thank you for choosing our fleet arrangement service.',
    });
  }
}

/**
 * Seeds sample bookings and payment entries for initial demonstration if none exist.
 * Requires a valid creator user ID.
 */
export async function seedSampleBookingsIfEmpty(creatorUserId: number): Promise<number> {
  await ensureBaseCatalogSeeded();

  const [{ value: bookingCount }] = await db.select({ value: count() }).from(bookings);
  if (Number(bookingCount) > 0) {
    return 0;
  }

  const allTypes = await db.select().from(vehicleTypes);
  const typeMap = new Map(allTypes.map((t) => [t.name, t.id]));
  const fallbackTypeId = allTypes[0]?.id;
  if (!fallbackTypeId) return 0;

  const year = new Date().getFullYear();
  const now = new Date();
  const dayMs = 24 * 60 * 60 * 1000;

  const samples = [
    {
      vehicleNumber: 'OD02AB1234',
      typeName: 'Truck',
      ownerName: 'Rajesh Mohanty',
      ownerMobile: '9861234567',
      customerName: 'Kalinga Steel Traders',
      customerMobile: '9437011223',
      fromLocation: 'Bhubaneswar',
      toLocation: 'Rourkela',
      tripOffsetDays: -2,
      totalFare: 28500,
      advance: 10000,
      extraPayments: [{ amount: 8500, mode: 'UPI', referenceNo: 'UPI-60291834', note: 'Mid-trip diesel & toll settlement' }],
      remarks: '14-ton steel coil consignment',
    },
    {
      vehicleNumber: 'OD05CK8899',
      typeName: 'Tempo',
      ownerName: 'Suresh Panda',
      ownerMobile: '9937112233',
      customerName: 'Apex Electronics',
      customerMobile: '9861445566',
      fromLocation: 'Cuttack',
      toLocation: 'Sambalpur',
      tripOffsetDays: -1,
      totalFare: 14000,
      advance: 5000,
      extraPayments: [{ amount: 9000, mode: 'Bank Transfer', referenceNo: 'NEFT-991024', note: 'Final delivery settlement' }],
      remarks: 'Fragile appliance boxes, tarpaulin covered',
    },
    {
      vehicleNumber: 'OD01PQ4567',
      typeName: 'Bus',
      ownerName: 'Prakash Nayak',
      ownerMobile: '9437223344',
      customerName: 'Utkal University Tour',
      customerMobile: '9178001122',
      fromLocation: 'Bhubaneswar',
      toLocation: 'Puri',
      tripOffsetDays: 0,
      totalFare: 16500,
      advance: 6500,
      extraPayments: [],
      remarks: '40-seater AC coach, 2-day educational trip',
    },
    {
      vehicleNumber: 'OD02XY7741',
      typeName: 'Car',
      ownerName: 'Manoj Behera',
      ownerMobile: '9776334455',
      customerName: 'R. K. Enterprises',
      customerMobile: '',
      fromLocation: 'Bhubaneswar Airport',
      toLocation: 'Paradip Port',
      tripOffsetDays: 1,
      totalFare: 4800,
      advance: 0,
      extraPayments: [],
      remarks: 'Corporate guest pickup',
    },
    {
      vehicleNumber: 'OD14MN3302',
      typeName: 'Pickup',
      ownerName: 'Biswajit Swain',
      ownerMobile: '9040556677',
      customerName: 'GreenHarvest Produce',
      customerMobile: '9938776655',
      fromLocation: 'Berhampur',
      toLocation: 'Bhubaneswar',
      tripOffsetDays: 0,
      totalFare: 9200,
      advance: 3000,
      extraPayments: [{ amount: 2200, mode: 'Cash', referenceNo: '', note: 'Unloading cash receipt' }],
      remarks: 'Early morning vegetable crate load',
    },
  ];

  let created = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const summary = calculatePaymentSummary(
      s.totalFare,
      s.advance,
      s.extraPayments.map((p) => p.amount),
    );
    const tripDate = new Date(now.getTime() + s.tripOffsetDays * dayMs);
    const bookingDate = new Date(tripDate.getTime() - dayMs);
    const bookingNo = generateBookingNumber(year, i + 1);

    const [inserted] = await db
      .insert(bookings)
      .values({
        bookingNo,
        bookingDate,
        vehicleNumber: s.vehicleNumber,
        vehicleTypeId: typeMap.get(s.typeName) ?? fallbackTypeId,
        ownerName: s.ownerName,
        ownerMobile: s.ownerMobile,
        customerName: s.customerName || null,
        customerMobile: s.customerMobile || null,
        fromLocation: s.fromLocation,
        toLocation: s.toLocation,
        tripDate,
        totalFare: summary.totalFare.toFixed(2),
        advanceAmount: summary.advanceAmount.toFixed(2),
        totalPaid: summary.totalPaid.toFixed(2),
        balanceAmount: summary.balanceAmount.toFixed(2),
        paymentStatus: summary.paymentStatus,
        remarks: s.remarks,
        createdBy: creatorUserId,
      })
      .returning();

    if (inserted) {
      created++;
      for (const p of s.extraPayments) {
        await db.insert(payments).values({
          bookingId: inserted.id,
          amount: p.amount.toFixed(2),
          mode: p.mode,
          referenceNo: p.referenceNo || null,
          paidAt: tripDate,
          receivedBy: creatorUserId,
          note: p.note,
        });
      }
    }
  }

  return created;
}

export async function getSettingsRow() {
  await ensureBaseCatalogSeeded();
  const [row] = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
  if (row) return row;
  const [first] = await db.select().from(appSettings).limit(1);
  return first;
}
