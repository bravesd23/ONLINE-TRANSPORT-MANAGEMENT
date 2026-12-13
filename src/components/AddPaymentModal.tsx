import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { ModalBackdrop } from './ModalBackdrop.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest, type BookingRecord } from '../services/api.ts';
import { formatCurrency, validateNewPayment } from '../utils/calculations.ts';

interface AddPaymentModalProps {
  booking: Pick<
    BookingRecord,
    'id' | 'bookingNo' | 'vehicleNumber' | 'ownerName' | 'totalFare' | 'totalPaid' | 'balanceAmount'
  >;
  onClose: () => void;
  onSuccess: () => void;
}

function nowDatetimeLocal(): string {
  const dt = new Date();
  const offset = dt.getTimezoneOffset() * 60000;
  return new Date(dt.getTime() - offset).toISOString().slice(0, 16);
}

export function AddPaymentModal({ booking, onClose, onSuccess }: AddPaymentModalProps) {
  const { settings } = useAuth();
  const remaining = Number.parseFloat(booking.balanceAmount) || 0;

  const [amount, setAmount] = useState(remaining > 0 ? String(remaining) : '');
  const [mode, setMode] = useState<'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque'>('UPI');
  const [referenceNo, setReferenceNo] = useState('');
  const [paidAt, setPaidAt] = useState(nowDatetimeLocal());
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const money = (v: number | string) => formatCurrency(v, settings);
  const validation = validateNewPayment(amount || '0', remaining);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest(`/api/bookings/${booking.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: validation.amount,
          mode,
          referenceNo: referenceNo.trim(),
          paidAt: new Date(paidAt).toISOString(),
          note: note.trim(),
        }),
      });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalBackdrop onClose={onClose}>
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden cursor-default">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">Record Payment</h3>
            <p className="text-xs text-slate-500">
              {booking.bookingNo} · {booking.vehicleNumber} · {booking.ownerName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500">Remaining Balance</p>
              <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
                {money(remaining)}
              </p>
            </div>
            {remaining > 0 && (
              <button
                type="button"
                onClick={() => setAmount(String(remaining))}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
              >
                Pay Full Balance
              </button>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Payment Amount ({settings.currencySymbol}) *
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              {amount && !validation.valid && (
                <p className="text-[11px] text-red-600 mt-1">{validation.error}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Payment Mode *
              </label>
              <select
                value={mode}
                onChange={(e) =>
                  setMode(e.target.value as 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque')
                }
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Reference / UTR / Cheque No
              </label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="UPI-12345678"
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Date &amp; Time *
              </label>
              <input
                type="datetime-local"
                required
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Note</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional payment remark"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !validation.valid}
              className="px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
            >
              {submitting ? 'Recording...' : 'Save Payment'}
            </button>
          </div>
        </form>
      </div>
    </ModalBackdrop>
  );
}
