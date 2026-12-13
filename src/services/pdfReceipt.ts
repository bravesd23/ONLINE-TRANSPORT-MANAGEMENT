import PDFDocument from 'pdfkit';
import { formatCurrency, type CurrencyConfig } from '../utils/calculations.ts';

export interface ReceiptSettings extends CurrencyConfig {
  businessName: string;
  businessAddress: string;
  businessPhone: string;
  receiptFooter: string;
}

export interface ReceiptBookingData {
  bookingNo: string;
  bookingDate: Date;
  vehicleNumber: string;
  vehicleTypeName: string;
  ownerName: string;
  ownerMobile: string;
  customerName: string | null;
  customerMobile: string | null;
  factoryName?: string | null;
  materials?: string | null;
  fromLocation: string;
  toLocation: string;
  tripDate: Date;
  totalFare: string;
  advanceAmount: string;
  totalPaid: string;
  balanceAmount: string;
  paymentStatus: string;
  remarks: string | null;
  creatorName: string;
}

export interface ReceiptPaymentData {
  id: number;
  amount: string;
  mode: string;
  referenceNo: string | null;
  paidAt: Date;
  receivedByName: string;
  note: string | null;
}

function fmtDate(d: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(d));
}

/**
 * Use ASCII-friendly currency label in PDFKit standard Helvetica fonts
 * because built-in Helvetica lacks the Unicode ₹ glyph.
 */
function pdfMoney(amount: number | string, settings: ReceiptSettings): string {
  const formatted = formatCurrency(amount, {
    currencyCode: settings.currencyCode,
    currencySymbol: '',
    currencyLocale: settings.currencyLocale,
  });
  const prefix = settings.currencyCode === 'INR' ? 'Rs. ' : `${settings.currencyCode} `;
  return `${prefix}${formatted}`;
}

export async function generateBookingReceiptPdf(
  booking: ReceiptBookingData,
  paymentsList: ReceiptPaymentData[],
  settings: ReceiptSettings,
  focusPayment?: ReceiptPaymentData,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.font('Helvetica-Bold').fontSize(18).fillColor('#0F172A').text(settings.businessName);
    if (settings.businessAddress) {
      doc.font('Helvetica').fontSize(9.5).fillColor('#475569').text(settings.businessAddress);
    }
    if (settings.businessPhone) {
      doc.text(`Phone: ${settings.businessPhone}`);
    }

    doc.moveDown(0.5);
    doc
      .moveTo(42, doc.y)
      .lineTo(553, doc.y)
      .strokeColor('#CBD5E1')
      .lineWidth(1)
      .stroke();
    doc.moveDown(0.75);

    const title = focusPayment
      ? `PAYMENT RECEIPT (#PAY-${focusPayment.id})`
      : 'BOOKING INVOICE & PAYMENT STATEMENT';

    doc.font('Helvetica-Bold').fontSize(13).fillColor('#0F172A').text(title);
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#475569')
      .text(`Booking No: ${booking.bookingNo}    |    Booking Date: ${fmtDate(booking.bookingDate)}    |    Status: ${booking.paymentStatus}`);

    doc.moveDown(1);

    // Trip & Vehicle Grid
    const topY = doc.y;
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F172A').text('Vehicle & Owner Details', 42, topY);
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155');
    doc.text(`Vehicle No: ${booking.vehicleNumber} (${booking.vehicleTypeName})`, 42, topY + 16);
    doc.text(`Owner Name: ${booking.ownerName}`, 42, topY + 31);
    doc.text(`Owner Mobile: ${booking.ownerMobile}`, 42, topY + 46);

    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F172A').text('Trip & Customer Details', 300, topY);
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155');
    doc.text(`Route: ${booking.fromLocation} -> ${booking.toLocation}`, 300, topY + 16);
    doc.text(`Trip Date: ${fmtDate(booking.tripDate)}`, 300, topY + 31);
    doc.text(
      `Customer: ${booking.customerName || 'N/A'}${booking.customerMobile ? ` (${booking.customerMobile})` : ''}`,
      300,
      topY + 46,
    );

    if (booking.factoryName || booking.materials) {
      if (booking.factoryName) {
        doc.text(`Factory: ${booking.factoryName}`, 42, topY + 62, { width: 245 });
      }
      if (booking.materials) {
        doc.text(`Materials: ${booking.materials}`, 300, topY + 62, { width: 250 });
      }
      doc.y = topY + 88;
    } else {
      doc.y = topY + 72;
    }

    if (focusPayment) {
      doc
        .rect(42, doc.y, 511, 68)
        .fillAndStroke('#F8FAFC', '#CBD5E1');
      const boxY = doc.y + 10;
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A').text('Payment Received', 54, boxY);
      doc.font('Helvetica-Bold').fontSize(14).fillColor('#15803D').text(pdfMoney(focusPayment.amount, settings), 400, boxY, {
        width: 140,
        align: 'right',
      });
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor('#334155')
        .text(
          `Date: ${fmtDate(focusPayment.paidAt)}   |   Mode: ${focusPayment.mode}   |   Ref: ${focusPayment.referenceNo || 'N/A'}`,
          54,
          boxY + 22,
        )
        .text(`Received By: ${focusPayment.receivedByName}${focusPayment.note ? `   |   Note: ${focusPayment.note}` : ''}`, 54, boxY + 38);
      doc.y += 82;
    }

    // Fare Summary Box
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0F172A').text('Financial Summary', 42, doc.y);
    doc.moveDown(0.4);

    const summaryRows: Array<[string, string, boolean?]> = [
      ['Total Agreed Fare', pdfMoney(booking.totalFare, settings)],
      ['Initial Advance Paid', pdfMoney(booking.advanceAmount, settings)],
      ['Total Paid (Advance + Installments)', pdfMoney(booking.totalPaid, settings)],
      ['Remaining Balance Due', pdfMoney(booking.balanceAmount, settings), true],
    ];

    for (const [label, val, bold] of summaryRows) {
      const rowY = doc.y;
      doc
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(10)
        .fillColor('#0F172A')
        .text(label, 42, rowY);
      doc.text(val, 380, rowY, { width: 173, align: 'right' });
      doc.y = rowY + 18;
    }

    doc.moveDown(0.6);

    // Payment History Table
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0F172A').text('Payment History', 42, doc.y);
    doc.moveDown(0.4);

    if (paymentsList.length === 0) {
      doc.font('Helvetica').fontSize(9.5).fillColor('#64748B').text('No subsequent payment installments recorded.');
    } else {
      const headerY = doc.y;
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#475569');
      doc.text('Date', 42, headerY, { width: 115 });
      doc.text('Mode', 162, headerY, { width: 85 });
      doc.text('Reference', 252, headerY, { width: 105 });
      doc.text('Received By', 362, headerY, { width: 100 });
      doc.text('Amount', 465, headerY, { width: 88, align: 'right' });
      doc.y = headerY + 14;
      doc.moveTo(42, doc.y).lineTo(553, doc.y).strokeColor('#E2E8F0').stroke();
      doc.moveDown(0.3);

      for (const p of paymentsList) {
        const y = doc.y;
        doc.font('Helvetica').fontSize(9).fillColor('#0F172A');
        doc.text(fmtDate(p.paidAt), 42, y, { width: 115 });
        doc.text(p.mode, 162, y, { width: 85 });
        doc.text(p.referenceNo || '-', 252, y, { width: 105 });
        doc.text(p.receivedByName, 362, y, { width: 100 });
        doc.text(pdfMoney(p.amount, settings), 465, y, { width: 88, align: 'right' });
        doc.y = y + 16;
      }
    }

    if (booking.remarks) {
      doc.moveDown(0.8);
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F172A').text('Remarks:');
      doc.font('Helvetica').fontSize(9).fillColor('#475569').text(booking.remarks);
    }

    // Footer
    doc.moveDown(2);
    doc.moveTo(42, doc.y).lineTo(553, doc.y).strokeColor('#CBD5E1').stroke();
    doc.moveDown(0.5);
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#64748B')
      .text(settings.receiptFooter, { align: 'center' })
      .text(`Recorded by: ${booking.creatorName} | Generated: ${fmtDate(new Date())}`, {
        align: 'center',
      });

    doc.end();
  });
}

export async function generateTableReportPdf(
  title: string,
  subtitle: string,
  columns: Array<{ header: string; width: number; align?: 'left' | 'right' }>,
  rows: Array<string[]>,
  settings: ReceiptSettings,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.font('Helvetica-Bold').fontSize(15).fillColor('#0F172A').text(settings.businessName);
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#1E293B').text(title);
    doc.font('Helvetica').fontSize(9).fillColor('#64748B').text(subtitle);
    doc.moveDown(0.8);

    const drawHeader = () => {
      const startY = doc.y;
      let x = 36;
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#334155');
      for (const col of columns) {
        doc.text(col.header, x, startY, { width: col.width, align: col.align ?? 'left' });
        x += col.width + 6;
      }
      doc.y = startY + 14;
      doc.moveTo(36, doc.y).lineTo(806, doc.y).strokeColor('#CBD5E1').stroke();
      doc.moveDown(0.3);
    };

    drawHeader();

    for (const row of rows) {
      if (doc.y > 530) {
        doc.addPage();
        drawHeader();
      }
      const y = doc.y;
      let x = 36;
      doc.font('Helvetica').fontSize(8.5).fillColor('#0F172A');
      for (let i = 0; i < columns.length; i++) {
        const col = columns[i];
        doc.text(row[i] ?? '', x, y, {
          width: col.width,
          align: col.align ?? 'left',
          ellipsis: true,
          lineBreak: false,
        });
        x += col.width + 6;
      }
      doc.y = y + 16;
    }

    doc.moveDown(1);
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#64748B')
      .text(`${settings.receiptFooter}  |  Generated ${fmtDate(new Date())}`);

    doc.end();
  });
}
