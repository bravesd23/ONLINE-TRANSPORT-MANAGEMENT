import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Pencil, Plus, Printer, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  apiRequest,
  type BookingRecord,
  type PaymentRecord,
} from '../services/api.ts';
import { formatCurrency } from '../utils/calculations.ts';
import { AddPaymentModal } from './AddPaymentModal.tsx';
import { BookingForm } from './BookingForm.tsx';
import { ReceiptModal } from './ReceiptModal.tsx';
import { PaymentStatusLabel } from './StatusIndicator.tsx';

interface BookingDetailModalProps {
  bookingId: number;
  onClose: () => void;
  onUpdated: () => void;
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

export function BookingDetailModal({
  bookingId,
  onClose,
  onUpdated,
}: BookingDetailModalProps) {
  const { user, settings } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showAddPayment, setShowAddPayment] = useState(false);
  const [showEditBooking, setShowEditBooking] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | undefined>(undefined);
  const [showReceipt, setShowReceipt] = useState(false);
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState<number | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ booking: BookingRecord; payments: PaymentRecord[] }>(
        `/api/bookings/${bookingId}`,
      );
      setBooking(data.booking);
      setPayments(data.payments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load booking details.');
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showAddPayment && !showEditBooking && !showReceipt) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, showAddPayment, showEditBooking, showReceipt]);

  const handleDeletePayment = async (paymentId: number) => {
    if (!booking) return;
    try {
      await apiRequest(`/api/bookings/${booking.id}/payments/${paymentId}`, {
        method: 'DELETE',
      });
      setConfirmDeletePaymentId(null);
      await loadDetail();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove payment.');
    }
  };

  const money = (v: number | string) => formatCurrency(v, settings);

  if (showEditBooking && booking) {
    return (
      <BookingForm
        isModal
        initialBooking={booking}
        onCancel={() => setShowEditBooking(false)}
        onSuccess={() => {
          setShowEditBooking(false);
          void loadDetail();
          onUpdated();
        }}
      />
    );
  }

  if (showReceipt && booking) {
    return (
      <ReceiptModal
        booking={booking}
        payments={payments}
        focusPayment={receiptPayment}
        onClose={() => {
          setShowReceipt(false);
          setReceiptPayment(undefined);
        }}
      />
    );
  }

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={booking ? `Booking ${booking.bookingNo}` : 'Booking Details'}
        className="fixed inset-0 z-40 bg-slate-50 overflow-y-auto flex flex-col"
      >
        {/* Sticky Full-Screen Header */}
        <header className="sticky top-0 z-10 bg-white border-b border-slate-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {booking ? `Booking ${booking.bookingNo}` : 'Booking Details'}
                </h2>
                {booking && (
                  <p className="text-xs text-slate-500">
                    Recorded by {booking.creatorName} · {fmtDateTime(booking.bookingDate)}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {booking && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptPayment(undefined);
                      setShowReceipt(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Receipt</span>
                  </button>
                  {booking.canEdit ? (
                    <button
                      type="button"
                      onClick={() => setShowEditBooking(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500 px-2.5 py-1.5 border border-slate-200 bg-slate-50 rounded-lg">
                      View Only
                    </span>
                  )}
                  {booking.canEdit && Number.parseFloat(booking.balanceAmount) > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAddPayment(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Payment</span>
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg"
              >
                <X className="w-3.5 h-3.5" />
                <span>Exit</span>
              </button>
            </div>
          </div>
        </header>

        {/* Full-Screen Content */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          {loading && <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />}
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {error}
            </div>
          )}

          {booking && !loading && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
                {/* Financial Summary Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
                  <div>
                    <p className="text-xs text-slate-500">Total Fare</p>
                    <p className="font-mono text-base font-bold text-slate-900 tabular-nums mt-0.5">
                      {money(booking.totalFare)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Initial Advance</p>
                    <p className="font-mono text-base font-semibold text-slate-800 tabular-nums mt-0.5">
                      {money(booking.advanceAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Total Paid</p>
                    <p className="font-mono text-base font-bold text-emerald-700 tabular-nums mt-0.5">
                      {money(booking.totalPaid)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Balance Due</p>
                    <p className="font-mono text-base font-bold text-red-700 tabular-nums mt-0.5">
                      {money(booking.balanceAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Status</p>
                    <div className="mt-1">
                      <PaymentStatusLabel status={booking.paymentStatus} />
                    </div>
                  </div>
                </div>

                {/* Trip & Vehicle Details */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                  <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Vehicle &amp; Owner
                    </p>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Vehicle Number</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {booking.vehicleNumber}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Vehicle Type</span>
                      <span className="text-slate-900">{booking.vehicleTypeName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Owner Name</span>
                      <span className="text-slate-900">{booking.ownerName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Owner Mobile</span>
                      <span className="font-mono text-slate-900">{booking.ownerMobile}</span>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Trip &amp; Customer
                    </p>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Route</span>
                      <span className="font-medium text-slate-900">
                        {booking.fromLocation} → {booking.toLocation}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Trip Date &amp; Time</span>
                      <span className="font-mono text-slate-900">
                        {fmtDateTime(booking.tripDate)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Customer Name</span>
                      <span className="text-slate-900">{booking.customerName || '—'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Customer Mobile</span>
                      <span className="font-mono text-slate-900">
                        {booking.customerMobile || '—'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Factory Name</span>
                      <span className="text-slate-900">{booking.factoryName || '—'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Materials</span>
                      <span className="text-slate-900 text-right">{booking.materials || '—'}</span>
                    </div>
                  </div>
                </div>

                {booking.remarks && (
                  <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3">
                    <span className="font-semibold text-slate-800">Remarks: </span>
                    {booking.remarks}
                  </div>
                )}

                {/* Payment History Timeline */}
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 mb-3">
                    Payment History Timeline
                  </h3>

                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {Number.parseFloat(booking.advanceAmount) > 0 && (
                      <div className="p-4 flex items-center justify-between gap-4 bg-slate-50/60">
                        <div>
                          <p className="text-sm font-medium text-slate-900">
                            Initial Booking Advance
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {fmtDateTime(booking.bookingDate)} · Recorded by {booking.creatorName}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                          {money(booking.advanceAmount)}
                        </span>
                      </div>
                    )}

                    {payments.length === 0 && Number.parseFloat(booking.advanceAmount) === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No payments recorded for this booking yet.
                      </div>
                    ) : (
                      payments.map((p) => (
                        <div
                          key={p.id}
                          className="p-4 flex flex-wrap items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900">
                              Installment #PAY-{p.id} · {p.mode}
                              {p.referenceNo && (
                                <span className="font-mono text-xs text-slate-500 ml-2">
                                  Ref: {p.referenceNo}
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {fmtDateTime(p.paidAt)} · Received by {p.receivedByName}
                              {p.note ? ` · ${p.note}` : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                              {money(p.amount)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setReceiptPayment(p);
                                setShowReceipt(true);
                              }}
                              title="Print Payment Receipt"
                              className="p-1.5 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-md"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {isAdmin &&
                              (confirmDeletePaymentId === p.id ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeletePayment(p.id)}
                                    className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeletePaymentId(null)}
                                    className="px-2 py-1 text-[11px] text-slate-600 border border-slate-300 rounded"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePaymentId(p.id)}
                                  title="Delete Payment (Admin)"
                                  className="p-1.5 text-slate-400 hover:text-red-600 border border-slate-200 rounded-md"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
        </main>
      </div>

      {showAddPayment && booking && (
        <AddPaymentModal
          booking={booking}
          onClose={() => setShowAddPayment(false)}
          onSuccess={() => {
            setShowAddPayment(false);
            void loadDetail();
            onUpdated();
          }}
        />
      )}
    </>
  );
}
