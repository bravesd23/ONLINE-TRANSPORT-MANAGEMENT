import ExcelJS from 'exceljs';
import { and, desc, eq, gte, ilike, lte, or } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../db/index.ts';
import { getSettingsRow } from '../db/seed.ts';
import { bookings, users, vehicleTypes } from '../db/schema.ts';
import {
  requireAuth,
  requirePasswordUpdated,
  type AuthRequest,
} from '../middleware/auth.ts';
import { AppError } from '../middleware/error.ts';
import { recordAuditLog } from '../services/audit.ts';
import { generateTableReportPdf } from '../services/pdfReceipt.ts';

const router = Router();
router.use(requireAuth, requirePasswordUpdated);

type ReportType = 'daily' | 'monthly' | 'by-vehicle' | 'by-owner' | 'pending-balance';

interface ReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
  isCurrency?: boolean;
}

interface ReportResult {
  reportType: ReportType;
  title: string;
  columns: ReportColumn[];
  rows: Array<Record<string, string | number>>;
  totals: {
    bookingsCount: number;
    totalFare: number;
    totalPaid: number;
    balanceAmount: number;
  };
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

async function buildReport(query: Record<string, unknown>): Promise<ReportResult> {
  const rawType = typeof query['type'] === 'string' ? query['type'] : 'daily';
  const validTypes: ReportType[] = [
    'daily',
    'monthly',
    'by-vehicle',
    'by-owner',
    'pending-balance',
  ];
  const reportType: ReportType = validTypes.includes(rawType as ReportType)
    ? (rawType as ReportType)
    : 'daily';

  const dateFrom = typeof query['dateFrom'] === 'string' ? query['dateFrom'].trim() : '';
  const dateTo = typeof query['dateTo'] === 'string' ? query['dateTo'].trim() : '';
  const search = typeof query['search'] === 'string' ? query['search'].trim() : '';
  const vehicleTypeId = Number.parseInt(String(query['vehicleTypeId'] ?? ''), 10);

  const conditions = [eq(bookings.isDeleted, false)];

  if (dateFrom) {
    const dt = new Date(dateFrom);
    if (!Number.isNaN(dt.getTime())) conditions.push(gte(bookings.tripDate, dt));
  }
  if (dateTo) {
    const dt = new Date(dateTo);
    if (!Number.isNaN(dt.getTime())) {
      dt.setHours(23, 59, 59, 999);
      conditions.push(lte(bookings.tripDate, dt));
    }
  }
  if (Number.isFinite(vehicleTypeId)) {
    conditions.push(eq(bookings.vehicleTypeId, vehicleTypeId));
  }
  if (search) {
    const pattern = `%${search}%`;
    const cond = or(
      ilike(bookings.bookingNo, pattern),
      ilike(bookings.vehicleNumber, pattern),
      ilike(bookings.ownerName, pattern),
      ilike(bookings.ownerMobile, pattern),
    );
    if (cond) conditions.push(cond);
  }

  const records = await db
    .select({
      id: bookings.id,
      bookingNo: bookings.bookingNo,
      tripDate: bookings.tripDate,
      vehicleNumber: bookings.vehicleNumber,
      vehicleTypeName: vehicleTypes.name,
      ownerName: bookings.ownerName,
      ownerMobile: bookings.ownerMobile,
      fromLocation: bookings.fromLocation,
      toLocation: bookings.toLocation,
      totalFare: bookings.totalFare,
      totalPaid: bookings.totalPaid,
      balanceAmount: bookings.balanceAmount,
      paymentStatus: bookings.paymentStatus,
      creatorName: users.fullName,
    })
    .from(bookings)
    .innerJoin(vehicleTypes, eq(bookings.vehicleTypeId, vehicleTypes.id))
    .innerJoin(users, eq(bookings.createdBy, users.id))
    .where(and(...conditions))
    .orderBy(desc(bookings.tripDate), desc(bookings.id));

  let grandFare = 0;
  let grandPaid = 0;
  let grandBal = 0;
  let grandCount = 0;

  if (reportType === 'pending-balance') {
    const pendingRows = records
      .filter((r) => Number.parseFloat(r.balanceAmount) > 0)
      .map((r) => {
        const fare = Number.parseFloat(r.totalFare) || 0;
        const paid = Number.parseFloat(r.totalPaid) || 0;
        const bal = Number.parseFloat(r.balanceAmount) || 0;
        grandFare += fare;
        grandPaid += paid;
        grandBal += bal;
        grandCount += 1;

        return {
          bookingNo: r.bookingNo,
          tripDate: new Date(r.tripDate).toISOString().slice(0, 10),
          vehicleNumber: r.vehicleNumber,
          ownerName: r.ownerName,
          ownerMobile: r.ownerMobile,
          route: `${r.fromLocation} -> ${r.toLocation}`,
          totalFare: round2(fare),
          totalPaid: round2(paid),
          balanceAmount: round2(bal),
          paymentStatus: r.paymentStatus,
        };
      });

    return {
      reportType,
      title: 'Pending Balance Report',
      columns: [
        { key: 'bookingNo', label: 'Booking ID' },
        { key: 'tripDate', label: 'Trip Date' },
        { key: 'vehicleNumber', label: 'Vehicle No' },
        { key: 'ownerName', label: 'Owner Name' },
        { key: 'ownerMobile', label: 'Owner Mobile' },
        { key: 'route', label: 'Route' },
        { key: 'totalFare', label: 'Total Fare', align: 'right', isCurrency: true },
        { key: 'totalPaid', label: 'Total Paid', align: 'right', isCurrency: true },
        { key: 'balanceAmount', label: 'Pending Balance', align: 'right', isCurrency: true },
        { key: 'paymentStatus', label: 'Status' },
      ],
      rows: pendingRows,
      totals: {
        bookingsCount: grandCount,
        totalFare: round2(grandFare),
        totalPaid: round2(grandPaid),
        balanceAmount: round2(grandBal),
      },
    };
  }

  type GroupAcc = {
    key: string;
    meta: Record<string, string | number>;
    bookingsCount: number;
    totalFare: number;
    totalPaid: number;
    balanceAmount: number;
  };
  const groups = new Map<string, GroupAcc>();

  for (const r of records) {
    const fare = Number.parseFloat(r.totalFare) || 0;
    const paid = Number.parseFloat(r.totalPaid) || 0;
    const bal = Number.parseFloat(r.balanceAmount) || 0;
    grandFare += fare;
    grandPaid += paid;
    grandBal += bal;
    grandCount += 1;

    let key = '';
    let meta: Record<string, string | number> = {};

    if (reportType === 'daily') {
      key = new Date(r.tripDate).toISOString().slice(0, 10);
      meta = { date: key };
    } else if (reportType === 'monthly') {
      const dt = new Date(r.tripDate);
      key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      meta = {
        month: new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(dt),
      };
    } else if (reportType === 'by-vehicle') {
      key = r.vehicleNumber;
      meta = { vehicleNumber: r.vehicleNumber, vehicleTypeName: r.vehicleTypeName };
    } else {
      key = `${r.ownerName}::${r.ownerMobile}`;
      meta = { ownerName: r.ownerName, ownerMobile: r.ownerMobile };
    }

    const existing = groups.get(key) ?? {
      key,
      meta,
      bookingsCount: 0,
      totalFare: 0,
      totalPaid: 0,
      balanceAmount: 0,
    };
    existing.bookingsCount += 1;
    existing.totalFare += fare;
    existing.totalPaid += paid;
    existing.balanceAmount += bal;
    groups.set(key, existing);
  }

  const rows = Array.from(groups.values()).map((g) => ({
    ...g.meta,
    bookingsCount: g.bookingsCount,
    totalFare: round2(g.totalFare),
    totalPaid: round2(g.totalPaid),
    balanceAmount: round2(g.balanceAmount),
  }));

  const titleMap: Record<Exclude<ReportType, 'pending-balance'>, string> = {
    daily: 'Daily Trip & Collection Report',
    monthly: 'Monthly Revenue & Balance Report',
    'by-vehicle': 'Vehicle-Wise Performance Report',
    'by-owner': 'Vehicle Owner Settlement Report',
  };

  const columnsMap: Record<Exclude<ReportType, 'pending-balance'>, ReportColumn[]> = {
    daily: [
      { key: 'date', label: 'Trip Date' },
      { key: 'bookingsCount', label: 'Bookings', align: 'right' },
      { key: 'totalFare', label: 'Total Fare', align: 'right', isCurrency: true },
      { key: 'totalPaid', label: 'Total Paid', align: 'right', isCurrency: true },
      { key: 'balanceAmount', label: 'Pending Balance', align: 'right', isCurrency: true },
    ],
    monthly: [
      { key: 'month', label: 'Month' },
      { key: 'bookingsCount', label: 'Bookings', align: 'right' },
      { key: 'totalFare', label: 'Total Fare', align: 'right', isCurrency: true },
      { key: 'totalPaid', label: 'Total Paid', align: 'right', isCurrency: true },
      { key: 'balanceAmount', label: 'Pending Balance', align: 'right', isCurrency: true },
    ],
    'by-vehicle': [
      { key: 'vehicleNumber', label: 'Vehicle No' },
      { key: 'vehicleTypeName', label: 'Vehicle Type' },
      { key: 'bookingsCount', label: 'Trips', align: 'right' },
      { key: 'totalFare', label: 'Total Fare', align: 'right', isCurrency: true },
      { key: 'totalPaid', label: 'Total Paid', align: 'right', isCurrency: true },
      { key: 'balanceAmount', label: 'Pending Balance', align: 'right', isCurrency: true },
    ],
    'by-owner': [
      { key: 'ownerName', label: 'Owner Name' },
      { key: 'ownerMobile', label: 'Owner Mobile' },
      { key: 'bookingsCount', label: 'Trips', align: 'right' },
      { key: 'totalFare', label: 'Total Fare', align: 'right', isCurrency: true },
      { key: 'totalPaid', label: 'Total Paid', align: 'right', isCurrency: true },
      { key: 'balanceAmount', label: 'Pending Balance', align: 'right', isCurrency: true },
    ],
  };

  return {
    reportType,
    title: titleMap[reportType],
    columns: columnsMap[reportType],
    rows,
    totals: {
      bookingsCount: grandCount,
      totalFare: round2(grandFare),
      totalPaid: round2(grandPaid),
      balanceAmount: round2(grandBal),
    },
  };
}

/**
 * GET /api/reports/summary
 */
router.get('/summary', async (req, res, next) => {
  try {
    const report = await buildReport(req.query as Record<string, unknown>);
    res.json(report);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/reports/export/excel
 */
router.get('/export/excel', async (req: AuthRequest, res, next) => {
  try {
    const report = await buildReport(req.query as Record<string, unknown>);
    const settings = await getSettingsRow();

    const workbook = new ExcelJS.Workbook();
    workbook.creator = settings.businessName;
    workbook.created = new Date();

    const sheet = workbook.addWorksheet(report.title.slice(0, 31));

    sheet.addRow([settings.businessName]);
    sheet.getRow(1).font = { bold: true, size: 14 };
    sheet.addRow([report.title, `Generated: ${new Date().toLocaleString('en-IN')}`]);
    sheet.addRow([]);

    const headerRow = sheet.addRow(report.columns.map((c) => c.label));
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF0F172A' },
      };
    });

    for (const r of report.rows) {
      const rowValues = report.columns.map((c) => r[c.key] ?? '');
      const added = sheet.addRow(rowValues);
      report.columns.forEach((c, idx) => {
        if (c.isCurrency) {
          added.getCell(idx + 1).numFmt = `"${settings.currencySymbol}"#,##0.00`;
        }
      });
    }

    sheet.addRow([]);
    const totalValues = report.columns.map((c, idx) => {
      if (idx === 0) return 'TOTAL';
      if (c.key === 'bookingsCount') return report.totals.bookingsCount;
      if (c.key === 'totalFare') return report.totals.totalFare;
      if (c.key === 'totalPaid') return report.totals.totalPaid;
      if (c.key === 'balanceAmount') return report.totals.balanceAmount;
      return '';
    });
    const totalRow = sheet.addRow(totalValues);
    totalRow.font = { bold: true };
    report.columns.forEach((c, idx) => {
      if (c.isCurrency) {
        totalRow.getCell(idx + 1).numFmt = `"${settings.currencySymbol}"#,##0.00`;
      }
    });

    sheet.columns.forEach((col) => {
      col.width = 18;
    });

    const buffer = await workbook.xlsx.writeBuffer();

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'EXPORT',
      entity: 'report',
      entityId: `${report.reportType}:xlsx`,
      req,
    });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="vsm-${report.reportType}-report.xlsx"`,
    );
    res.send(Buffer.from(buffer));
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/reports/export/pdf
 */
router.get('/export/pdf', async (req: AuthRequest, res, next) => {
  try {
    const report = await buildReport(req.query as Record<string, unknown>);
    const settings = await getSettingsRow();
    if (!settings) throw new AppError('Settings not initialized.', 500);

    const colWidth = Math.floor(730 / Math.max(1, report.columns.length));
    const pdfCols = report.columns.map((c) => ({
      header: c.label,
      width: colWidth,
      align: c.align ?? 'left',
    }));

    const moneyPrefix = settings.currencyCode === 'INR' ? 'Rs. ' : `${settings.currencyCode} `;
    const pdfRows = report.rows.map((r) =>
      report.columns.map((c) => {
        const val = r[c.key];
        if (c.isCurrency && typeof val === 'number') {
          return `${moneyPrefix}${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        }
        return String(val ?? '');
      }),
    );

    const subtitle = `Total Bookings: ${report.totals.bookingsCount}   |   Total Fare: ${moneyPrefix}${report.totals.totalFare.toLocaleString('en-IN', { minimumFractionDigits: 2 })}   |   Total Paid: ${moneyPrefix}${report.totals.totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}   |   Pending: ${moneyPrefix}${report.totals.balanceAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

    const pdfBuffer = await generateTableReportPdf(report.title, subtitle, pdfCols, pdfRows, settings);

    await recordAuditLog({
      userId: req.user!.id,
      actorUsername: req.user!.username,
      action: 'EXPORT',
      entity: 'report',
      entityId: `${report.reportType}:pdf`,
      req,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="vsm-${report.reportType}-report.pdf"`,
    );
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
});

export default router;
