import { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  apiDownloadBlob,
  apiRequest,
  type ReportResponse,
  type VehicleType,
} from '../services/api.ts';
import { formatCurrency } from '../utils/calculations.ts';

type ReportTab = 'daily' | 'monthly' | 'by-vehicle' | 'by-owner' | 'pending-balance';

const TABS: Array<{ id: ReportTab; label: string }> = [
  { id: 'daily', label: 'Daily' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'by-vehicle', label: 'By Vehicle' },
  { id: 'by-owner', label: 'By Owner' },
  { id: 'pending-balance', label: 'Pending Balance' },
];

export function ReportsView() {
  const { settings } = useAuth();
  const [activeTab, setActiveTab] = useState<ReportTab>('daily');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [vehicleTypeId, setVehicleTypeId] = useState('');
  const [search, setSearch] = useState('');

  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ vehicleTypes: VehicleType[] }>('/api/vehicle-types')
      .then((res) => setVehicleTypes(res.vehicleTypes))
      .catch(() => {});
  }, []);

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    params.set('type', activeTab);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (vehicleTypeId) params.set('vehicleTypeId', vehicleTypeId);
    if (search.trim()) params.set('search', search.trim());
    return params.toString();
  }, [activeTab, dateFrom, dateTo, vehicleTypeId, search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiRequest<ReportResponse>(`/api/reports/summary?${buildQueryString()}`)
      .then((res) => {
        if (active) setReport(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load report.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [buildQueryString]);

  const handleExport = async (kind: 'excel' | 'pdf') => {
    setExporting(kind);
    setError(null);
    try {
      const ext = kind === 'excel' ? 'xlsx' : 'pdf';
      await apiDownloadBlob(
        `/api/reports/export/${kind}?${buildQueryString()}`,
        `vsm-${activeTab}-report.${ext}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(null);
    }
  };

  const money = (v: number | string) => formatCurrency(v, settings);

  return (
    <div className="space-y-5">
      {/* Report Type Segmented Bar + Export Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handleExport('excel')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>{exporting === 'excel' ? 'Exporting...' : 'Export Excel'}</span>
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => void handleExport('pdf')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting === 'pdf' ? 'Exporting...' : 'Export PDF'}</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter vehicle, owner, mobile..."
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
        />
        <select
          value={vehicleTypeId}
          onChange={(e) => setVehicleTypeId(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Vehicle Types</option>
          {vehicleTypes.map((vt) => (
            <option key={vt.id} value={vt.id}>
              {vt.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
        />
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Totals Strip */}
      {report && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Bookings in Scope</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
              {report.totals.bookingsCount}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Total Fare</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
              {money(report.totals.totalFare)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Total Paid</p>
            <p className="font-mono text-xl font-bold text-emerald-700 tabular-nums mt-1">
              {money(report.totals.totalPaid)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Pending Balance</p>
            <p className="font-mono text-xl font-bold text-red-700 tabular-nums mt-1">
              {money(report.totals.balanceAmount)}
            </p>
          </div>
        </div>
      )}

      {/* Report Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-slate-900">
            {report?.title ?? 'Report'}
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                {report?.columns.map((c) => (
                  <th
                    key={c.key}
                    className={`py-3 px-4 whitespace-nowrap ${
                      c.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={report?.columns.length ?? 5} className="p-8 text-center text-slate-400">
                    Generating report...
                  </td>
                </tr>
              ) : !report || report.rows.length === 0 ? (
                <tr>
                  <td colSpan={report?.columns.length ?? 5} className="p-10 text-center text-slate-500">
                    No matching records for this report.
                  </td>
                </tr>
              ) : (
                report.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {report.columns.map((c) => {
                      const val = row[c.key];
                      return (
                        <td
                          key={c.key}
                          className={`py-3 px-4 whitespace-nowrap ${
                            c.align === 'right' ? 'text-right font-mono tabular-nums' : ''
                          } ${c.isCurrency ? 'font-medium text-slate-900' : 'text-slate-700'}`}
                        >
                          {c.isCurrency && typeof val === 'number' ? money(val) : String(val ?? '')}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
