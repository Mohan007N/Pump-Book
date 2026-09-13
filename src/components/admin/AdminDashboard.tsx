import React from 'react';
import {
  Shield,
  Building2,
  Users,
  Ticket,
  TrendingUp,
  DollarSign,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Search,
  Filter,
  Eye,
  Check,
  X
} from 'lucide-react';
import { PumpStation, Booking } from '../../types';
import { storageService } from '../../services/storage';
import { StatusBadge } from '../common/StatusBadge';
import { Button } from '../common/Button';

export const AdminDashboard: React.FC = () => {
  const [activeTab, setActiveTab] = React.useState<'overview' | 'approvals' | 'pumps' | 'bookings' | 'analytics'>('overview');
  const [pumps, setPumps] = React.useState<PumpStation[]>([]);
  const [bookings, setBookings] = React.useState<Booking[]>([]);
  const [searchQuery, setSearchQuery] = React.useState('');

  React.useEffect(() => {
    const load = () => {
      setPumps(storageService.getPumps());
      setBookings(storageService.getBookings());
    };
    load();
    return storageService.subscribe(load);
  }, []);

  const pendingPumps = pumps.filter(p => p.approvalStatus === 'PENDING');
  const activePumps = pumps.filter(p => p.approvalStatus === 'APPROVED');

  const todayGMV = bookings.reduce((sum, b) => sum + (b.actualAmount || b.estimatedAmount), 0);
  const platformRevenue = Math.round(todayGMV * 0.02 + bookings.length * 15);

  const handleApprove = (id: string) => {
    storageService.approvePump(id);
  };

  const handleReject = (id: string) => {
    storageService.rejectPump(id);
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col md:flex-row text-slate-100">
      {/* Admin Sidebar */}
      <aside className="w-full md:w-64 bg-slate-900 border-r border-slate-800 p-4 shrink-0 flex flex-col justify-between">
        <div className="space-y-6">
          <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center font-bold">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-purple-400 block">Root Admin</span>
              <h2 className="text-xs font-bold text-white">FuelSlot HQ</h2>
            </div>
          </div>

          <nav className="space-y-1">
            {[
              { id: 'overview', label: 'Platform Overview', icon: <TrendingUp className="w-4 h-4" /> },
              {
                id: 'approvals',
                label: 'Pump Approvals',
                icon: <Clock className="w-4 h-4" />,
                badge: pendingPumps.length > 0 ? pendingPumps.length : undefined,
              },
              { id: 'pumps', label: 'Partner Stations', icon: <Building2 className="w-4 h-4" /> },
              { id: 'bookings', label: 'All Bookings & GMV', icon: <Ticket className="w-4 h-4" /> },
              { id: 'analytics', label: 'Platform Analytics', icon: <DollarSign className="w-4 h-4" /> },
            ].map(item => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id as any)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                  activeTab === item.id
                    ? 'bg-purple-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center gap-3">
                  {item.icon}
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span className="bg-amber-400 text-slate-950 font-extrabold text-[10px] px-1.5 py-0.2 rounded-full">
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="pt-4 border-t border-slate-800 text-xs text-slate-400">
          <div>Network Status: <strong className="text-emerald-400">100% Operational</strong></div>
          <div className="text-[10px] text-slate-500">v2.4 Production Gateway</div>
        </div>
      </aside>

      {/* Main Admin Area */}
      <main className="flex-1 p-4 sm:p-6 overflow-y-auto max-w-6xl space-y-6 pb-24">
        {/* TAB: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-extrabold text-white">Platform Command Center</h1>
              <p className="text-xs text-slate-400">State-wide fuel booking metrics and partner performance</p>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[10px] uppercase font-bold text-slate-400">Total Registered Pumps</span>
                <div className="text-2xl font-extrabold text-white font-mono-nums mt-1">{pumps.length} Stations</div>
                <div className="text-xs text-emerald-400 font-semibold mt-1">{activePumps.length} Active in Network</div>
              </div>

              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[10px] uppercase font-bold text-amber-400">Pending Station Reviews</span>
                <div className="text-2xl font-extrabold text-amber-400 font-mono-nums mt-1">{pendingPumps.length}</div>
                <div className="text-xs text-slate-400 mt-1">Requires KYC verification</div>
              </div>

              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[10px] uppercase font-bold text-sky-400">Today's Total GMV</span>
                <div className="text-2xl font-extrabold text-white font-mono-nums mt-1">₹{todayGMV}</div>
                <div className="text-xs text-slate-400 mt-1">{bookings.length} reservations today</div>
              </div>

              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[10px] uppercase font-bold text-purple-400">Platform Revenue</span>
                <div className="text-2xl font-extrabold text-purple-400 font-mono-nums mt-1">₹{platformRevenue}</div>
                <div className="text-xs text-slate-400 mt-1">2% Take-rate + Convenience Fees</div>
              </div>

              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[10px] uppercase font-bold text-emerald-400">Avg Queue Avoidance</span>
                <div className="text-2xl font-extrabold text-white font-mono-nums mt-1">9.4 Mins</div>
                <div className="text-xs text-slate-400 mt-1">Saved per vehicle on forecourt</div>
              </div>

              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[10px] uppercase font-bold text-slate-400">Instant Refund Ratio</span>
                <div className="text-2xl font-extrabold text-emerald-400 font-mono-nums mt-1">100%</div>
                <div className="text-xs text-slate-400 mt-1">Automated T+0 refund success</div>
              </div>
            </div>

            {/* Pending Approvals Quick Callout */}
            {pendingPumps.length > 0 && (
              <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-500/40 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                  <div>
                    <h4 className="text-sm font-bold text-white">
                      {pendingPumps.length} Petrol Pump Registration(s) Awaiting Review
                    </h4>
                    <p className="text-xs text-slate-400">Review documents and approve express slot access.</p>
                  </div>
                </div>
                <Button size="sm" onClick={() => setActiveTab('approvals')}>
                  Review Approvals
                </Button>
              </div>
            )}

            {/* Recent Bookings Feed */}
            <div className="surface-card p-5 rounded-2xl border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-white">Live Platform Booking Feed</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono-nums">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 text-[10px] uppercase">
                      <th className="pb-2">Token</th>
                      <th className="pb-2">Station</th>
                      <th className="pb-2">Customer</th>
                      <th className="pb-2">Value</th>
                      <th className="pb-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {bookings.slice(0, 5).map(b => (
                      <tr key={b.id} className="hover:bg-slate-900/50">
                        <td className="py-2.5 font-bold text-sky-400">{b.id}</td>
                        <td className="py-2.5 font-sans text-white">{b.pumpName}</td>
                        <td className="py-2.5 font-sans text-slate-300">{b.customerName} ({b.vehicleNumber})</td>
                        <td className="py-2.5 font-bold text-white">₹{b.actualAmount || b.estimatedAmount}</td>
                        <td className="py-2.5">
                          <StatusBadge status={b.bookingStatus} size="sm" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB: PUMP APPROVALS (SECTION 20 & 21) */}
        {activeTab === 'approvals' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-extrabold text-white">Station Registration Approvals</h1>
              <p className="text-xs text-slate-400">Review onboarding applications from fuel station owners</p>
            </div>

            {pendingPumps.length === 0 ? (
              <div className="surface-card p-8 rounded-2xl text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-2" />
                <h3 className="text-sm font-bold text-white">All Applications Processed</h3>
                <p className="text-xs text-slate-400">No pending pump onboarding requests in the queue.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {pendingPumps.map(pump => (
                  <div key={pump.id} className="surface-card p-5 rounded-2xl border-amber-500/40 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-amber-400 bg-amber-950/60 px-2 py-0.5 rounded border border-amber-800/40">
                            Pending Review
                          </span>
                          <span className="text-xs text-slate-400">{pump.brand} Network</span>
                        </div>
                        <h3 className="text-base font-bold text-white mt-1">{pump.name}</h3>
                        <p className="text-xs text-slate-400">{pump.address}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => handleReject(pump.id)}
                          leftIcon={<X className="w-3.5 h-3.5" />}
                        >
                          Reject
                        </Button>
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => handleApprove(pump.id)}
                          leftIcon={<Check className="w-3.5 h-3.5" />}
                        >
                          Approve Station
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs">
                      <div>
                        <span className="text-slate-500 text-[10px] uppercase font-semibold">Contact</span>
                        <div className="text-slate-200 font-mono-nums mt-0.5">{pump.phone}</div>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] uppercase font-semibold">Fuel Types</span>
                        <div className="text-slate-200 capitalize mt-0.5">{pump.fuels.join(', ')}</div>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] uppercase font-semibold">Operating</span>
                        <div className="text-slate-200 mt-0.5">{pump.openHours}</div>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] uppercase font-semibold">Express Capacity</span>
                        <div className="text-emerald-400 font-bold mt-0.5">14 slots configured</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB: ALL PUMPS */}
        {activeTab === 'pumps' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-extrabold text-white">All Network Fuel Stations</h1>
                <p className="text-xs text-slate-400">{pumps.length} total stations registered</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {pumps.map(pump => (
                <div key={pump.id} className="surface-card p-4 rounded-xl border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={pump.imageUrl}
                      alt={pump.name}
                      className="w-12 h-12 rounded-lg object-cover border border-slate-700 shrink-0"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-white">{pump.name}</h4>
                        <StatusBadge status={pump.approvalStatus} size="sm" />
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{pump.area}, {pump.city}</p>
                      <p className="text-[11px] text-slate-500 font-mono-nums">{pump.availableSlotsCount} slots · {pump.openHours}</p>
                    </div>
                  </div>

                  {pump.approvalStatus === 'PENDING' && (
                    <Button size="sm" variant="success" onClick={() => handleApprove(pump.id)}>
                      Approve
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: ALL BOOKINGS */}
        {activeTab === 'bookings' && (
          <div className="surface-card p-5 rounded-2xl border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Master Booking Ledger</h2>
              <span className="text-xs text-slate-400 font-mono-nums">{bookings.length} records</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono-nums">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 text-[10px] uppercase">
                    <th className="pb-2.5">ID</th>
                    <th className="pb-2.5">Date & Slot</th>
                    <th className="pb-2.5">Station</th>
                    <th className="pb-2.5">Customer & Vehicle</th>
                    <th className="pb-2.5">Amount</th>
                    <th className="pb-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {bookings.map(b => (
                    <tr key={b.id} className="hover:bg-slate-900/50">
                      <td className="py-3 font-bold text-sky-400">{b.id}</td>
                      <td className="py-3 text-slate-300">
                        <div>{b.date}</div>
                        <div className="text-amber-400 text-[11px]">{b.timeSlot}</div>
                      </td>
                      <td className="py-3 font-sans font-medium text-white">{b.pumpName}</td>
                      <td className="py-3">
                        <div className="font-sans text-slate-200">{b.customerName}</div>
                        <div className="text-[11px] text-slate-500 uppercase">{b.vehicleNumber}</div>
                      </td>
                      <td className="py-3 font-bold text-emerald-400 text-sm">
                        ₹{b.actualAmount || b.estimatedAmount}
                      </td>
                      <td className="py-3">
                        <StatusBadge status={b.bookingStatus} size="sm" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
