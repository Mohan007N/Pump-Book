import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  Users,
  Receipt,
  CreditCard,
  RotateCcw,
  Wallet,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ShieldCheck,
  Bell,
  UserCheck,
  KeyRound,
  Eye,
  X,
  IndianRupee,
  Building2,
} from 'lucide-react';
import { api } from '../../services/api';
import {
  Booking,
  NotificationItem,
  PumpStation,
  SettlementRecord,
  SuperAdminVerificationSummary,
} from '../../types';

const formatCurrency = (amount?: number | null) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(amount || 0));

const formatDateTime = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const PaginationControls: React.FC<{
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (next: number) => void;
}> = ({ total, page, pageSize, onPageChange }) => {
  if (total <= pageSize) return null;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, total);

  return (
    <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 bg-slate-50/60">
      <span>
        Showing {start}–{end} of {total}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          disabled={safePage <= 1}
          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer"
        >
          Prev
        </button>
        <span className="px-2 font-semibold text-slate-700">
          Page {safePage} / {totalPages}
        </span>
        <button
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          disabled={safePage >= totalPages}
          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold cursor-pointer"
        >
          Next
        </button>
      </div>
    </div>
  );
};

// ──────────────────────────────────────────────────────────────
// 1. Platform Overview & Real Analytics Panel
// ──────────────────────────────────────────────────────────────
export const AdminOverviewPanel: React.FC<{
  summary: SuperAdminVerificationSummary | null;
  stations: PumpStation[];
  onNavigateTab: (tab: string) => void;
}> = ({ summary, stations, onNavigateTab }) => {
  const [metrics, setMetrics] = useState<any>(null);
  const [health, setHealth] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mRes, hRes] = await Promise.all([
        api.getAdminMetrics(),
        api.getHealth().catch(() => null),
      ]);
      setMetrics(mRes);
      setHealth(hRes);
    } catch (err: any) {
      setError(err.message || 'Failed to load platform analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const cityBreakdown = Object.entries(
    stations.reduce<Record<string, number>>((acc, s) => {
      const c = s.city || 'Unassigned';
      acc[c] = (acc[c] || 0) + 1;
      return acc;
    }, {})
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const platform = metrics?.platform || {};
  const bookingStats: Record<string, number> = metrics?.bookings || {};
  const paymentStats: Record<string, number> = metrics?.payments || {};
  const refundStats: Record<string, number> = metrics?.refunds || {};
  const userStats: Record<string, number> = metrics?.users || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">Platform Telemetry & Overview</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live database aggregations across stations, bookings, payments, refunds, and users.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {health && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              API {health.status || 'healthy'}
            </span>
          )}
          <button
            onClick={loadOverview}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Gross Booking Volume</span>
            <IndianRupee className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {loading ? '—' : formatCurrency(platform.totalGMV)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Avg Order: {loading ? '—' : formatCurrency(metrics?.averageOrderValue)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Total Bookings</span>
            <Receipt className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {loading ? '—' : platform.totalBookings ?? 0}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Confirmed: {bookingStats.CONFIRMED || 0} • Completed: {bookingStats.COMPLETED || 0}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Partner Stations</span>
            <Building2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {loading ? '—' : platform.totalPumps ?? stations.length}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Approved: {summary?.activePartnerStations ?? metrics?.pumps?.APPROVED ?? 0} • Pending Queue: {(summary?.pendingReview ?? 0) + (summary?.underReview ?? 0)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Users & Staff</span>
            <Users className="w-4 h-4 text-purple-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {loading ? '—' : platform.totalUsers ?? 0}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Customers: {userStats.customer || 0} • Owners: {userStats.owner || 0} • Staff: {platform.totalStaff ?? 0}
          </p>
        </div>
      </div>

      {/* Verification + Financials + City Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Verification Pipeline</h3>
            <button
              onClick={() => onNavigateTab('new_registrations')}
              className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
            >
              Open Queue →
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <button
              onClick={() => onNavigateTab('new_registrations')}
              className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-left hover:bg-amber-100/70 cursor-pointer"
            >
              <div className="text-amber-700 font-semibold">Pending Review</div>
              <div className="text-lg font-extrabold text-amber-900 mt-0.5">{summary?.pendingReview ?? 0}</div>
            </button>
            <button
              onClick={() => onNavigateTab('existing_claims')}
              className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-left hover:bg-indigo-100/70 cursor-pointer"
            >
              <div className="text-indigo-700 font-semibold">Under Review</div>
              <div className="text-lg font-extrabold text-indigo-900 mt-0.5">{summary?.underReview ?? 0}</div>
            </button>
            <button
              onClick={() => onNavigateTab('approved_stations')}
              className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-left hover:bg-emerald-100/70 cursor-pointer"
            >
              <div className="text-emerald-700 font-semibold">Approved Live</div>
              <div className="text-lg font-extrabold text-emerald-900 mt-0.5">{summary?.activePartnerStations ?? 0}</div>
            </button>
            <button
              onClick={() => onNavigateTab('suspended_stations')}
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-left hover:bg-rose-100/70 cursor-pointer"
            >
              <div className="text-rose-700 font-semibold">Suspended</div>
              <div className="text-lg font-extrabold text-rose-900 mt-0.5">{summary?.suspendedStations ?? 0}</div>
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Payments & Settlements</h3>
            <button
              onClick={() => onNavigateTab('bookings_payments')}
              className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
            >
              Inspect Ledger →
            </button>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Platform Fee Revenue</span>
              <span className="font-bold text-slate-900">{formatCurrency(platform.platformRevenue)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Settlement Batches</span>
              <span className="font-bold text-slate-900">{platform.totalSettlements ?? 0}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-100">
              <span className="text-slate-600">Paid Transactions</span>
              <span className="font-bold text-emerald-700">{paymentStats.PAID || 0}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-600">Refunds (Completed / Pending / Failed)</span>
              <span className="font-bold text-slate-900">
                {refundStats.REFUNDED || 0} / {refundStats.REFUND_PENDING || 0} / {refundStats.REFUND_FAILED || 0}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Station Footprint by City</h3>
          {cityBreakdown.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No stations loaded yet.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {cityBreakdown.map(([city, count]) => {
                const pct = stations.length > 0 ? Math.round((count / stations.length) * 100) : 0;
                return (
                  <div key={city}>
                    <div className="flex justify-between font-medium text-slate-700 mb-1">
                      <span>{city}</span>
                      <span className="font-bold">{count} ({pct}%)</span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-600 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ──────────────────────────────────────────────────────────────
// 2. Users, Owners & Staff Directory Panel
// ──────────────────────────────────────────────────────────────
export const AdminUsersStaffPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<'users' | 'staff'>('users');
  const [users, setUsers] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);
  const [confirmUser, setConfirmUser] = useState<any | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const pageSize = 12;

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, sRes] = await Promise.all([api.getAdminUsers(), api.getAdminStaff()]);
      setUsers(uRes);
      setStaff(sRes);
    } catch (err: any) {
      setError(err.message || 'Failed to load user directory');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleUserStatus = async () => {
    if (!confirmUser) return;
    setUpdatingId(confirmUser.id);
    setError(null);
    setSuccess(null);
    try {
      const nextActive = !confirmUser.isActive;
      const updated = await api.updateAdminUserStatus(confirmUser.id, nextActive);
      setUsers((prev) => prev.map((u) => (u.id === confirmUser.id ? updated : u)));
      setSuccess(`Account ${updated.name} ${nextActive ? 'activated' : 'deactivated'}.`);
      setConfirmUser(null);
    } catch (err: any) {
      setError(err.message || 'Failed to update account status');
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    if (roleFilter && (u.role || '').toLowerCase() !== roleFilter) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      (u.name || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.phone || '').toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q)
    );
  });

  const filteredStaff = staff.filter((s) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      (s.name || '').toLowerCase().includes(q) ||
      (s.phone || '').toLowerCase().includes(q) ||
      (s.pumpName || '').toLowerCase().includes(q) ||
      (s.email || '').toLowerCase().includes(q)
    );
  });

  const activeList = subTab === 'users' ? filteredUsers : filteredStaff;
  const totalPages = Math.max(1, Math.ceil(activeList.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = activeList.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl w-fit">
          <button
            onClick={() => {
              setSubTab('users');
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              subTab === 'users' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            Platform Accounts ({users.length})
          </button>
          <button
            onClick={() => {
              setSubTab('staff');
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              subTab === 'staff' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            Forecourt Staff ({staff.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={subTab === 'users' ? 'Search name, email, phone...' : 'Search attendant or station...'}
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:outline-none focus:border-indigo-500 w-56"
            />
          </div>
          {subTab === 'users' && (
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 font-semibold text-slate-700"
            >
              <option value="">All Roles</option>
              <option value="customer">Customer</option>
              <option value="owner">Owner</option>
              <option value="attendant">Attendant</option>
              <option value="super_admin">Super Admin</option>
            </select>
          )}
          <button
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {success && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center justify-between">
          <span>{success}</span>
          <button onClick={() => setSuccess(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          {subTab === 'users' ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Last Login</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">Loading platform accounts...</td></tr>
                ) : pageItems.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">No users match your filter.</td></tr>
                ) : (
                  pageItems.map((u) => {
                    const isSuperAdmin = (u.role || '').toLowerCase() === 'super_admin';
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{u.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono">{u.username ? `@${u.username}` : u.id}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-700">{u.email || '—'}</div>
                          <div className="text-[11px] text-slate-500">{u.phone || '—'}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                            {u.role}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.isActive ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}>
                            {u.isActive ? 'ACTIVE' : 'DEACTIVATED'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-500">{formatDateTime(u.lastLoginAt)}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => setConfirmUser(u)}
                            disabled={isSuperAdmin || updatingId === u.id}
                            title={isSuperAdmin ? 'Protected super_admin account' : 'Toggle account active status'}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer disabled:opacity-40 ${
                              u.isActive
                                ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            }`}
                          >
                            {u.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="py-3 px-4">Staff Member</th>
                  <th className="py-3 px-4">Station</th>
                  <th className="py-3 px-4">Role & Shift</th>
                  <th className="py-3 px-4">Assigned Bay / Dispenser</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={5} className="py-10 text-center text-slate-400">Loading forecourt staff...</td></tr>
                ) : pageItems.length === 0 ? (
                  <tr><td colSpan={5} className="py-10 text-center text-slate-400">No staff members found.</td></tr>
                ) : (
                  pageItems.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{s.name}</div>
                        <div className="text-[11px] text-slate-500">{s.phone || s.email || s.id}</div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-700">{s.pumpName || s.pumpId}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{s.role}</div>
                        <div className="text-[11px] text-slate-400">{s.shift || 'Standard Shift'}</div>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-700">
                        {s.assignedDispenser || 'All Bays'}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          s.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
        <PaginationControls total={activeList.length} page={safePage} pageSize={pageSize} onPageChange={setPage} />
      </div>

      {confirmUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              {confirmUser.isActive ? 'Deactivate Account' : 'Activate Account'}
            </h3>
            <p className="text-xs text-slate-600">
              Are you sure you want to {confirmUser.isActive ? 'deactivate' : 'reactivate'} <strong>{confirmUser.name}</strong> ({confirmUser.role})?
              {confirmUser.isActive && ' Active tokens will immediately be rejected on protected requests.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmUser(null)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleToggleUserStatus}
                disabled={updatingId === confirmUser.id}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold text-white cursor-pointer ${
                  confirmUser.isActive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {updatingId === confirmUser.id ? 'Updating...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ──────────────────────────────────────────────────────────────
// 3. Bookings, Payments, Refunds & Settlements Panel
// ──────────────────────────────────────────────────────────────
export const AdminBookingsPaymentsPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<'bookings' | 'payments' | 'refunds' | 'settlements'>('bookings');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [refunds, setRefunds] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [refundReason, setRefundReason] = useState('Admin initiated refund');
  const [isRefunding, setIsRefunding] = useState(false);
  const pageSize = 12;

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [bRes, pRes, rRes, sRes] = await Promise.all([
        api.getBookings(),
        api.getAdminPayments(),
        api.getAdminRefunds(),
        api.getSettlements(),
      ]);
      setBookings(bRes);
      setPayments(pRes);
      setRefunds(rRes);
      setSettlements(sRes);
    } catch (err: any) {
      setError(err.message || 'Failed to load financial records');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAdminRefund = async () => {
    if (!selectedBooking) return;
    setIsRefunding(true);
    setError(null);
    setSuccess(null);
    try {
      await api.refundPayment({
        bookingId: selectedBooking.id,
        reason: refundReason || 'Admin initiated refund',
      });
      setSuccess(`Refund processed/queued for booking ${selectedBooking.id}.`);
      setSelectedBooking(null);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to process refund');
    } finally {
      setIsRefunding(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredBookings = bookings.filter((b) => {
    if (statusFilter && b.bookingStatus !== statusFilter) return false;
    if (!q) return true;
    return (
      b.id.toLowerCase().includes(q) ||
      (b.customerName || '').toLowerCase().includes(q) ||
      (b.pumpName || '').toLowerCase().includes(q) ||
      (b.vehicleNumber || '').toLowerCase().includes(q) ||
      (b.razorpayOrderId || '').toLowerCase().includes(q)
    );
  });

  const filteredPayments = payments.filter((p) => {
    if (statusFilter && p.status !== statusFilter) return false;
    if (!q) return true;
    return (
      (p.bookingId || '').toLowerCase().includes(q) ||
      (p.razorpayOrderId || '').toLowerCase().includes(q) ||
      (p.razorpayPaymentId || '').toLowerCase().includes(q)
    );
  });

  const filteredRefunds = refunds.filter((r) => {
    if (statusFilter && r.status !== statusFilter) return false;
    if (!q) return true;
    return (
      (r.bookingId || '').toLowerCase().includes(q) ||
      (r.gatewayRefundId || '').toLowerCase().includes(q) ||
      (r.idempotencyKey || '').toLowerCase().includes(q)
    );
  });

  const filteredSettlements = settlements.filter((s) => {
    if (statusFilter && s.status !== statusFilter) return false;
    if (!q) return true;
    return (
      s.id.toLowerCase().includes(q) ||
      (s.pumpName || '').toLowerCase().includes(q) ||
      (s.payoutUtr || '').toLowerCase().includes(q)
    );
  });

  const listMap = {
    bookings: filteredBookings,
    payments: filteredPayments,
    refunds: filteredRefunds,
    settlements: filteredSettlements,
  };
  const currentList = listMap[subTab];
  const totalPages = Math.max(1, Math.ceil(currentList.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = currentList.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit">
          {[
            { id: 'bookings', label: `Bookings (${bookings.length})`, icon: Receipt },
            { id: 'payments', label: `Payments (${payments.length})`, icon: CreditCard },
            { id: 'refunds', label: `Refunds (${refunds.length})`, icon: RotateCcw },
            { id: 'settlements', label: `Settlements (${settlements.length})`, icon: Wallet },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setSubTab(tab.id as any);
                  setStatusFilter('');
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  subTab === tab.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search ID, station, order, customer..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 w-56"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 font-semibold text-slate-700"
          >
            <option value="">All Statuses</option>
            {subTab === 'bookings' && (
              <>
                <option value="AWAITING_PAYMENT">AWAITING_PAYMENT</option>
                <option value="CONFIRMED">CONFIRMED</option>
                <option value="COMPLETED">COMPLETED</option>
                <option value="CANCELLED">CANCELLED</option>
                <option value="REFUND_PENDING">REFUND_PENDING</option>
                <option value="REFUNDED">REFUNDED</option>
              </>
            )}
            {subTab === 'payments' && (
              <>
                <option value="CREATED">CREATED</option>
                <option value="PAID">PAID</option>
                <option value="FAILED">FAILED</option>
                <option value="REFUNDED">REFUNDED</option>
              </>
            )}
            {subTab === 'refunds' && (
              <>
                <option value="REFUND_PENDING">REFUND_PENDING</option>
                <option value="REFUND_PROCESSING">REFUND_PROCESSING</option>
                <option value="REFUNDED">REFUNDED</option>
                <option value="REFUND_FAILED">REFUND_FAILED</option>
              </>
            )}
            {subTab === 'settlements' && (
              <>
                <option value="PENDING">PENDING</option>
                <option value="PROCESSING">PROCESSING</option>
                <option value="SETTLED">SETTLED</option>
              </>
            )}
          </select>
          <button
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {success && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center justify-between">
          <span>{success}</span>
          <button onClick={() => setSuccess(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          {subTab === 'bookings' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="py-3 px-4">Booking</th>
                  <th className="py-3 px-4">Customer & Vehicle</th>
                  <th className="py-3 px-4">Station & Slot</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">Loading bookings...</td></tr>
                ) : pageItems.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">No bookings match your filters.</td></tr>
                ) : (
                  (pageItems as Booking[]).map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-slate-900">{b.id}</div>
                        <div className="text-[11px] text-slate-400">{formatDateTime(b.createdAt)}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{b.customerName}</div>
                        <div className="text-[11px] text-slate-500">{b.vehicleNumber} • {b.fuelType}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{b.pumpName}</div>
                        <div className="text-[11px] text-slate-500">{b.date} • {b.timeSlot}</div>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">{formatCurrency(b.totalPaid)}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-[11px] text-indigo-700">{b.bookingStatus}</div>
                        <div className="text-[10px] text-slate-500">Pay: {b.paymentStatus}</div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => setSelectedBooking(b)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" /> Details
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {subTab === 'payments' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="py-3 px-4">Transaction</th>
                  <th className="py-3 px-4">Booking ID</th>
                  <th className="py-3 px-4">Gateway Refs</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">Loading payment records...</td></tr>
                ) : pageItems.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">No payment records found.</td></tr>
                ) : (
                  pageItems.map((p: any) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-[11px] font-bold text-slate-800">{p.id}</td>
                      <td className="py-3 px-4 font-mono text-indigo-700 font-semibold">{p.bookingId}</td>
                      <td className="py-3 px-4 text-[11px] text-slate-600">
                        <div>Order: {p.razorpayOrderId || '—'}</div>
                        <div>Pay: {p.razorpayPaymentId || '—'}</div>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">{formatCurrency(p.amount)}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">{p.status}</span>
                        {p.errorDescription && (
                          <div className="text-[10px] text-rose-600 mt-0.5 truncate max-w-[180px]">{p.errorDescription}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-500">{formatDateTime(p.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {subTab === 'refunds' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="py-3 px-4">Refund Op</th>
                  <th className="py-3 px-4">Booking ID</th>
                  <th className="py-3 px-4">Gateway Refund ID</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status & Error</th>
                  <th className="py-3 px-4">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">Loading refund operations...</td></tr>
                ) : pageItems.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">No refund operations recorded.</td></tr>
                ) : (
                  pageItems.map((r: any) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-mono text-[11px] font-bold text-slate-800">{r.id}</div>
                        <div className="text-[10px] text-slate-400">Attempts: {r.attempts ?? 0}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-indigo-700 font-semibold">{r.bookingId}</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600">{r.gatewayRefundId || '—'}</td>
                      <td className="py-3 px-4 font-bold text-slate-900">{formatCurrency(r.amount)}</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          r.status === 'REFUNDED'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : r.status === 'REFUND_FAILED'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}>
                          {r.status}
                        </span>
                        {r.errorMessage && <div className="text-[10px] text-rose-600 mt-0.5 max-w-[200px] truncate">{r.errorMessage}</div>}
                      </td>
                      <td className="py-3 px-4 text-slate-500">{formatDateTime(r.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {subTab === 'settlements' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                <tr>
                  <th className="py-3 px-4">Batch ID & Date</th>
                  <th className="py-3 px-4">Station</th>
                  <th className="py-3 px-4">Orders</th>
                  <th className="py-3 px-4">Gross / Fee / Net</th>
                  <th className="py-3 px-4">Status & UTR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={5} className="py-10 text-center text-slate-400">Loading settlements...</td></tr>
                ) : pageItems.length === 0 ? (
                  <tr><td colSpan={5} className="py-10 text-center text-slate-400">No settlement records found.</td></tr>
                ) : (
                  (pageItems as SettlementRecord[]).map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-slate-900">{s.id}</div>
                        <div className="text-[11px] text-slate-400">{s.date}</div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800">{s.pumpName}</td>
                      <td className="py-3 px-4 font-bold">{s.totalOrders}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{formatCurrency(s.netPayout)}</div>
                        <div className="text-[10px] text-slate-500">
                          Gross {formatCurrency(s.grossAmount)} • Fee {formatCurrency(s.platformFee)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">{s.status}</span>
                        {s.payoutUtr && <div className="text-[10px] font-mono text-slate-500 mt-0.5">UTR: {s.payoutUtr}</div>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
        <PaginationControls total={currentList.length} page={safePage} pageSize={pageSize} onPageChange={setPage} />
      </div>

      {selectedBooking && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Booking {selectedBooking.id}</h3>
                <p className="text-[11px] text-slate-500">{selectedBooking.pumpName}</p>
              </div>
              <button onClick={() => setSelectedBooking(null)} className="cursor-pointer text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><span className="text-slate-400">Customer:</span> <strong className="text-slate-800">{selectedBooking.customerName}</strong></div>
              <div><span className="text-slate-400">Vehicle:</span> <strong className="text-slate-800">{selectedBooking.vehicleNumber}</strong></div>
              <div><span className="text-slate-400">Booking Status:</span> <strong className="text-indigo-700">{selectedBooking.bookingStatus}</strong></div>
              <div><span className="text-slate-400">Payment Status:</span> <strong className="text-slate-800">{selectedBooking.paymentStatus}</strong></div>
              <div><span className="text-slate-400">Total Paid:</span> <strong className="text-slate-900">{formatCurrency(selectedBooking.totalPaid)}</strong></div>
              <div><span className="text-slate-400">Razorpay Order:</span> <span className="font-mono">{selectedBooking.razorpayOrderId || '—'}</span></div>
            </div>
            {selectedBooking.paymentStatus === 'PAID' && selectedBooking.bookingStatus !== 'REFUNDED' && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <label className="block text-[11px] font-bold text-slate-700">Admin Refund Reason</label>
                <input
                  type="text"
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl"
                />
                <button
                  onClick={handleAdminRefund}
                  disabled={isRefunding}
                  className="w-full py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {isRefunding ? 'Processing Refund...' : 'Trigger Full Refund'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ──────────────────────────────────────────────────────────────
// 4. Notifications & Admin Profile Panel
// ──────────────────────────────────────────────────────────────
export const AdminNotificationsProfilePanel: React.FC = () => {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [profile, setProfile] = useState<any>(null);
  const [nameInput, setNameInput] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [changingPwd, setChangingPwd] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [nRes, pRes] = await Promise.all([
        api.getNotifications(),
        api.getProfile().catch(() => null),
      ]);
      setNotifications(nRes);
      if (pRes) {
        setProfile(pRes);
        setNameInput(pRes.name || '');
      }
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err.message || 'Failed to load profile & alerts' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleMarkRead = async (id: string) => {
    try {
      await api.markNotificationRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err.message || 'Failed to mark read' });
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setFeedback({ type: 'success', msg: 'All notifications marked as read.' });
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err.message || 'Failed to mark notifications as read' });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setFeedback(null);
    try {
      const updated = await api.updateProfile({ name: nameInput });
      setProfile(updated);
      setFeedback({ type: 'success', msg: 'Administrator display name updated.' });
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err.message || 'Failed to update profile' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setFeedback({ type: 'error', msg: 'New password must be at least 6 characters.' });
      return;
    }
    setChangingPwd(true);
    setFeedback(null);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setFeedback({ type: 'success', msg: 'Password updated cleanly.' });
    } catch (err: any) {
      setFeedback({ type: 'error', msg: err.message || 'Password change failed' });
    } finally {
      setChangingPwd(false);
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{feedback.msg}</span>
          <button onClick={() => setFeedback(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Notifications */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">System Notifications ({notifications.length})</h3>
            </div>
            {notifications.some((n) => !n.read) && (
              <button
                onClick={handleMarkAllRead}
                className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>
          {loading ? (
            <p className="text-xs text-slate-400 py-8 text-center">Loading notifications...</p>
          ) : notifications.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No notifications yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-3 rounded-xl border text-xs ${
                    n.read ? 'bg-slate-50 border-slate-200/70 text-slate-600' : 'bg-indigo-50/50 border-indigo-200 text-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold">{n.title}</div>
                    {!n.read && (
                      <button
                        onClick={() => handleMarkRead(n.id)}
                        className="text-[11px] font-bold text-indigo-600 hover:underline shrink-0 cursor-pointer"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-slate-600">{n.message}</p>
                  <div className="mt-1.5 text-[10px] text-slate-400">{formatDateTime(n.timestamp)}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Profile & Password */}
        <div className="space-y-4">
          <form onSubmit={handleSaveProfile} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <UserCheck className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Administrator Profile</h3>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block">Role</span>
                <strong className="text-slate-900 uppercase">{profile?.role || 'super_admin'}</strong>
              </div>
              <div>
                <span className="text-slate-400 block">Email / ID</span>
                <strong className="text-slate-900">{profile?.email || profile?.username || '—'}</strong>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Display Name</label>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              />
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </form>

          <form onSubmit={handleChangePassword} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <KeyRound className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Change Password</h3>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Current Password</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">New Password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
              />
            </div>
            <button
              type="submit"
              disabled={changingPwd}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {changingPwd ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
