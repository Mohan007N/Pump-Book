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
  X,
  Fuel,
} from 'lucide-react';
import { PumpStation, Booking } from '../../types';
import { storageService } from '../../services/storage';
import { StatusBadge } from '../common/StatusBadge';
import { Button } from '../common/Button';
import { AdminFuelPrices } from './AdminFuelPrices';

export const AdminDashboard: React.FC = () => {
  const [activeTab, setActiveTab] = React.useState<'overview' | 'approvals' | 'fuelPrices' | 'pumps' | 'bookings' | 'analytics'>('overview');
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
              { id: 'fuelPrices', label: 'Fuel Prices', icon: <Fuel className="w-4 h-4" /> },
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
      <main className="flex-1 p-5 sm:p-8 overflow-y-auto w-full max-w-[1600px] mx-auto space-y-6 pb-12">
        {/* FUEL PRICES */}
        {activeTab === 'fuelPrices' && <AdminFuelPrices />}

        {/* OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Platform Overview</h1>
              <p className="text-xs text-slate-500">Network-wide forecourt booking metrics and real-time operational status</p>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
              <div className="bg-white p-4.5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Registered Stations</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">{pumps.length}</div>
                <span className="text-xs text-emerald-700 font-medium mt-1 block">{activePumps.length} Live in Network</span>
              </div>

              <div className="bg-white p-4.5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Pending KYC</span>
                <div className="text-2xl font-bold text-amber-600 font-mono-nums mt-1">{pendingPumps.length}</div>
                <span className="text-xs text-slate-500 mt-1 block">Awaiting verification</span>
              </div>

              <div className="bg-white p-4.5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Today's GMV</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">₹{todayGMV.toLocaleString()}</div>
                <span className="text-xs text-slate-500 mt-1 block">{bookings.length} reservations</span>
              </div>

              <div className="bg-white p-4.5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Platform Net Cut</span>
                <div className="text-2xl font-bold text-blue-700 font-mono-nums mt-1">₹{platformRevenue.toLocaleString()}</div>
                <span className="text-xs text-slate-500 mt-1 block">2% GMV + ₹15 fee</span>
              </div>

              <div className="bg-white p-4.5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Forecourt Turnaround</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">6.2 Mins</div>
                <span className="text-xs text-emerald-700 font-medium mt-1 block">78% faster vs queue</span>
              </div>

              <div className="bg-white p-4.5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Instant Refunds</span>
                <div className="text-2xl font-bold text-emerald-700 font-mono-nums mt-1">100%</div>
                <span className="text-xs text-slate-500 mt-1 block">Zero chargeback rate</span>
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
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Partner Petrol Stations</h1>
                <p className="text-xs text-slate-500">{pumps.length} total stations onboarded across Chennai region</p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">
                  {activePumps.length} Live
                </span>
                <span className="px-2.5 py-1 rounded bg-amber-50 text-amber-700 font-bold border border-amber-200">
                  {pendingPumps.length} Pending KYC
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4.5">
              {pumps.map(pump => (
                <div key={pump.id} className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between gap-4 hover:border-slate-300 hover:shadow-sm transition-all">
                  <div className="flex items-start gap-3.5">
                    <img
                      src={pump.imageUrl}
                      alt={pump.name}
                      className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-sm font-bold text-slate-900 truncate">{pump.name}</h4>
                        <StatusBadge status={pump.approvalStatus} size="sm" />
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">{pump.area}, {pump.city}</p>
                      <div className="flex items-center gap-2 mt-1.5 text-[11px] text-slate-400 font-mono-nums">
                        <span>{pump.availableSlotsCount} active bays</span>
                        <span>·</span>
                        <span>{pump.openHours}</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-mono-nums">{pump.phone}</span>
                    {pump.approvalStatus === 'PENDING' ? (
                      <Button size="sm" variant="success" onClick={() => handleApprove(pump.id)}>
                        Approve KYC
                      </Button>
                    ) : (
                      <span className="text-emerald-700 font-bold text-[11px] flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" /> Express Ready
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* BOOKINGS */}
        {activeTab === 'bookings' && (
          <div className="bg-white p-5 sm:p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Master Transaction Ledger</h2>
                <p className="text-xs text-slate-500">End-to-end platform reservation logs with escrow and settlement audit trails</p>
              </div>
              <span className="text-xs text-slate-500 font-mono-nums bg-slate-100 px-2.5 py-1 rounded border border-slate-200">
                {bookings.length} records logged
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono-nums">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 text-[10px] uppercase">
                    <th className="pb-3">Transaction ID</th>
                    <th className="pb-3">Date & Slot Window</th>
                    <th className="pb-3">Station Forecourt</th>
                    <th className="pb-3">Customer & Vehicle</th>
                    <th className="pb-3">Gross Value</th>
                    <th className="pb-3">Fulfillment Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bookings.map(b => (
                    <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 font-bold text-blue-700">{b.id}</td>
                      <td className="py-3.5 text-slate-600">
                        <div className="font-semibold text-slate-800">{b.date}</div>
                        <div className="text-slate-500 text-[11px]">{b.timeSlot}</div>
                      </td>
                      <td className="py-3.5 font-sans font-medium text-slate-900">{b.pumpName}</td>
                      <td className="py-3.5">
                        <div className="font-sans text-slate-900 font-semibold">{b.customerName}</div>
                        <div className="text-[11px] text-slate-400 uppercase font-mono-nums">{b.vehicleNumber}</div>
                      </td>
                      <td className="py-3.5 font-bold text-slate-900 text-sm">
                        ₹{b.actualAmount || b.estimatedAmount}
                      </td>
                      <td className="py-3.5">
                        <StatusBadge status={b.bookingStatus} size="sm" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ANALYTICS */}
        {activeTab === 'analytics' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Financial & Platform Analytics</h1>
              <p className="text-xs text-slate-500">Consolidated GMV, take-rate realization, and station payout reconciliation</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">30-Day Platform GMV</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">₹48,24,000</div>
                <span className="text-xs text-emerald-700 font-medium mt-1 block">+18.4% vs previous month</span>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Platform Commission Retained</span>
                <div className="text-2xl font-bold text-blue-700 font-mono-nums mt-1">₹1,18,480</div>
                <span className="text-xs text-slate-500 mt-1 block">Effective take-rate: 2.45%</span>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Total Station Settlements</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">₹47,05,520</div>
                <span className="text-xs text-emerald-700 font-medium mt-1 block">100% on-time T+1 payout</span>
              </div>
            </div>

            {/* Fuel Category Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white p-5 sm:p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
                <h3 className="text-sm font-bold text-slate-900">GMV Distribution by Fuel Type</h3>
                <div className="space-y-3 font-mono-nums text-xs">
                  {[
                    { type: 'Petrol (Motor Spirit)', share: 58, value: '₹27,97,920', color: 'bg-blue-600' },
                    { type: 'Diesel (High Speed)', share: 29, value: '₹13,98,960', color: 'bg-amber-500' },
                    { type: 'CNG (Compressed Gas)', share: 9, value: '₹4,34,160', color: 'bg-emerald-600' },
                    { type: 'EV Fast Charging (kW)', share: 4, value: '₹1,92,960', color: 'bg-purple-600' },
                  ].map(f => (
                    <div key={f.type} className="space-y-1">
                      <div className="flex justify-between font-sans">
                        <span className="font-semibold text-slate-800">{f.type}</span>
                        <span className="font-mono-nums text-slate-600 font-bold">{f.value} ({f.share}%)</span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                        <div className={`h-full rounded-full ${f.color}`} style={{ width: `${f.share}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white p-5 sm:p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
                <h3 className="text-sm font-bold text-slate-900">Regional Gateway Performance</h3>
                <div className="space-y-3 font-mono-nums text-xs">
                  {[
                    { cluster: 'Anna Nagar & Mogappair East', slots: '1,420 bookings', load: '94% peak utilization' },
                    { cluster: 'T. Nagar & Usman Road Corridor', slots: '1,180 bookings', load: '89% peak utilization' },
                    { cluster: 'OMR Tech Corridor (Thoraipakkam)', slots: '980 bookings', load: '82% peak utilization' },
                    { cluster: 'Velachery Bypass Junction', slots: '760 bookings', load: '76% peak utilization' },
                  ].map(c => (
                    <div key={c.cluster} className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex items-center justify-between font-sans">
                      <div>
                        <div className="font-bold text-slate-900 text-xs">{c.cluster}</div>
                        <div className="text-[11px] text-slate-500 font-mono-nums mt-0.5">{c.slots}</div>
                      </div>
                      <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                        {c.load}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
