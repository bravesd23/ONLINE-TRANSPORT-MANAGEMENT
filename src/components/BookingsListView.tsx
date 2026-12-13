import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  Pencil,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  apiDownloadBlob,
  apiRequest,
  type BookingRecord,
  type VehicleType,
} from '../services/api.ts';
import { formatCurrency } from '../utils/calculations.ts';
import { AddPaymentModal } from './AddPaymentModal.tsx';
import { BookingForm } from './BookingForm.tsx';
import { PaymentStatusLabel } from './StatusIndicator.tsx';

interface BookingsListViewProps {
  onOpenDetail: (id: number) => void;
  refreshTrigger: number;
  onChanged: () => void;
}

function fmtShortDate(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

export function BookingsListView({
  onOpenDetail,
  refreshTrigger,
  onChanged,
}: BookingsListViewProps) {
  const { settings } = useAuth();

  const [items, setItems] = useState<BookingRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [staffList, setStaffList] = useState<Array<{ id: number; fullName: string }>>([]);

  // Filters
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [vehicleTypeId, setVehicleTypeId] = useState('');
  const [createdBy, setCreatedBy] = useState('');
  const [fromLocation, setFromLocation] = useState('');
  const [toLocation, setToLocation] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Sorting
  const [sortBy, setSortBy] = useState('bookingDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Row modals / inline confirm
  const [editingBooking, setEditingBooking] = useState<BookingRecord | null>(null);
  const [payingBooking, setPayingBooking] = useState<BookingRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    Promise.all([
      apiRequest<{ vehicleTypes: VehicleType[] }>('/api/vehicle-types'),
      apiRequest<{ users: Array<{ id: number; fullName: string }> }>('/api/bookings/staff-options'),
    ])
      .then(([vtRes, staffRes]) => {
        setVehicleTypes(vtRes.vehicleTypes);
        setStaffList(staffRes.users);
      })
      .catch(() => {
        // ignore filter options load errors
      });
  }, []);

  const fetchBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '12');
      params.set('sortBy', sortBy);
      params.set('sortDir', sortDir);
      if (search.trim()) params.set('search', search.trim());
      if (status) params.set('status', status);
      if (vehicleTypeId) params.set('vehicleTypeId', vehicleTypeId);
      if (createdBy) params.set('createdBy', createdBy);
      if (fromLocation.trim()) params.set('fromLocation', fromLocation.trim());
      if (toLocation.trim()) params.set('toLocation', toLocation.trim());
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await apiRequest<{
        items: BookingRecord[];
        total: number;
        totalPages: number;
      }>(`/api/bookings?${params.toString()}`);

      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bookings.');
    } finally {
      setLoading(false);
    }
  }, [
    page,
    sortBy,
    sortDir,
    search,
    status,
    vehicleTypeId,
    createdBy,
    fromLocation,
    toLocation,
    dateFrom,
    dateTo,
    refreshTrigger,
  ]);

  useEffect(() => {
    void fetchBookings();
  }, [fetchBookings]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
    setPage(1);
  };

  const clearFilters = () => {
    setSearch('');
    setStatus('');
    setVehicleTypeId('');
    setCreatedBy('');
    setFromLocation('');
    setToLocation('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const handleDelete = async (id: number) => {
    try {
      await apiRequest(`/api/bookings/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      void fetchBookings();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handlePrintPdf = async (b: BookingRecord) => {
    try {
      await apiDownloadBlob(`/api/bookings/${b.id}/receipt/pdf`, `${b.bookingNo}-invoice.pdf`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download receipt.');
    }
  };

  const money = (v: number | string) => formatCurrency(v, settings);

  return (
    <div className="space-y-4">
      {/* Search & Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search vehicle no., booking ID, owner, factory, material..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Statuses</option>
              <option value="Unpaid">Unpaid</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Fully Paid">Fully Paid</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={vehicleTypeId}
              onChange={(e) => {
                setVehicleTypeId(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Vehicle Types</option>
              {vehicleTypes.map((vt) => (
                <option key={vt.id} value={vt.id}>
                  {vt.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={createdBy}
              onChange={(e) => {
                setCreatedBy(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Staff Users</option>
              {staffList.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 flex justify-end">
            <button
              type="button"
              onClick={clearFilters}
              className="w-full px-3 py-2 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Reset Filters
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <input
            type="text"
            value={fromLocation}
            onChange={(e) => {
              setFromLocation(e.target.value);
              setPage(1);
            }}
            placeholder="Filter From location"
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            value={toLocation}
            onChange={(e) => {
              setToLocation(e.target.value);
              setPage(1);
            }}
            placeholder="Filter To location"
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
          />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Trip date from"
            className="px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="Trip date to"
            className="px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Data Sheet Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('bookingNo')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Booking ID</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('tripDate')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Trip Date</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('vehicleNumber')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Vehicle</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3.5 whitespace-nowrap">Owner &amp; Mobile</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Route</th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('totalFare')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Fare</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">Paid</th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('balanceAmount')}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    <span>Balance</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3.5 whitespace-nowrap">Status</th>
                <th className="py-3 px-3.5 whitespace-nowrap">By</th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={11} className="p-8 text-center text-slate-400">
                    Loading bookings...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={11} className="p-10 text-center text-slate-500">
                    No bookings match the current filters.
                  </td>
                </tr>
              ) : (
                items.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(b.id)}
                        className="hover:underline text-left"
                      >
                        {b.bookingNo}
                      </button>
                    </td>
                    <td className="py-3 px-3.5 font-mono text-slate-600 whitespace-nowrap">
                      {fmtShortDate(b.tripDate)}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <span className="font-mono font-medium text-slate-900">{b.vehicleNumber}</span>
                      <span className="text-slate-400 ml-1">· {b.vehicleTypeName}</span>
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <span className="text-slate-900 font-medium">{b.ownerName}</span>
                      <span className="font-mono text-slate-500 block">{b.ownerMobile}</span>
                    </td>
                    <td className="py-3 px-3.5 text-slate-700 whitespace-nowrap">
                      <div>
                        {b.fromLocation} → {b.toLocation}
                      </div>
                      {(b.factoryName || b.materials) && (
                        <div className="text-[11px] text-slate-400 truncate max-w-[240px]">
                          {[b.factoryName, b.materials].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3.5 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                      {money(b.totalFare)}
                    </td>
                    <td className="py-3 px-3.5 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                      {money(b.totalPaid)}
                    </td>
                    <td className="py-3 px-3.5 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {money(b.balanceAmount)}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <PaymentStatusLabel status={b.paymentStatus} />
                    </td>
                    <td className="py-3 px-3.5 text-slate-600 whitespace-nowrap">
                      {b.creatorName}
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap">
                      {confirmDeleteId === b.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDelete(b.id)}
                            className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-[11px] text-slate-600 border border-slate-300 rounded"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenDetail(b.id)}
                            title="View Details"
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {b.canEdit && Number.parseFloat(b.balanceAmount) > 0 && (
                            <button
                              type="button"
                              onClick={() => setPayingBooking(b)}
                              title="Add Payment"
                              className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handlePrintPdf(b)}
                            title="Download PDF Invoice"
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {b.canEdit && (
                            <button
                              type="button"
                              onClick={() => setEditingBooking(b)}
                              title="Edit Booking"
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {b.canDelete && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(b.id)}
                              title="Delete Booking"
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span className="font-mono tabular-nums">
            Showing {items.length} of {total} records
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 border border-slate-300 rounded-md disabled:opacity-40 hover:bg-slate-50"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono tabular-nums px-2">
              Page {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 border border-slate-300 rounded-md disabled:opacity-40 hover:bg-slate-50"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {editingBooking && (
        <BookingForm
          isModal
          initialBooking={editingBooking}
          onCancel={() => setEditingBooking(null)}
          onSuccess={() => {
            setEditingBooking(null);
            void fetchBookings();
            onChanged();
          }}
        />
      )}

      {payingBooking && (
        <AddPaymentModal
          booking={payingBooking}
          onClose={() => setPayingBooking(null)}
          onSuccess={() => {
            setPayingBooking(null);
            void fetchBookings();
            onChanged();
          }}
        />
      )}
    </div>
  );
}
