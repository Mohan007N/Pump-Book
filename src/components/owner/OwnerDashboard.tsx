import React from 'react';
import {
  LayoutDashboard,
  Clock,
  Users,
  DollarSign,
  Settings,
  Plus,
  Trash2,
  Building2,
  Fuel,
  Radio,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { Booking, PumpStation, StaffMember, SettlementRecord, TimeSlot, StationApplication } from '../../types';
import { api } from '../../services/api';
import { wsClient } from '../../services/websocket';
import { StatusBadge } from '../common/StatusBadge';
import { Button } from '../common/Button';
import { OwnerFuelPrices } from './OwnerFuelPrices';
import { ForecourtBayDispatcher } from './ForecourtBayDispatcher';
import { StationVerificationModal } from './StationVerificationModal';
import { MyPetrolBunksPanel } from './MyPetrolBunksPanel';

function buildDateTabs(): Array<{ iso: string; label: string }> {
  const out: Array<{ iso: string; label: string }> = [];
  for (let i = 0; i < 3; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
    out.push({ iso, label });
  }
  return out;
}

export const OwnerDashboard: React.FC = () => {
  const storedUser = api.getStoredUser();
  const dateTabs = React.useMemo(() => buildDateTabs(), []);
  const [activeTab, setActiveTab] = React.useState<'overview' | 'my-bunks' | 'prices' | 'bays' | 'slots' | 'staff' | 'earnings' | 'settings'>('overview');
  const [bookings, setBookings] = React.useState<Booking[]>([]);
  const [pumps, setPumps] = React.useState<PumpStation[]>([]);
  const [applications, setApplications] = React.useState<StationApplication[]>([]);
  const [selectedPumpId, setSelectedPumpId] = React.useState<string>('');
  const [staff, setStaff] = React.useState<StaffMember[]>([]);
  const [settlements, setSettlements] = React.useState<SettlementRecord[]>([]);
  const [slots, setSlots] = React.useState<TimeSlot[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [showRegisterModal, setShowRegisterModal] = React.useState(false);
  const [modalMode, setModalMode] = React.useState<'new' | 'claim'>('new');

  // Slot management state
  const [selectedSlotDate, setSelectedSlotDate] = React.useState<string>(dateTabs[0].iso);

  // New staff modal
  const [showAddStaff, setShowAddStaff] = React.useState(false);
  const [newStaffName, setNewStaffName] = React.useState('');
  const [newStaffEmail, setNewStaffEmail] = React.useState('');
  const [newStaffUsername, setNewStaffUsername] = React.useState('');
  const [newStaffPhone, setNewStaffPhone] = React.useState('');
  const [newStaffPassword, setNewStaffPassword] = React.useState('');
  const [newStaffRole, setNewStaffRole] = React.useState('Senior Attendant');
  const [newStaffBay, setNewStaffBay] = React.useState('');
  const [newStaffShift, setNewStaffShift] = React.useState('');
  const [staffError, setStaffError] = React.useState<string | null>(null);
  const [staffInviteNotice, setStaffInviteNotice] = React.useState<string | null>(null);
  const [isSavingStaff, setIsSavingStaff] = React.useState(false);

  const loadStationData = React.useCallback(async (pumpId: string, slotDate: string) => {
    const [bRes, sRes, stRes, slRes] = await Promise.allSettled([
      api.getBookings(),
      api.getStaff(pumpId),
      api.getSettlements(pumpId),
      api.getAvailableSlots(pumpId, slotDate),
    ]);

    if (bRes.status === 'fulfilled' && Array.isArray(bRes.value)) {
      setBookings(bRes.value.filter(b => b.pumpId === pumpId));
    } else {
      setBookings([]);
    }
    if (sRes.status === 'fulfilled' && Array.isArray(sRes.value)) {
      setStaff(sRes.value);
    } else {
      setStaff([]);
    }
    if (stRes.status === 'fulfilled' && Array.isArray(stRes.value)) {
      setSettlements(stRes.value);
    } else {
      setSettlements([]);
    }
    if (slRes.status === 'fulfilled' && Array.isArray(slRes.value)) {
      setSlots(slRes.value);
    } else {
      setSlots([]);
    }

    if (
      bRes.status === 'rejected' &&
      sRes.status === 'rejected' &&
      stRes.status === 'rejected' &&
      slRes.status === 'rejected'
    ) {
      const reason = bRes.reason instanceof Error ? bRes.reason.message : 'Unable to load station operational data.';
      setErrorMsg(reason);
    }
  }, []);

  const loadDashboard = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [myPumps, myApps] = await Promise.all([
        api.getMyPumps(),
        api.getMyStationApplications().catch(() => [] as StationApplication[]),
      ]);
      const list = Array.isArray(myPumps) ? myPumps : [];
      setPumps(list);
      setApplications(Array.isArray(myApps) ? myApps : []);
      const targetPump = list.find(p => p.id === selectedPumpId) || list[0];
      if (targetPump) {
        if (targetPump.id !== selectedPumpId) {
          setSelectedPumpId(targetPump.id);
        }
        await loadStationData(targetPump.id, selectedSlotDate);
      } else {
        setBookings([]);
        setStaff([]);
        setSettlements([]);
        setSlots([]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load owner station profile.');
    } finally {
      setIsLoading(false);
    }
  }, [selectedPumpId, selectedSlotDate, loadStationData]);

  React.useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  React.useEffect(() => {
    const uid = storedUser?.id || storedUser?.userId;
    const unsubUser = uid ? wsClient.subscribe(`user:${uid}`, () => { void loadDashboard(); }) : () => {};
    const unsubPump = selectedPumpId ? wsClient.subscribe(`pump:${selectedPumpId}`, () => { void loadDashboard(); }) : () => {};
    const handleFocus = () => { void loadDashboard(); };
    window.addEventListener('focus', handleFocus);
    return () => {
      unsubUser();
      unsubPump();
      window.removeEventListener('focus', handleFocus);
    };
  }, [loadDashboard, selectedPumpId, storedUser?.id, storedUser?.userId]);

  const currentPump = pumps.find(p => p.id === selectedPumpId) || pumps[0];

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPump || !newStaffName.trim() || (!newStaffEmail.trim() && !newStaffPhone.trim())) {
      setStaffError('Please enter attendant name and an email address or phone number.');
      return;
    }
    setStaffError(null);
    setStaffInviteNotice(null);
    setIsSavingStaff(true);
    try {
      const created = await api.addStaff({
        name: newStaffName.trim(),
        email: newStaffEmail.trim() || undefined,
        username: newStaffUsername.trim() || undefined,
        phone: newStaffPhone.trim(),
        password: newStaffPassword.trim() || undefined,
        role: newStaffRole,
        assignedDispenser: newStaffBay.trim() || undefined,
        shift: newStaffShift.trim() || undefined,
        status: 'ACTIVE',
        pumpId: currentPump.id,
      });
      if (created?.inviteCode) {
        setStaffInviteNotice(
          `Invitation created for ${created.name}. Share one-time activation code: ${created.inviteCode} (Attendant Portal → Activate Invite Code).`
        );
      } else {
        setStaffInviteNotice(
          `Attendant account created for ${created.name}. They can sign in on the Attendant Portal with their email/username & password.`
        );
      }
      setNewStaffName('');
      setNewStaffEmail('');
      setNewStaffUsername('');
      setNewStaffPhone('');
      setNewStaffPassword('');
      setNewStaffBay('');
      setNewStaffShift('');
      setShowAddStaff(false);
      await loadStationData(currentPump.id, selectedSlotDate);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Failed to invite attendant.');
    } finally {
      setIsSavingStaff(false);
    }
  };

  const handleRemoveStaff = async (staffId: string) => {
    if (!currentPump) return;
    setStaffError(null);
    try {
      await api.removeStaff(staffId);
      setStaff(prev => prev.filter(s => s.id !== staffId));
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Failed to remove staff member.');
    }
  };

  if (isLoading && pumps.length === 0) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-3 shadow-xs">
          <RefreshCw className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-700">Loading station operator workspace...</p>
        </div>
      </div>
    );
  }

  if (!currentPump) {
    return (
      <div className="min-h-screen bg-slate-50 p-5 sm:p-8">
        <div className="max-w-5xl mx-auto space-y-6">
          {errorMsg && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
              {errorMsg}
            </div>
          )}
          <MyPetrolBunksPanel
            applications={applications}
            stations={pumps}
            isLoading={isLoading}
            onRefresh={loadDashboard}
            onOpenNewRegistration={() => {
              setModalMode('new');
              setShowRegisterModal(true);
            }}
            onOpenClaimExisting={() => {
              setModalMode('claim');
              setShowRegisterModal(true);
            }}
          />
        </div>
        <StationVerificationModal
          isOpen={showRegisterModal}
          initialMode={modalMode}
          onClose={() => setShowRegisterModal(false)}
          onSuccess={() => loadDashboard()}
        />
      </div>
    );
  }

  const paidBookings = bookings.filter(b => b.paymentStatus === 'PAID' || b.paymentStatus === 'REFUNDED');
  const totalRevenue = paidBookings.reduce((sum, b) => sum + (b.actualAmount || b.estimatedAmount || 0), 0);
  const completedCount = bookings.filter(b => b.bookingStatus === 'COMPLETED').length;
  const pendingCount = bookings.filter(b => ['CONFIRMED', 'ARRIVING', 'ARRIVED', 'QR_VALIDATED', 'FUELING'].includes(b.bookingStatus)).length;

  const totalSettledVolume = settlements.filter(s => s.status === 'SETTLED').reduce((sum, s) => sum + s.grossAmount, 0);
  const totalSettledOrders = settlements.filter(s => s.status === 'SETTLED').reduce((sum, s) => sum + s.totalOrders, 0);
  const pendingSettlementVolume = settlements.filter(s => s.status !== 'SETTLED').reduce((sum, s) => sum + s.netPayout, 0);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row text-slate-800">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-white border-r border-slate-200 p-5 shrink-0 flex flex-col justify-between">
        <div className="space-y-6">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Operator Portal</span>
                <h2 className="text-xs font-bold text-slate-900 truncate">{currentPump.name}</h2>
                {storedUser?.email && (
                  <span className="text-[10px] text-slate-500 truncate block">{storedUser.email}</span>
                )}
              </div>
            </div>
            {pumps.length > 1 && (
              <select
                value={currentPump.id}
                onChange={(e) => setSelectedPumpId(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-700"
              >
                {pumps.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            )}
            <Button
              size="sm"
              variant="secondary"
              fullWidth
              onClick={() => {
                setModalMode('new');
                setShowRegisterModal(true);
              }}
            >
              + Register Another Pump
            </Button>
            <Button
              size="sm"
              variant="outline"
              fullWidth
              onClick={() => {
                setModalMode('claim');
                setShowRegisterModal(true);
              }}
            >
              Claim Existing Bunk
            </Button>
          </div>

          <nav className="space-y-1">
            {[
              { id: 'overview', label: 'Overview & KPIs', icon: <LayoutDashboard className="w-4 h-4" /> },
              {
                id: 'my-bunks',
                label: 'My Petrol Bunks',
                icon: <Building2 className="w-4 h-4" />,
                badge: applications.filter(a => ['PENDING_REVIEW', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED'].includes(a.status)).length || undefined,
              },
              { id: 'prices', label: 'Fuel Prices', icon: <Fuel className="w-4 h-4" /> },
              { id: 'bays', label: 'Live Forecourt Bays', icon: <Radio className="w-4 h-4" /> },
              { id: 'slots', label: 'Slot Capacity', icon: <Clock className="w-4 h-4" /> },
              { id: 'staff', label: 'Forecourt Staff', icon: <Users className="w-4 h-4" /> },
              { id: 'earnings', label: 'Daily Settlements', icon: <DollarSign className="w-4 h-4" /> },
              { id: 'settings', label: 'Station Settings', icon: <Settings className="w-4 h-4" /> },
            ].map(item => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id as any)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-blue-50 text-blue-700 font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-3">
                  {item.icon}
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="pt-4 border-t border-slate-100 text-xs text-slate-500">
          <div className="flex items-center justify-between">
            <span>Station Status</span>
            <StatusBadge status={currentPump.approvalStatus} size="sm" />
          </div>
          <div className="text-[11px] text-slate-400 mt-1">{currentPump.city} · {currentPump.slotCapacity || 4} bays</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 p-5 sm:p-8 overflow-y-auto w-full max-w-[1600px] mx-auto space-y-6 pb-12">
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl flex items-center justify-between text-xs">
            <span>{errorMsg}</span>
            <Button size="sm" variant="secondary" onClick={loadDashboard}>Retry</Button>
          </div>
        )}

        {/* Approval Status Banner */}
        {currentPump.approvalStatus === 'PENDING' && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 rounded-xl flex items-start justify-between gap-3 text-xs">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong className="block">Application Under Platform Review (PENDING) — {currentPump.name}</strong>
                <span>
                  Your station ({currentPump.id}) is not publicly listed and customer bookings remain disabled until approval is granted.
                  {storedUser?.email ? ` Signed in as: ${storedUser.email}.` : ''}
                </span>
              </div>
            </div>
            <button onClick={loadDashboard} className="text-amber-800 hover:underline font-semibold flex items-center gap-1 shrink-0 cursor-pointer">
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
          </div>
        )}
        {currentPump.approvalStatus === 'REJECTED' && (
          <div className="bg-red-50 border border-red-200 text-red-900 px-4 py-3 rounded-xl flex items-start gap-3 text-xs">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <strong className="block">Station Application Rejected</strong>
              <span>{currentPump.rejectionReason || 'Contact platform support for review details.'}</span>
            </div>
          </div>
        )}
        {currentPump.approvalStatus === 'SUSPENDED' && (
          <div className="bg-red-50 border border-red-200 text-red-900 px-4 py-3 rounded-xl flex items-start gap-3 text-xs">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <strong className="block">Station Temporarily Suspended</strong>
              <span>{currentPump.rejectionReason || 'Public bookings are paused for this station.'}</span>
            </div>
          </div>
        )}
        {currentPump.approvalStatus === 'APPROVED' && (
          <div className="bg-emerald-50/70 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-xl flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-semibold">Approved FuelSlot Partner Station — visible for live customer bookings.</span>
            </div>
            <button onClick={loadDashboard} className="text-emerald-800 hover:underline font-semibold flex items-center gap-1 cursor-pointer">
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
          </div>
        )}

        {/* TAB: FUEL PRICES */}
        {activeTab === 'prices' && (
          <OwnerFuelPrices pumpId={currentPump.id} pumpName={currentPump.name} />
        )}

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Station Overview</h1>
              <p className="text-xs text-slate-500">Live reservations and forecourt performance for {currentPump.name}</p>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[11px] uppercase font-bold text-slate-400 block">Total Bookings</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">{bookings.length}</div>
                <span className="text-xs text-slate-500 mt-1 block">Recorded in database</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[11px] uppercase font-bold text-slate-400 block">Completed Visits</span>
                <div className="text-2xl font-bold text-emerald-700 font-mono-nums mt-1">{completedCount}</div>
                <span className="text-xs text-slate-500 mt-1 block">Dispensed & invoiced</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[11px] uppercase font-bold text-slate-400 block">Active Queue</span>
                <div className="text-2xl font-bold text-amber-600 font-mono-nums mt-1">{pendingCount}</div>
                <span className="text-xs text-slate-500 mt-1 block">Confirmed or in forecourt</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[11px] uppercase font-bold text-slate-400 block">Paid Booking Value</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">₹{totalRevenue.toLocaleString()}</div>
                <span className="text-xs text-emerald-700 font-medium mt-1 block">{paidBookings.length} paid orders</span>
              </div>
            </div>

            {/* Bookings Queue */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Station Reservations</h3>
                <span className="text-xs text-slate-500 font-mono-nums">{bookings.length} reservations</span>
              </div>

              {bookings.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                  No reservations recorded for this station yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-400 uppercase text-[10px]">
                        <th className="pb-2.5">ID</th>
                        <th className="pb-2.5">Customer & Vehicle</th>
                        <th className="pb-2.5">Date & Slot</th>
                        <th className="pb-2.5">Product & Value</th>
                        <th className="pb-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono-nums">
                      {bookings.map(b => (
                        <tr key={b.id} className="hover:bg-slate-50">
                          <td className="py-3 font-bold text-blue-700">{b.id}</td>
                          <td className="py-3">
                            <div className="font-sans font-semibold text-slate-900">{b.customerName}</div>
                            <div className="text-[11px] text-slate-500 uppercase">{b.vehicleNumber}</div>
                          </td>
                          <td className="py-3 text-slate-800 font-medium">{b.date} · {b.timeSlot}</td>
                          <td className="py-3">
                            <span className="capitalize font-sans text-slate-600">{b.fuelType}</span>
                            <span className="font-bold text-slate-900 ml-2">₹{b.actualAmount || b.estimatedAmount}</span>
                          </td>
                          <td className="py-3">
                            <StatusBadge status={b.bookingStatus} size="sm" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: LIVE FORECOURT BAYS & OUTBOX DISPATCHER */}
        {activeTab === 'bays' && (
          <ForecourtBayDispatcher pumpId={currentPump.id} pumpName={currentPump.name} />
        )}

        {/* TAB 3: SLOTS */}
        {activeTab === 'slots' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Forecourt Slot Schedule</h1>
                <p className="text-xs text-slate-500">Live database slot capacity ({currentPump.slotCapacity ?? '—'} concurrent bays per window)</p>
              </div>

              <div className="flex items-center gap-2">
                {dateTabs.map(d => (
                  <button
                    key={d.iso}
                    onClick={() => setSelectedSlotDate(d.iso)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      selectedSlotDate === d.iso
                        ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {d.label} ({d.iso})
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white p-5 sm:p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Slot Schedule ({selectedSlotDate})</h3>
                  <p className="text-xs text-slate-500">Forecourt bay capacity and real-time reservation occupancy</p>
                </div>
                <span className="text-xs font-semibold text-slate-500 font-mono-nums">
                  {slots.filter(s => s.status === 'AVAILABLE').length} Available Slots
                </span>
              </div>

              {slots.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                  No slots generated yet for {selectedSlotDate}.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {slots.map(slot => {
                    const isBlocked = slot.status === 'BLOCKED';
                    const isBooked = slot.status === 'BOOKED';
                    const pct = slot.capacity > 0 ? Math.min(100, Math.round((slot.bookedCount / slot.capacity) * 100)) : 0;

                    return (
                      <div
                        key={slot.id}
                        className={`p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                          isBlocked
                            ? 'bg-red-50/50 border-red-200'
                            : isBooked
                            ? 'bg-slate-50 border-slate-200'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-mono-nums font-bold text-xs text-slate-900 block">{slot.time}</span>
                            <span className="text-[11px] text-slate-500 capitalize">{slot.group} window</span>
                          </div>
                          <StatusBadge
                            status={slot.status}
                            size="sm"
                            showIcon={false}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex justify-between text-[11px] font-mono-nums">
                            <span className="text-slate-500">Forecourt Load</span>
                            <span className="font-bold text-slate-700">{slot.bookedCount}/{slot.capacity} Booked</span>
                          </div>
                          <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                isBlocked ? 'bg-red-400' : isBooked ? 'bg-slate-400' : 'bg-blue-600'
                              }`}
                              style={{ width: `${isBlocked ? 0 : pct}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px] text-slate-400">
                          <span>{slot.durationMin}-min Window</span>
                          <span className="font-mono-nums">{Math.max(0, slot.capacity - slot.bookedCount)} open</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: STAFF */}
        {activeTab === 'staff' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Forecourt Staff</h1>
                <p className="text-xs text-slate-500">Create attendant login credentials or issue one-time invite codes for {currentPump.name}</p>
              </div>

              <Button
                size="sm"
                onClick={() => setShowAddStaff(true)}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                Invite Attendant
              </Button>
            </div>

            {staffError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
                {staffError}
              </div>
            )}

            {staffInviteNotice && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 font-medium">
                {staffInviteNotice}
              </div>
            )}

            {showAddStaff && (
              <form onSubmit={handleAddStaff} className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Invite / Create Forecourt Attendant</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-slate-600 block mb-1">Full Name</label>
                    <input
                      type="text"
                      value={newStaffName}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      placeholder="Enter attendant name"
                      className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-900"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1">Email Address</label>
                    <input
                      type="email"
                      value={newStaffEmail}
                      onChange={(e) => setNewStaffEmail(e.target.value)}
                      placeholder="attendant@station.com"
                      className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1">Username <span className="text-slate-400">(optional)</span></label>
                    <input
                      type="text"
                      value={newStaffUsername}
                      onChange={(e) => setNewStaffUsername(e.target.value)}
                      placeholder="e.g. bay1_attendant"
                      className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1">Phone Number <span className="text-slate-400">(optional)</span></label>
                    <input
                      type="tel"
                      value={newStaffPhone}
                      onChange={(e) => setNewStaffPhone(e.target.value)}
                      placeholder="+91 9XXXXXXXXX"
                      className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-900 font-mono-nums"
                    />
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1">Initial Password <span className="text-slate-400">(optional — leave blank for invite code)</span></label>
                    <input
                      type="password"
                      value={newStaffPassword}
                      onChange={(e) => setNewStaffPassword(e.target.value)}
                      placeholder="Min 8 chars (or leave blank)"
                      minLength={8}
                      className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1">Staff Role</label>
                    <select
                      value={newStaffRole}
                      onChange={(e) => setNewStaffRole(e.target.value as any)}
                      className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-900"
                    >
                      <option value="Senior Attendant">Senior Attendant</option>
                      <option value="Forecourt Cashier">Forecourt Cashier</option>
                      <option value="Dispenser Master">Dispenser Master</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1">Assigned Dispenser Bay</label>
                    <input
                      type="text"
                      value={newStaffBay}
                      onChange={(e) => setNewStaffBay(e.target.value)}
                      placeholder="Optional bay or dispenser assignment"
                      className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1">Shift Schedule <span className="text-slate-400">(optional)</span></label>
                    <input
                      type="text"
                      value={newStaffShift}
                      onChange={(e) => setNewStaffShift(e.target.value)}
                      placeholder="e.g. Morning / Evening / Night"
                      className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-900"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button size="sm" variant="ghost" type="button" onClick={() => setShowAddStaff(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" type="submit" isLoading={isSavingStaff}>
                    Send Station Invite
                  </Button>
                </div>
              </form>
            )}

            {staff.length === 0 ? (
              <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-xs text-slate-500">
                No attendants assigned to this station yet. Click "Invite Attendant" to authorize staff for QR verification.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {staff.map(s => (
                  <div key={s.id} className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 font-bold text-sm flex items-center justify-center border border-blue-100 shrink-0">
                        {s.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-slate-900">{s.name}</h4>
                          <span className="text-[10px] font-semibold px-2 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                            {s.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">{s.role} · {s.assignedDispenser}</p>
                        <p className="text-[11px] text-slate-400 font-mono-nums">{s.phone}</p>
                      </div>
                    </div>

                    <button
                      onClick={() => handleRemoveStaff(s.id)}
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                      title="Remove staff"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: SETTLEMENTS */}
        {activeTab === 'earnings' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Daily Settlements</h1>
              <p className="text-xs text-slate-500">Settlement batches recorded for {currentPump.name}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Settled Gross Volume</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">₹{totalSettledVolume.toLocaleString()}</div>
                <span className="text-xs text-emerald-700 font-medium mt-1 block">{totalSettledOrders} orders settled</span>
              </div>
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Pending Settlement</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">₹{pendingSettlementVolume.toLocaleString()}</div>
                <span className="text-xs text-slate-500 mt-1 block">Queued in settlement ledger</span>
              </div>
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Business / GSTIN</span>
                <div className="text-sm font-bold text-slate-900 mt-1">{currentPump.businessDetails?.businessName || currentPump.name}</div>
                <span className="text-xs text-slate-500 font-mono-nums mt-1 block">
                  {currentPump.businessDetails?.gstin || 'GSTIN not provided'}
                </span>
              </div>
            </div>

            <div className="bg-white p-5 sm:p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Settlement Ledger</h3>
                  <p className="text-xs text-slate-500">Authoritative payout records</p>
                </div>
                <span className="text-xs font-mono-nums text-slate-400">{settlements.length} settlement batches</span>
              </div>
              {settlements.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                  No settlement batches generated yet for this station.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono-nums">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-400 uppercase text-[10px]">
                        <th className="pb-3">Payout Date</th>
                        <th className="pb-3">Orders</th>
                        <th className="pb-3">Gross Amount</th>
                        <th className="pb-3">Platform Fee</th>
                        <th className="pb-3">Net Payout</th>
                        <th className="pb-3">Status & UTR Reference</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {settlements.map(s => (
                        <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 font-semibold text-slate-900">{s.date}</td>
                          <td className="py-3.5 text-slate-600">{s.totalOrders} visits</td>
                          <td className="py-3.5 font-bold text-slate-900">₹{s.grossAmount}</td>
                          <td className="py-3.5 text-slate-500">-₹{s.platformFee}</td>
                          <td className="py-3.5 font-bold text-emerald-700 text-sm">₹{s.netPayout}</td>
                          <td className="py-3.5 font-sans">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              s.status === 'SETTLED' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}>
                              {s.status}
                            </span>
                            {s.payoutUtr && (
                              <span className="text-[11px] text-slate-500 font-mono-nums block mt-1 font-medium">{s.payoutUtr}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 6: SETTINGS */}
        {activeTab === 'my-bunks' && (
          <MyPetrolBunksPanel
            applications={applications}
            stations={pumps}
            isLoading={isLoading}
            onRefresh={loadDashboard}
            onOpenNewRegistration={() => {
              setModalMode('new');
              setShowRegisterModal(true);
            }}
            onOpenClaimExisting={() => {
              setModalMode('claim');
              setShowRegisterModal(true);
            }}
            onSelectStation={(pid) => {
              setSelectedPumpId(pid);
              setActiveTab('overview');
            }}
          />
        )}

        {activeTab === 'settings' && (
          <div className="bg-white p-6 sm:p-8 rounded-xl border border-slate-200 shadow-xs space-y-6 max-w-3xl">
            <div>
              <h1 className="text-lg font-bold text-slate-900">Station Registration Profile</h1>
              <p className="text-xs text-slate-500">Authoritative station metadata stored on FuelSlot</p>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="text-slate-600 font-medium block mb-1">Station Name</label>
                <div className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-slate-900 font-medium">
                  {currentPump.name}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="text-slate-600 font-medium block mb-1">Address</label>
                <div className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-slate-900">
                  {currentPump.address} ({currentPump.city})
                </div>
              </div>

              <div>
                <label className="text-slate-600 font-medium block mb-1">Contact Phone</label>
                <div className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-slate-900 font-mono-nums">
                  {currentPump.phone || 'Not provided'}
                </div>
              </div>

              <div>
                <label className="text-slate-600 font-medium block mb-1">Operating Hours</label>
                <div className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-slate-900 font-mono-nums">
                  {currentPump.openHours || 'Not specified'}
                </div>
              </div>

              <div>
                <label className="text-slate-600 font-medium block mb-1">Coordinates</label>
                <div className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-slate-900 font-mono-nums">
                  {currentPump.latitude != null && currentPump.longitude != null
                    ? `${currentPump.latitude}, ${currentPump.longitude}`
                    : 'Not set'}
                </div>
              </div>

              <div>
                <label className="text-slate-600 font-medium block mb-1">Concurrent Bay Capacity</label>
                <div className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-slate-900 font-mono-nums">
                  {currentPump.slotCapacity != null ? `${currentPump.slotCapacity} bays / window` : 'Not configured'}
                </div>
              </div>

              <div>
                <label className="text-slate-600 font-medium block mb-1">GSTIN</label>
                <div className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-slate-900 font-mono-nums">
                  {currentPump.businessDetails?.gstin || 'Not provided'}
                </div>
              </div>

              <div>
                <label className="text-slate-600 font-medium block mb-1">PESO License Number</label>
                <div className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-slate-900 font-mono-nums">
                  {currentPump.businessDetails?.licenseNumber || 'Not provided'}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <StationVerificationModal
        isOpen={showRegisterModal}
        initialMode={modalMode}
        onClose={() => setShowRegisterModal(false)}
        onSuccess={() => loadDashboard()}
      />
    </div>
  );
};
