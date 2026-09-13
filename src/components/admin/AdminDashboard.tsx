import React from 'react';
import {
  Shield,
  Building2,
  Ticket,
  TrendingUp,
  DollarSign,
  CheckCircle2,
  Clock,
  AlertTriangle,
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
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row text-slate-800">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-white border-r border-slate-200 p-5 shrink-0 flex flex-col justify-between">
        <div className="space-y-6">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold">
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Administration</span>
              <h2 className="text-xs font-bold text-slate-900">FuelSlot Console</h2>
            </div>
          </div>

          <nav className="space-y-1">
            {[
              { id: 'overview', label: 'Platform Overview', icon: <TrendingUp className="w-4 h-4" /> },
              {
                id: 'approvals',
                label: 'Station Approvals',
                icon: <Clock className="w-4 h-4" />,
                badge: pendingPumps.length > 0 ? pendingPumps.length : undefined,
              },
              { id: 'pumps', label: 'Partner Stations', icon: <Building2 className="w-4 h-4" /> },
              { id: 'bookings', label: 'Master Transactions', icon: <Ticket className="w-4 h-4" /> },
              { id: 'analytics', label: 'Financial Analytics', icon: <DollarSign className="w-4 h-4" /> },
            ].map(item => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id as any)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-3">
                  {item.icon}
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span className="bg-amber-100 text-amber-800 font-bold text-[10px] px-1.5 py-0.2 rounded-full">
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="pt-4 border-t border-slate-100 text-xs text-slate-500">
          <div>Platform Status: <strong className="text-emerald-700">Healthy</strong></div>
          <div className="text-[11px] text-slate-400">Chennai Region Gateway</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 p-5 sm:p-8 overflow-y-auto max-w-6xl space-y-6 pb-24">
        {/* OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Platform Overview</h1>
              <p className="text-xs text-slate-500">Network-wide forecourt booking metrics</p>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Total Registered Pumps</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">{pumps.length} Stations</div>
                <span className="text-xs text-emerald-700 font-medium mt-1 block">{activePumps.length} Active in Network</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Pending Reviews</span>
                <div className="text-2xl font-bold text-amber-600 font-mono-nums mt-1">{pendingPumps.length}</div>
                <span className="text-xs text-slate-500 mt-1 block">Awaiting compliance verification</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Today's Total GMV</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">₹{todayGMV}</div>
                <span className="text-xs text-slate-500 mt-1 block">{bookings.length} reservations today</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Platform Revenue</span>
                <div className="text-2xl font-bold text-blue-700 font-mono-nums mt-1">₹{platformRevenue}</div>
                <span className="text-xs text-slate-500 mt-1 block">2% take-rate + convenience fees</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Avg Forecourt Turnaround</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">6.2 Mins</div>
                <span className="text-xs text-slate-500 mt-1 block">Per customer vehicle</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Automated Refunds</span>
                <div className="text-2xl font-bold text-emerald-700 font-mono-nums mt-1">100%</div>
                <span className="text-xs text-slate-500 mt-1 block">Instant T+0 refund success</span>
              </div>
            </div>

            {/* Pending Approvals Banner */}
            {pendingPumps.length > 0 && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      {pendingPumps.length} Station Registration Awaiting Approval
                    </h4>
                    <p className="text-xs text-slate-600">Review documents and enable express slot access.</p>
                  </div>
                </div>
                <Button size="sm" onClick={() => setActiveTab('approvals')}>
                  Review
                </Button>
              </div>
            )}

            {/* Recent Transactions */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Live Transaction Feed</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono-nums">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-400 text-[10px] uppercase">
                      <th className="pb-2">ID</th>
                      <th className="pb-2">Station</th>
                      <th className="pb-2">Customer</th>
                      <th className="pb-2">Value</th>
                      <th className="pb-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bookings.slice(0, 5).map(b => (
                      <tr key={b.id} className="hover:bg-slate-50">
                        <td className="py-2.5 font-bold text-blue-700">{b.id}</td>
                        <td className="py-2.5 font-sans text-slate-900">{b.pumpName}</td>
                        <td className="py-2.5 font-sans text-slate-600">{b.customerName} ({b.vehicleNumber})</td>
                        <td className="py-2.5 font-bold text-slate-900">₹{b.actualAmount || b.estimatedAmount}</td>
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

        {/* APPROVALS */}
        {activeTab === 'approvals' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Station Registration Approvals</h1>
              <p className="text-xs text-slate-500">Review and onboard applicant fuel stations</p>
            </div>

            {pendingPumps.length === 0 ? (
              <div className="bg-white p-8 rounded-xl border border-slate-200 text-center shadow-xs">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                <h3 className="text-sm font-bold text-slate-900">All Applications Processed</h3>
                <p className="text-xs text-slate-500">No pending station applications.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {pendingPumps.map(pump => (
                  <div key={pump.id} className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            Under Review
                          </span>
                          <span className="text-xs text-slate-500">{pump.brand} Network</span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900 mt-1">{pump.name}</h3>
                        <p className="text-xs text-slate-500">{pump.address}</p>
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

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-100 text-xs">
                      <div>
                        <span className="text-slate-400 text-[10px] uppercase font-semibold">Contact</span>
                        <div className="text-slate-800 font-mono-nums mt-0.5">{pump.phone}</div>
                      </div>
                      <div>
                        <span className="text-slate-400 text-[10px] uppercase font-semibold">Fuels</span>
                        <div className="text-slate-800 capitalize mt-0.5">{pump.fuels.join(', ')}</div>
                      </div>
                      <div>
                        <span className="text-slate-400 text-[10px] uppercase font-semibold">Operating</span>
                        <div className="text-slate-800 mt-0.5">{pump.openHours}</div>
                      </div>
                      <div>
                        <span className="text-slate-400 text-[10px] uppercase font-semibold">Express Capacity</span>
                        <div className="text-emerald-700 font-bold mt-0.5">14 slots configured</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* PUMPS */}
        {activeTab === 'pumps' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Partner Petrol Stations</h1>
              <p className="text-xs text-slate-500">{pumps.length} total stations registered</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pumps.map(pump => (
                <div key={pump.id} className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={pump.imageUrl}
                      alt={pump.name}
                      className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-slate-900">{pump.name}</h4>
                        <StatusBadge status={pump.approvalStatus} size="sm" />
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{pump.area}, {pump.city}</p>
                      <p className="text-[11px] text-slate-400 font-mono-nums">{pump.availableSlotsCount} slots · {pump.openHours}</p>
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

        {/* BOOKINGS */}
        {activeTab === 'bookings' && (
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Master Transaction Ledger</h2>
              <span className="text-xs text-slate-500 font-mono-nums">{bookings.length} records</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 text-[10px] uppercase">
                    <th className="pb-2.5">ID</th>
                    <th className="pb-2.5">Date & Slot</th>
                    <th className="pb-2.5">Station</th>
                    <th className="pb-2.5">Customer</th>
                    <th className="pb-2.5">Amount</th>
                    <th className="pb-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bookings.map(b => (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="py-3 font-bold text-blue-700">{b.id}</td>
                      <td className="py-3 text-slate-600">
                        <div>{b.date}</div>
                        <div className="text-slate-800 text-[11px] font-semibold">{b.timeSlot}</div>
                      </td>
                      <td className="py-3 font-sans font-medium text-slate-900">{b.pumpName}</td>
                      <td className="py-3">
                        <div className="font-sans text-slate-900 font-medium">{b.customerName}</div>
                        <div className="text-[11px] text-slate-400 uppercase">{b.vehicleNumber}</div>
                      </td>
                      <td className="py-3 font-bold text-slate-900 text-sm">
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
