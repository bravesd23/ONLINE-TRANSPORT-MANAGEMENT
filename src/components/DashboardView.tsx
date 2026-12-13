import { useEffect, useState } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest, type DashboardSummary } from '../services/api.ts';
import { formatCurrency } from '../utils/calculations.ts';
import { PaymentStatusLabel } from './StatusIndicator.tsx';

interface DashboardViewProps {
  onOpenBookingDetail: (id: number) => void;
  onNavigateBookings: () => void;
  onOpenNewBooking: () => void;
  refreshTrigger: number;
}

export function DashboardView({
  onOpenBookingDetail,
  onNavigateBookings,
  onOpenNewBooking,
  refreshTrigger,
}: DashboardViewProps) {
  const { settings } = useAuth();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiRequest<DashboardSummary>('/api/dashboard/summary')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTrigger]);

  const money = (v: number | string) => formatCurrency(v, settings);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse p-5" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="lg:col-span-4 h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-700">
        {error ?? 'Dashboard data unavailable.'}
      </div>
    );
  }

  const maxChartVal = Math.max(
    1,
    ...data.monthlyRevenue.map((m) => Math.max(m.totalFare, m.totalCollected)),
  );

  const totalCountForDonut = Math.max(
    1,
    data.statusCounts.fullyPaid + data.statusCounts.partiallyPaid + data.statusCounts.unpaid,
  );
  const paidPct = (data.statusCounts.fullyPaid / totalCountForDonut) * 100;
  const partialPct = (data.statusCounts.partiallyPaid / totalCountForDonut) * 100;
  const unpaidPct = (data.statusCounts.unpaid / totalCountForDonut) * 100;

  return (
    <div className="space-y-6">
      {/* Primary Totals Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-2">Total Bookings</p>
          <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {data.totals.totalBookings}
          </p>
          <p className="text-xs text-slate-500 mt-2">
            {data.statusCounts.fullyPaid} paid · {data.statusCounts.partiallyPaid} partial ·{' '}
            {data.statusCounts.unpaid} unpaid
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-2">Total Billed Fare</p>
          <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {money(data.totals.totalFare)}
          </p>
          <p className="text-xs text-slate-500 mt-2">Cumulative active trip value</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-2">Total Received</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {money(data.totals.totalReceived)}
          </p>
          <p className="text-xs text-slate-500 mt-2">Advances plus installments</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500 mb-2">Total Pending Balance</p>
          <p className="font-mono text-2xl font-bold text-red-700 tabular-nums">
            {money(data.totals.totalPendingBalance)}
          </p>
          <p className="text-xs text-slate-500 mt-2">Outstanding receivable amount</p>
        </div>
      </div>

      {/* Collection Windows Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">Today&apos;s Collection</p>
            <p className="font-mono text-lg font-bold text-slate-900 tabular-nums mt-1">
              {money(data.totals.todayCollection)}
            </p>
          </div>
          <span className="text-xs text-slate-400">24h</span>
        </div>
        <div className="p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">This Week&apos;s Collection</p>
            <p className="font-mono text-lg font-bold text-slate-900 tabular-nums mt-1">
              {money(data.totals.weekCollection)}
            </p>
          </div>
          <span className="text-xs text-slate-400">Mon–Sun</span>
        </div>
        <div className="p-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500">This Month&apos;s Collection</p>
            <p className="font-mono text-lg font-bold text-slate-900 tabular-nums mt-1">
              {money(data.totals.monthCollection)}
            </p>
          </div>
          <span className="text-xs text-slate-400">MTD</span>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Monthly Revenue Bar Chart */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Monthly Fare vs. Collected Revenue
              </h2>
              <p className="text-xs text-slate-500">Last 6 months trip billing comparison</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-900 inline-block" />
                Total Fare
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                Collected
              </span>
            </div>
          </div>

          <div className="grid grid-cols-6 gap-3 items-end h-52 pt-4 border-b border-slate-200 pb-3">
            {data.monthlyRevenue.map((m) => {
              const fareHeight = Math.max(4, Math.round((m.totalFare / maxChartVal) * 160));
              const paidHeight = Math.max(4, Math.round((m.totalCollected / maxChartVal) * 160));
              const isHovered = hoveredMonth === m.key;
              return (
                <div
                  key={m.key}
                  onMouseEnter={() => setHoveredMonth(m.key)}
                  onMouseLeave={() => setHoveredMonth(null)}
                  className="relative flex flex-col items-center justify-end h-full group"
                >
                  {isHovered && (
                    <div className="absolute -top-2 z-10 bg-slate-900 text-white text-[11px] rounded-md px-2.5 py-1.5 whitespace-nowrap pointer-events-none">
                      <p className="font-medium">{m.label} ({m.bookings} trips)</p>
                      <p className="font-mono">Fare: {money(m.totalFare)}</p>
                      <p className="font-mono text-emerald-300">Paid: {money(m.totalCollected)}</p>
                    </div>
                  )}
                  <div className="flex items-end gap-1.5 h-40">
                    <div
                      style={{ height: `${m.totalFare > 0 ? fareHeight : 2}px` }}
                      className="w-5 sm:w-6 bg-slate-900 rounded-t transition-all"
                    />
                    <div
                      style={{ height: `${m.totalCollected > 0 ? paidHeight : 2}px` }}
                      className="w-5 sm:w-6 bg-emerald-600 rounded-t transition-all"
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-6 gap-3 pt-2">
            {data.monthlyRevenue.map((m) => (
              <div key={m.key} className="text-center">
                <p className="text-xs font-medium text-slate-600">{m.label}</p>
                <p className="text-[11px] font-mono text-slate-400 tabular-nums">{m.bookings} trips</p>
              </div>
            ))}
          </div>
        </div>

        {/* Paid vs Pending Breakdown */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 mb-1">
              Paid vs. Pending Mix
            </h2>
            <p className="text-xs text-slate-500 mb-6">Distribution across active bookings</p>

            {/* Clean horizontal stacked bar */}
            <div className="w-full h-4 bg-slate-100 rounded-md overflow-hidden flex mb-6">
              {paidPct > 0 && (
                <div style={{ width: `${paidPct}%` }} className="bg-emerald-600 h-full" />
              )}
              {partialPct > 0 && (
                <div style={{ width: `${partialPct}%` }} className="bg-amber-500 h-full" />
              )}
              {unpaidPct > 0 && (
                <div style={{ width: `${unpaidPct}%` }} className="bg-red-600 h-full" />
              )}
            </div>

            <div className="space-y-3.5 text-sm">
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <span className="text-slate-700 font-medium">Fully Paid</span>
                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                  {data.statusCounts.fullyPaid} ({Math.round(paidPct)}%)
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <span className="text-slate-700 font-medium">Partially Paid</span>
                <span className="font-mono font-semibold text-amber-700 tabular-nums">
                  {data.statusCounts.partiallyPaid} ({Math.round(partialPct)}%)
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-700 font-medium">Unpaid</span>
                <span className="font-mono font-semibold text-red-700 tabular-nums">
                  {data.statusCounts.unpaid} ({Math.round(unpaidPct)}%)
                </span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 mt-4 flex items-center justify-between text-xs">
            <span className="text-slate-500">Collection Ratio</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {data.totals.totalFare > 0
                ? `${Math.round((data.totals.totalReceived / data.totals.totalFare) * 100)}%`
                : '0%'}
            </span>
          </div>
        </div>
      </div>

      {/* Recent Bookings Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">Recent Bookings</h2>
            <p className="text-xs text-slate-500">Latest trip arrangements and payment status</p>
          </div>
          <button
            type="button"
            onClick={onNavigateBookings}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 whitespace-nowrap"
          >
            <span>Open Full Data Sheet</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {data.recentBookings.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600 mb-4">
              No vehicle bookings have been recorded yet.
            </p>
            <button
              type="button"
              onClick={onOpenNewBooking}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record First Booking</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Booking ID</th>
                  <th className="py-3 px-4">Vehicle</th>
                  <th className="py-3 px-4">Owner</th>
                  <th className="py-3 px-4">Route</th>
                  <th className="py-3 px-4 text-right">Total Fare</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {data.recentBookings.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => onOpenBookingDetail(b.id)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {b.bookingNo}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-mono text-xs font-medium text-slate-900">
                        {b.vehicleNumber}
                      </span>
                      <span className="text-xs text-slate-400 ml-1.5">· {b.vehicleTypeName}</span>
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{b.ownerName}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {b.fromLocation} → {b.toLocation}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                      {money(b.totalFare)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {money(b.balanceAmount)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <PaymentStatusLabel status={b.paymentStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
