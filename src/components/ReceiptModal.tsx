import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Download, Mail, Printer, Share2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  apiDownloadBlob,
  apiFetchBlob,
  type BookingRecord,
  type PaymentRecord,
} from '../services/api.ts';
import { formatCurrency } from '../utils/calculations.ts';

interface ReceiptModalProps {
  booking: BookingRecord;
  payments: PaymentRecord[];
  focusPayment?: PaymentRecord;
  onClose: () => void;
}

function fmtDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function ReceiptModal({ booking, payments, focusPayment, onClose }: ReceiptModalProps) {
  const { settings } = useAuth();
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startedOnBackdrop = useRef(false);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const money = (v: number | string) => formatCurrency(v, settings);
  const qs = focusPayment ? `?paymentId=${focusPayment.id}` : '';
  const filename = focusPayment
    ? `${booking.bookingNo}-payment-${focusPayment.id}.pdf`
    : `${booking.bookingNo}-invoice.pdf`;

  const receiptTitle = focusPayment
    ? `${settings.businessName} — Payment Receipt #PAY-${focusPayment.id} (${booking.bookingNo})`
    : `${settings.businessName} — Trip Invoice (${booking.bookingNo})`;

  const buildShareText = () => {
    const lines = [
      settings.businessName,
      focusPayment
        ? `Payment Receipt #PAY-${focusPayment.id}`
        : `Trip Invoice: ${booking.bookingNo}`,
      `Booking No: ${booking.bookingNo}`,
      `Vehicle: ${booking.vehicleNumber} (${booking.vehicleTypeName})`,
      `Owner: ${booking.ownerName} (${booking.ownerMobile})`,
      `Route: ${booking.fromLocation} -> ${booking.toLocation}`,
      `Trip Date: ${fmtDateTime(booking.tripDate)}`,
      ...(booking.factoryName ? [`Factory: ${booking.factoryName}`] : []),
      ...(booking.materials ? [`Materials: ${booking.materials}`] : []),
    ];
    if (focusPayment) {
      lines.push(
        `Paid Now: ${money(focusPayment.amount)} (${focusPayment.mode}${
          focusPayment.referenceNo ? `, Ref: ${focusPayment.referenceNo}` : ''
        })`,
      );
    }
    lines.push(
      `Total Fare: ${money(booking.totalFare)}`,
      `Total Paid: ${money(booking.totalPaid)}`,
      `Balance Due: ${money(booking.balanceAmount)} (${booking.paymentStatus})`,
    );
    return lines.join('\n');
  };

  const copySummaryToClipboard = async () => {
    const text = buildShareText();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
        return true;
      }
    } catch {
      // clipboard blocked
    }
    return false;
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    setError(null);
    try {
      await apiDownloadBlob(`/api/bookings/${booking.id}/receipt/pdf${qs}`, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF download failed.');
    } finally {
      setDownloading(false);
    }
  };

  const handleShare = async () => {
    setSharing(true);
    setError(null);
    const shareText = buildShareText();

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          const blob = await apiFetchBlob(`/api/bookings/${booking.id}/receipt/pdf${qs}`);
          const file = new File([blob], filename, { type: 'application/pdf' });
          if (navigator.canShare?.({ files: [file] })) {
            await navigator.share({
              title: receiptTitle,
              text: shareText,
              files: [file],
            });
            return;
          }
        } catch (fileShareErr) {
          if (fileShareErr instanceof Error && fileShareErr.name === 'AbortError') {
            return;
          }
          // Fall through to text share if file sharing isn't supported
        }

        await navigator.share({
          title: receiptTitle,
          text: shareText,
        });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      // Web Share API blocked or unsupported in this browser/iframe; fall back to share bar
    } finally {
      setSharing(false);
    }

    await copySummaryToClipboard();
    setShowSharePanel(true);
  };

  const handlePrint = () => {
    setShowSharePanel(false);
    window.print();
  };

  const handleBackdropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startedOnBackdrop.current = e.target === e.currentTarget;
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && startedOnBackdrop.current) {
      onClose();
    }
    startedOnBackdrop.current = false;
  };

  const shareText = buildShareText();
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
  const mailtoHref = `mailto:?subject=${encodeURIComponent(receiptTitle)}&body=${encodeURIComponent(shareText)}`;

  return (
    <div
      role="presentation"
      onPointerDown={handleBackdropPointerDown}
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 bg-slate-900/60 overflow-y-auto print:static print:bg-white print:overflow-visible"
    >
      <div
        onPointerDown={handleBackdropPointerDown}
        onClick={handleBackdropClick}
        className="min-h-full flex items-start sm:items-center justify-center sm:p-4 md:p-6 print:block print:p-0"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={receiptTitle}
          className="bg-white w-full max-w-2xl min-h-screen sm:min-h-0 sm:border sm:border-slate-200 sm:rounded-xl sm:shadow-xl overflow-hidden cursor-default flex flex-col print:border-0 print:shadow-none print:max-w-none print:rounded-none print:min-h-0"
        >
          {/* Sticky Header + Responsive Action Toolbar (hidden on print) */}
          <div className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 px-4 py-3 sm:px-6 sm:py-3.5 space-y-2.5 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-3 print:hidden">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <span className="text-xs font-semibold text-slate-800 truncate">
                  {focusPayment
                    ? `Payment Receipt #PAY-${focusPayment.id}`
                    : `Invoice · ${booking.bookingNo}`}
                </span>
              </div>

              {/* Mobile Close Button */}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="sm:hidden p-2 text-slate-500 hover:text-slate-800 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Action Buttons: 3-column full-width grid on mobile, inline row on desktop */}
            <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={downloading}
                className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 py-2.5 sm:py-1.5 sm:px-3 text-[11px] sm:text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{downloading ? 'Saving...' : 'Download PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                disabled={sharing}
                className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 py-2.5 sm:py-1.5 sm:px-3 text-[11px] sm:text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap disabled:opacity-60"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span>{sharing ? 'Sharing...' : 'Share'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 py-2.5 sm:py-1.5 sm:px-3 text-[11px] sm:text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>Print</span>
              </button>
              {/* Desktop Close Button */}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="hidden sm:inline-flex p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Fallback Share Options Bar (shown if native share is unavailable or blocked) */}
          {showSharePanel && (
            <div className="px-4 py-3 sm:px-6 bg-slate-100 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs print:hidden">
              <span className="text-slate-700 font-medium">
                {copied
                  ? 'Receipt summary copied to clipboard.'
                  : 'Share this receipt using any option below:'}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copySummaryToClipboard()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy Text'}</span>
                </button>
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-white border border-emerald-300 hover:bg-emerald-50 rounded-md"
                >
                  <span>WhatsApp</span>
                </a>
                <a
                  href={mailtoHref}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email</span>
                </a>
                <button
                  type="button"
                  onClick={() => setShowSharePanel(false)}
                  aria-label="Dismiss share bar"
                  className="p-1.5 text-slate-400 hover:text-slate-700 ml-auto sm:ml-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="mx-4 sm:mx-6 mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700 print:hidden">
              {error}
            </div>
          )}

          {/* Printable Document Body */}
          <div className="p-4 sm:p-8 space-y-6 text-slate-900 flex-1 print:p-0">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4 border-b border-slate-200 pb-5">
              <div>
                <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                  {settings.businessName}
                </h1>
                {settings.businessAddress && (
                  <p className="text-xs text-slate-500 mt-1">{settings.businessAddress}</p>
                )}
                {settings.businessPhone && (
                  <p className="text-xs text-slate-500 font-mono">Tel: {settings.businessPhone}</p>
                )}
              </div>
              <div className="sm:text-right">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {focusPayment ? 'Payment Receipt' : 'Trip Invoice'}
                </p>
                <p className="font-mono text-sm font-bold text-slate-900 mt-1">
                  {booking.bookingNo}
                </p>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  {fmtDateTime(booking.bookingDate)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 text-xs">
              <div className="space-y-1">
                <p className="font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                  Vehicle &amp; Owner
                </p>
                <p>
                  <span className="text-slate-500">Vehicle:</span>{' '}
                  <span className="font-mono font-semibold">{booking.vehicleNumber}</span> (
                  {booking.vehicleTypeName})
                </p>
                <p>
                  <span className="text-slate-500">Owner:</span> {booking.ownerName}
                </p>
                <p>
                  <span className="text-slate-500">Mobile:</span>{' '}
                  <span className="font-mono">{booking.ownerMobile}</span>
                </p>
              </div>

              <div className="space-y-1">
                <p className="font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                  Trip &amp; Customer
                </p>
                <p>
                  <span className="text-slate-500">Route:</span> {booking.fromLocation} →{' '}
                  {booking.toLocation}
                </p>
                <p>
                  <span className="text-slate-500">Trip Date:</span>{' '}
                  <span className="font-mono">{fmtDateTime(booking.tripDate)}</span>
                </p>
                <p>
                  <span className="text-slate-500">Customer:</span>{' '}
                  {booking.customerName || '—'}
                  {booking.customerMobile ? ` (${booking.customerMobile})` : ''}
                </p>
                {booking.factoryName && (
                  <p>
                    <span className="text-slate-500">Factory:</span> {booking.factoryName}
                  </p>
                )}
                {booking.materials && (
                  <p>
                    <span className="text-slate-500">Materials:</span> {booking.materials}
                  </p>
                )}
              </div>
            </div>

            {focusPayment && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-700">
                    Payment #PAY-{focusPayment.id} ({focusPayment.mode})
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Date: {fmtDateTime(focusPayment.paidAt)} · Ref:{' '}
                    {focusPayment.referenceNo || 'N/A'} · Received by {focusPayment.receivedByName}
                  </p>
                </div>
                <p className="font-mono text-lg font-bold text-emerald-700 tabular-nums">
                  {money(focusPayment.amount)}
                </p>
              </div>
            )}

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                Financial Statement
              </div>
              <div className="p-4 space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-slate-600">Total Agreed Fare</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {money(booking.totalFare)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-600">Initial Advance Paid</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {money(booking.advanceAmount)}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-600">Total Paid (Advance + Installments)</span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums shrink-0">
                    {money(booking.totalPaid)}
                  </span>
                </div>
                <div className="flex justify-between gap-4 pt-2 border-t border-slate-200 font-bold">
                  <span>Remaining Balance Due</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {money(booking.balanceAmount)}
                  </span>
                </div>
              </div>
            </div>

            {payments.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">Payment History</p>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-3 text-left whitespace-nowrap">Date</th>
                        <th className="py-2 px-3 text-left whitespace-nowrap">Mode</th>
                        <th className="py-2 px-3 text-left whitespace-nowrap">Reference</th>
                        <th className="py-2 px-3 text-left whitespace-nowrap">Received By</th>
                        <th className="py-2 px-3 text-right whitespace-nowrap">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2 px-3 font-mono whitespace-nowrap">
                            {fmtDateTime(p.paidAt)}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">{p.mode}</td>
                          <td className="py-2 px-3 font-mono whitespace-nowrap">
                            {p.referenceNo || '—'}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">{p.receivedByName}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            {money(p.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 text-center text-xs text-slate-500">
              <p>{settings.receiptFooter || 'Thank you for your business.'}</p>
              <p className="mt-1">
                Recorded by {booking.creatorName} · Status: {booking.paymentStatus}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
