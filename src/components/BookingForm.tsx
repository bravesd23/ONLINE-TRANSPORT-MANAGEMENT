import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { ModalBackdrop } from './ModalBackdrop.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import {
  apiRequest,
  type BookingRecord,
  type BookingSuggestionsResponse,
  type VehicleType,
} from '../services/api.ts';
import {
  calculatePaymentSummary,
  formatCurrency,
  normalizeVehicleNumber,
  validateMobileNumber,
  validateVehicleNumber,
} from '../utils/calculations.ts';
import { PaymentStatusLabel } from './StatusIndicator.tsx';

interface BookingFormProps {
  initialBooking?: BookingRecord | null;
  isModal?: boolean;
  onSuccess: (bookingId: number) => void;
  onCancel?: () => void;
}

interface SharedSuggestionInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
  placeholder: string;
  maxLength?: number;
  helperText?: string;
}

function SharedSuggestionInput({
  label,
  value,
  onChange,
  suggestions,
  placeholder,
  maxLength = 120,
  helperText,
}: SharedSuggestionInputProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputId = useId();

  useEffect(() => {
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    const matches = q
      ? suggestions.filter((item) => item.toLowerCase().includes(q))
      : suggestions;
    return matches.slice(0, 12);
  }, [suggestions, value]);

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={inputId} className="block text-xs font-medium text-slate-700 mb-1.5">
        {label}
      </label>
      <div className="relative">
        <input
          id={inputId}
          type="text"
          maxLength={maxLength}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full pl-3.5 pr-9 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
        />
        {suggestions.length > 0 && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Toggle saved ${label} options`}
            onClick={() => setOpen((prev) => !prev)}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        )}
      </div>

      {open && filtered.length > 0 && (
        <ul
          role="listbox"
          aria-label={`${label} shared suggestions`}
          className="absolute z-30 left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100"
        >
          {filtered.map((item) => (
            <li key={item}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(item);
                  setOpen(false);
                }}
                onClick={() => {
                  onChange(item);
                  setOpen(false);
                }}
                className="w-full text-left px-3.5 py-2 text-sm text-slate-800 hover:bg-slate-50 active:bg-slate-100 flex items-center justify-between gap-2"
              >
                <span className="truncate">{item}</span>
                {item.toLowerCase() === value.trim().toLowerCase() && (
                  <span className="text-[11px] font-medium text-emerald-700 shrink-0">
                    Selected
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {helperText && <p className="text-[11px] text-slate-500 mt-1">{helperText}</p>}
    </div>
  );
}

function toDatetimeLocalValue(iso?: string): string {
  const dt = iso ? new Date(iso) : new Date();
  const offset = dt.getTimezoneOffset() * 60000;
  return new Date(dt.getTime() - offset).toISOString().slice(0, 16);
}

export function BookingForm({
  initialBooking,
  isModal = false,
  onSuccess,
  onCancel,
}: BookingFormProps) {
  const { user, settings } = useAuth();
  const isEditing = Boolean(initialBooking);
  const isAdmin = user?.role === 'admin';
  const formUid = useId();

  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [suggestions, setSuggestions] = useState<BookingSuggestionsResponse | null>(null);
  const [bookingDate, setBookingDate] = useState(
    initialBooking ? toDatetimeLocalValue(initialBooking.bookingDate) : toDatetimeLocalValue(),
  );
  const [vehicleNumber, setVehicleNumber] = useState(initialBooking?.vehicleNumber ?? '');
  const [vehicleTypeId, setVehicleTypeId] = useState<number>(initialBooking?.vehicleTypeId ?? 0);
  const [ownerName, setOwnerName] = useState(initialBooking?.ownerName ?? '');
  const [ownerMobile, setOwnerMobile] = useState(initialBooking?.ownerMobile ?? '');
  const [customerName, setCustomerName] = useState(initialBooking?.customerName ?? '');
  const [customerMobile, setCustomerMobile] = useState(initialBooking?.customerMobile ?? '');
  const [factoryName, setFactoryName] = useState(initialBooking?.factoryName ?? '');
  const [materials, setMaterials] = useState(initialBooking?.materials ?? '');
  const [fromLocation, setFromLocation] = useState(initialBooking?.fromLocation ?? '');
  const [toLocation, setToLocation] = useState(initialBooking?.toLocation ?? '');
  const [tripDate, setTripDate] = useState(
    initialBooking ? toDatetimeLocalValue(initialBooking.tripDate) : toDatetimeLocalValue(),
  );
  const [totalFare, setTotalFare] = useState(initialBooking?.totalFare ?? '');
  const [advanceAmount, setAdvanceAmount] = useState(initialBooking?.advanceAmount ?? '0');
  const [remarks, setRemarks] = useState(initialBooking?.remarks ?? '');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ vehicleTypes: VehicleType[] }>('/api/vehicle-types?activeOnly=true')
      .then((res) => {
        setVehicleTypes(res.vehicleTypes);
        if (!initialBooking && res.vehicleTypes.length > 0 && vehicleTypeId === 0) {
          setVehicleTypeId(res.vehicleTypes[0].id);
        }
      })
      .catch(() => {
        // ignore
      });

    apiRequest<BookingSuggestionsResponse>('/api/bookings/suggestions')
      .then((res) => {
        setSuggestions(res);
      })
      .catch(() => {
        // shared suggestions are non-blocking
      });
  }, []);

  const handleVehicleNumberChange = (raw: string) => {
    const upper = raw.toUpperCase();
    setVehicleNumber(upper);

    if (!isEditing && suggestions) {
      const normalized = normalizeVehicleNumber(upper);
      const match = suggestions.vehicles.find(
        (v) => v.vehicleNumber.toUpperCase() === normalized,
      );
      if (match) {
        if (vehicleTypes.some((vt) => vt.id === match.vehicleTypeId)) {
          setVehicleTypeId(match.vehicleTypeId);
        }
        if (!ownerName.trim()) {
          setOwnerName(match.ownerName);
        }
        if (!ownerMobile.trim()) {
          setOwnerMobile(match.ownerMobile);
        }
      }
    }
  };

  const handleCustomerNameChange = (val: string) => {
    setCustomerName(val);
    if (!isEditing && suggestions && !customerMobile.trim()) {
      const match = suggestions.customers.find(
        (c) => c.name.toLowerCase() === val.trim().toLowerCase(),
      );
      if (match?.mobile) {
        setCustomerMobile(match.mobile);
      }
    }
  };

  // Live calculation preview
  const liveCalc = useMemo(() => {
    const fareNum = Number.parseFloat(totalFare);
    const advNum = Number.parseFloat(advanceAmount || '0');
    const priorInstallments = initialBooking
      ? Math.max(
          0,
          Number.parseFloat(initialBooking.totalPaid) -
            Number.parseFloat(initialBooking.advanceAmount),
        )
      : 0;

    if (!Number.isFinite(fareNum) || fareNum <= 0) {
      return {
        valid: false,
        totalPaid: 0,
        balanceAmount: 0,
        paymentStatus: 'Unpaid' as const,
        message: 'Enter a valid Total Fare greater than 0',
      };
    }

    try {
      const summary = calculatePaymentSummary(
        fareNum,
        Number.isFinite(advNum) ? advNum : 0,
        priorInstallments > 0 ? [priorInstallments] : [],
      );
      return {
        valid: true,
        totalPaid: summary.totalPaid,
        balanceAmount: summary.balanceAmount,
        paymentStatus: summary.paymentStatus,
        message: null,
      };
    } catch (e) {
      return {
        valid: false,
        totalPaid: 0,
        balanceAmount: 0,
        paymentStatus: 'Unpaid' as const,
        message: e instanceof Error ? e.message : 'Invalid fare values',
      };
    }
  }, [totalFare, advanceAmount, initialBooking]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalizedVeh = normalizeVehicleNumber(vehicleNumber);
    if (!validateVehicleNumber(normalizedVeh)) {
      setError('Enter a valid vehicle number (e.g., OD02AB1234 or MH12DE1433).');
      return;
    }
    if (!validateMobileNumber(ownerMobile)) {
      setError('Enter a valid 10-digit Indian mobile number for the vehicle owner.');
      return;
    }
    if (customerMobile.trim() && !validateMobileNumber(customerMobile)) {
      setError('Customer mobile must be a valid 10-digit Indian mobile number.');
      return;
    }
    if (!liveCalc.valid) {
      setError(liveCalc.message ?? 'Check fare and advance amounts.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        vehicleNumber: normalizedVeh,
        vehicleTypeId,
        ownerName: ownerName.trim(),
        ownerMobile: ownerMobile.trim(),
        customerName: customerName.trim(),
        customerMobile: customerMobile.trim(),
        factoryName: factoryName.trim(),
        materials: materials.trim(),
        fromLocation: fromLocation.trim(),
        toLocation: toLocation.trim(),
        tripDate: new Date(tripDate).toISOString(),
        totalFare: Number.parseFloat(totalFare),
        advanceAmount: Number.parseFloat(advanceAmount || '0'),
        remarks: remarks.trim(),
      };

      if (isAdmin) {
        payload['bookingDate'] = new Date(bookingDate).toISOString();
      }

      if (isEditing && initialBooking) {
        const res = await apiRequest<{ booking: { id: number } }>(
          `/api/bookings/${initialBooking.id}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          },
        );
        onSuccess(res.booking.id);
      } else {
        const res = await apiRequest<{ booking: { id: number } }>('/api/bookings', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSuccess(res.booking.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const money = (v: number) => formatCurrency(v, settings);

  const content = (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            {isEditing ? `Edit Booking ${initialBooking?.bookingNo}` : 'New Vehicle Booking'}
          </h2>
          <p className="text-xs text-slate-500">
            Balance and payment status calculate automatically in real time.
          </p>
        </div>
        {isModal && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-6">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Vehicle Number *
            </label>
            <input
              type="text"
              required
              list={`${formUid}-vehicles`}
              value={vehicleNumber}
              onChange={(e) => handleVehicleNumberChange(e.target.value)}
              placeholder="OD02AB1234"
              className="w-full px-3.5 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            <datalist id={`${formUid}-vehicles`}>
              {suggestions?.vehicles.map((v) => (
                <option key={v.vehicleNumber} value={v.vehicleNumber}>
                  {v.ownerName}
                </option>
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Vehicle Type *
            </label>
            <select
              required
              value={vehicleTypeId}
              onChange={(e) => setVehicleTypeId(Number(e.target.value))}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {vehicleTypes.map((vt) => (
                <option key={vt.id} value={vt.id}>
                  {vt.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Trip Date &amp; Time *
            </label>
            <input
              type="datetime-local"
              required
              value={tripDate}
              onChange={(e) => setTripDate(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Vehicle Owner Name *
            </label>
            <input
              type="text"
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="Rajesh Mohanty"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Owner Mobile (10-digit) *
            </label>
            <input
              type="tel"
              required
              value={ownerMobile}
              onChange={(e) => setOwnerMobile(e.target.value)}
              placeholder="9861234567"
              className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              From (Pickup Location) *
            </label>
            <input
              type="text"
              required
              list={`${formUid}-locations`}
              value={fromLocation}
              onChange={(e) => setFromLocation(e.target.value)}
              placeholder="Bhubaneswar"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              To (Destination) *
            </label>
            <input
              type="text"
              required
              list={`${formUid}-locations`}
              value={toLocation}
              onChange={(e) => setToLocation(e.target.value)}
              placeholder="Rourkela"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            <datalist id={`${formUid}-locations`}>
              {suggestions?.locations.map((loc) => (
                <option key={loc} value={loc} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Customer Name (Optional)
            </label>
            <input
              type="text"
              list={`${formUid}-customers`}
              value={customerName}
              onChange={(e) => handleCustomerNameChange(e.target.value)}
              placeholder="Client or company name"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            <datalist id={`${formUid}-customers`}>
              {suggestions?.customers.map((c) => (
                <option key={c.name} value={c.name} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Customer Mobile (Optional)
            </label>
            <input
              type="tel"
              value={customerMobile}
              onChange={(e) => setCustomerMobile(e.target.value)}
              placeholder="10-digit mobile"
              className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SharedSuggestionInput
            label="Factory Name (Optional)"
            value={factoryName}
            onChange={setFactoryName}
            suggestions={suggestions?.factories ?? []}
            placeholder="Select or enter factory name"
            maxLength={120}
            helperText="New entries are saved automatically for all staff."
          />
          <SharedSuggestionInput
            label="Materials (Optional)"
            value={materials}
            onChange={setMaterials}
            suggestions={suggestions?.materials ?? []}
            placeholder="Select or enter materials (e.g., Cement, Steel)"
            maxLength={250}
            helperText="Shared across all staff for future bookings."
          />
        </div>

        {isAdmin && (
          <div className="max-w-xs">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Booking Date &amp; Time (Admin Editable)
            </label>
            <input
              type="datetime-local"
              value={bookingDate}
              onChange={(e) => setBookingDate(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
        )}

        {/* Fare & Live Calculation Strip */}
        <div className="border-t border-slate-200 pt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Total Fare ({settings.currencySymbol}) *
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={totalFare}
                onChange={(e) => setTotalFare(e.target.value)}
                placeholder="25000.00"
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Advance Paid ({settings.currencySymbol})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={advanceAmount}
                onChange={(e) => setAdvanceAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
          </div>

          <div className="lg:col-span-6 bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-3 gap-4">
            <div>
              <p className="text-xs text-slate-500">Total Paid</p>
              <p className="font-mono text-sm font-semibold text-emerald-700 tabular-nums mt-1">
                {money(liveCalc.totalPaid)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Balance Due</p>
              <p className="font-mono text-sm font-bold text-slate-900 tabular-nums mt-1">
                {money(liveCalc.balanceAmount)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Status</p>
              <div className="mt-1">
                <PaymentStatusLabel status={liveCalc.paymentStatus} />
              </div>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Remarks / Notes
          </label>
          <textarea
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Cargo details, toll agreements, or special trip instructions..."
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
          >
            {submitting
              ? 'Saving...'
              : isEditing
                ? 'Save Changes'
                : 'Create Booking'}
          </button>
        </div>
      </form>
    </div>
  );

  if (isModal) {
    return (
      <ModalBackdrop onClose={onCancel}>
        <div className="w-full max-w-3xl my-8 cursor-default">{content}</div>
      </ModalBackdrop>
    );
  }

  return <div className="max-w-4xl">{content}</div>;
}
