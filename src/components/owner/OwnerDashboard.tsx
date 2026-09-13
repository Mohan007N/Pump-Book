import React from 'react';
import {
  LayoutDashboard,
  Calendar,
  Clock,
  Users,
  DollarSign,
  Settings,
  Fuel,
  TrendingUp,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Lock,
  Unlock,
  Building2,
  ChevronRight
} from 'lucide-react';
import { Booking, PumpStation, StaffMember, SettlementRecord } from '../../types';
import { storageService } from '../../services/storage';
import { StatusBadge } from '../common/StatusBadge';
import { Button } from '../common/Button';

export const OwnerDashboard: React.FC = () => {
  const [activeTab, setActiveTab] = React.useState<'overview' | 'slots' | 'staff' | 'earnings' | 'settings'>('overview');
  const [bookings, setBookings] = React.useState<Booking[]>([]);
  const [pumps, setPumps] = React.useState<PumpStation[]>([]);
  const [staff, setStaff] = React.useState<StaffMember[]>([]);
  const [settlements, setSettlements] = React.useState<SettlementRecord[]>([]);

  // Slot management state
  const [selectedSlotDate, setSelectedSlotDate] = React.useState('13 Sep 2026');
  const [slotDuration, setSlotDuration] = React.useState<10 | 15 | 20 | 30>(15);
  const [slotCapacity, setSlotCapacity] = React.useState(3);
  const [customSlots, setCustomSlots] = React.useState([
    { id: 'sl-1', time: '08:00 AM – 08:15 AM', status: 'AVAILABLE', capacity: 3, booked: 1 },
    { id: 'sl-2', time: '08:15 AM – 08:30 AM', status: 'BOOKED', capacity: 3, booked: 3 },
    { id: 'sl-3', time: '08:30 AM – 08:45 AM', status: 'AVAILABLE', capacity: 3, booked: 2 },
    { id: 'sl-4', time: '08:45 AM – 09:00 AM', status: 'BLOCKED', capacity: 3, booked: 0 },
    { id: 'sl-5', time: '09:00 AM – 09:15 AM', status: 'AVAILABLE', capacity: 3, booked: 0 },
    { id: 'sl-6', time: '09:15 AM – 09:30 AM', status: 'AVAILABLE', capacity: 3, booked: 1 },
    { id: 'sl-7', time: '09:30 AM – 09:45 AM', status: 'AVAILABLE', capacity: 3, booked: 0 },
    { id: 'sl-8', time: '07:30 PM – 07:45 PM', status: 'BOOKED', capacity: 3, booked: 3 },
    { id: 'sl-9', time: '07:45 PM – 08:00 PM', status: 'AVAILABLE', capacity: 3, booked: 1 },
  ]);

  // New staff modal
  const [showAddStaff, setShowAddStaff] = React.useState(false);
  const [newStaffName, setNewStaffName] = React.useState('');
  const [newStaffPhone, setNewStaffPhone] = React.useState('');
  const [newStaffRole, setNewStaffRole] = React.useState<'Senior Attendant' | 'Forecourt Cashier' | 'Dispenser Master'>('Senior Attendant');
  const [newStaffBay, setNewStaffBay] = React.useState('Bay 1 (Express)');

  React.useEffect(() => {
    const load = () => {
      setBookings(storageService.getBookings());
      setPumps(storageService.getPumps());
      setStaff(storageService.getStaff());
      setSettlements(storageService.getSettlements());
    };
    load();
    return storageService.subscribe(load);
  }, []);

  const currentPump = pumps[0] || {
    name: 'HP Fuel Station — Anna Nagar',
    address: 'Plot 1204, 2nd Avenue, Anna Nagar West, Chennai',
  };

  // KPIs
  const totalRevenue = bookings.reduce((sum, b) => sum + (b.actualAmount || b.estimatedAmount), 0);
  const completedCount = bookings.filter(b => b.bookingStatus === 'COMPLETED').length;
  const pendingCount = bookings.filter(b => b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'ARRIVING').length;

  const toggleSlotBlock = (id: string) => {
    setCustomSlots(slots =>
      slots.map(s => {
        if (s.id === id) {
          return {
            ...s,
            status: s.status === 'BLOCKED' ? 'AVAILABLE' : 'BLOCKED',
          };
        }
        return s;
      })
    );
  };

  const handleAddStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (newStaffName.trim()) {
      storageService.addStaffMember({
        name: newStaffName,
        phone: newStaffPhone || '+91 98400 00000',
        role: newStaffRole,
        assignedDispenser: newStaffBay,
        shift: 'Morning (06:00 AM – 02:00 PM)',
        status: 'ACTIVE',
        ratings: 4.8,
      });
      setNewStaffName('');
      setNewStaffPhone('');
      setShowAddStaff(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col md:flex-row text-slate-100">
      {/* Desktop / Tablet Sidebar */}
      <aside className="w-full md:w-64 bg-slate-900 border-r border-slate-800 p-4 shrink-0 flex flex-col justify-between">
        <div className="space-y-6">
          {/* Station Banner */}
          <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center font-bold">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] uppercase font-bold text-amber-400 block">Station Portal</span>
              <h2 className="text-xs font-bold text-white truncate">{currentPump.name}</h2>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1">
            {[
              { id: 'overview', label: 'Overview & KPIs', icon: <LayoutDashboard className="w-4 h-4" /> },
              { id: 'slots', label: 'Slot Management', icon: <Clock className="w-4 h-4" /> },
              { id: 'staff', label: 'Forecourt Staff', icon: <Users className="w-4 h-4" /> },
              { id: 'earnings', label: 'Earnings & Payouts', icon: <DollarSign className="w-4 h-4" /> },
              { id: 'settings', label: 'Pump Settings', icon: <Settings className="w-4 h-4" /> },
            ].map(item => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id as any)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                  activeTab === item.id
                    ? 'bg-sky-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        {/* Operating status footer */}
        <div className="pt-4 border-t border-slate-800/80 text-xs text-slate-400 space-y-1">
          <div className="flex items-center justify-between">
            <span>Station Status</span>
            <span className="text-emerald-400 font-bold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> Open
            </span>
          </div>
          <div className="text-[11px] text-slate-500">Express Lane Bay 1 Active</div>
        </div>
      </aside>

      {/* Main Workspace Area */}
      <main className="flex-1 p-4 sm:p-6 overflow-y-auto max-w-6xl space-y-6 pb-24">
        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-extrabold text-white">Forecourt Management Dashboard</h1>
              <p className="text-xs text-slate-400">Real-time express slot reservations and revenue tracking</p>
            </div>

            {/* Metric Stat Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[11px] uppercase font-bold text-slate-400">Today's Bookings</span>
                <div className="text-2xl font-extrabold text-white font-mono-nums mt-1">{bookings.length}</div>
                <div className="text-[11px] text-sky-400 font-semibold mt-1">12 scheduled for evening</div>
              </div>

              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[11px] uppercase font-bold text-emerald-400">Completed Visits</span>
                <div className="text-2xl font-extrabold text-emerald-400 font-mono-nums mt-1">{completedCount}</div>
                <div className="text-[11px] text-slate-400 mt-1">Avg 6.2 mins turnaround</div>
              </div>

              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[11px] uppercase font-bold text-amber-400">Pending / Arriving</span>
                <div className="text-2xl font-extrabold text-amber-400 font-mono-nums mt-1">{pendingCount}</div>
                <div className="text-[11px] text-slate-400 mt-1">Bay 1 & 2 assigned</div>
              </div>

              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[11px] uppercase font-bold text-sky-400">Gross Revenue</span>
                <div className="text-2xl font-extrabold text-white font-mono-nums mt-1">₹{totalRevenue}</div>
                <div className="text-[11px] text-emerald-400 font-semibold mt-1">100% prepaid & settled</div>
              </div>
            </div>

            {/* Peak Hours Visual Distribution Chart */}
            <div className="surface-card p-5 rounded-2xl border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">Peak Slot Demand (Hourly Volume)</h3>
                  <p className="text-xs text-slate-400">Forecourt traffic distribution throughout the day</p>
                </div>
                <span className="text-xs text-amber-400 font-semibold bg-amber-950/40 px-2.5 py-1 rounded border border-amber-800/40">
                  Peak: 07:00 PM – 08:30 PM
                </span>
              </div>

              {/* Bar visualization */}
              <div className="grid grid-cols-8 gap-2 items-end h-32 pt-4 border-b border-slate-800">
                {[
                  { time: '8 AM', count: 4, height: '40%' },
                  { time: '10 AM', count: 6, height: '55%' },
                  { time: '12 PM', count: 5, height: '50%' },
                  { time: '2 PM', count: 3, height: '30%' },
                  { time: '4 PM', count: 7, height: '65%' },
                  { time: '6 PM', count: 11, height: '90%' },
                  { time: '8 PM', count: 12, height: '100%' },
                  { time: '10 PM', count: 4, height: '35%' },
                ].map(col => (
                  <div key={col.time} className="flex flex-col items-center gap-1.5 h-full justify-end group">
                    <div
                      style={{ height: col.height }}
                      className="w-full bg-gradient-to-t from-sky-600 to-sky-400 rounded-t-md group-hover:from-sky-500 group-hover:to-sky-300 transition-all relative"
                    >
                      <span className="absolute -top-6 inset-x-0 text-center text-[10px] font-bold text-white opacity-0 group-hover:opacity-100 transition-opacity font-mono-nums">
                        {col.count}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400 font-medium font-mono-nums">{col.time}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Upcoming Forecourt Bookings Table */}
            <div className="surface-card p-5 rounded-2xl border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Upcoming Forecourt Queue</h3>
                <span className="text-xs text-slate-400 font-mono-nums">{bookings.length} reservations</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                      <th className="pb-2.5">Booking ID</th>
                      <th className="pb-2.5">Customer & Vehicle</th>
                      <th className="pb-2.5">Slot Time</th>
                      <th className="pb-2.5">Fuel & Value</th>
                      <th className="pb-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono-nums">
                    {bookings.map(b => (
                      <tr key={b.id} className="hover:bg-slate-900/50">
                        <td className="py-3 font-bold text-sky-400">{b.id}</td>
                        <td className="py-3">
                          <div className="font-sans font-semibold text-white">{b.customerName}</div>
                          <div className="text-[11px] text-slate-400 uppercase">{b.vehicleNumber}</div>
                        </td>
                        <td className="py-3 text-amber-400 font-semibold">{b.timeSlot}</td>
                        <td className="py-3">
                          <span className="capitalize font-sans font-medium text-slate-300">{b.fuelType}</span>
                          <span className="font-bold text-white ml-2">₹{b.actualAmount || b.estimatedAmount}</span>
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
          </div>
        )}

        {/* SLOTS MANAGEMENT TAB (SECTION 19) */}
        {activeTab === 'slots' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-extrabold text-white">Forecourt Slot Management</h1>
                <p className="text-xs text-slate-400">Configure express slot capacities, durations, and block intervals</p>
              </div>

              {/* Date Selector */}
              <div className="flex items-center gap-2">
                {['13 Sep 2026', '14 Sep 2026', '15 Sep 2026'].map(d => (
                  <button
                    key={d}
                    onClick={() => setSelectedSlotDate(d)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                      selectedSlotDate === d
                        ? 'bg-sky-600 text-white border-sky-500'
                        : 'bg-slate-900 text-slate-400 border-slate-800'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            {/* Operating Parameters Configuration Bar */}
            <div className="surface-card p-4 rounded-2xl border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="text-slate-400 uppercase font-bold text-[10px] block mb-1">
                  Slot Interval Duration
                </label>
                <div className="flex items-center gap-1.5">
                  {[10, 15, 20, 30].map(mins => (
                    <button
                      key={mins}
                      onClick={() => setSlotDuration(mins as any)}
                      className={`px-2.5 py-1.5 rounded-lg font-bold border ${
                        slotDuration === mins
                          ? 'bg-sky-600 text-white border-sky-400'
                          : 'bg-slate-950 text-slate-400 border-slate-800'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-slate-400 uppercase font-bold text-[10px] block mb-1">
                  Vehicles Capacity per Slot
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={slotCapacity}
                    onChange={(e) => setSlotCapacity(Number(e.target.value))}
                    className="w-20 bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 font-bold font-mono-nums text-white text-center"
                  />
                  <span className="text-slate-400">bays concurrently</span>
                </div>
              </div>

              <div>
                <label className="text-slate-400 uppercase font-bold text-[10px] block mb-1">
                  Operating Window
                </label>
                <span className="font-bold text-white bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800 inline-block font-mono-nums">
                  06:00 AM – 11:30 PM (Daily)
                </span>
              </div>
            </div>

            {/* Slot Timeline Manager */}
            <div className="surface-card p-5 rounded-2xl border-slate-800 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-sm font-bold text-white">Interactive Slot Grid ({selectedSlotDate})</h3>
                <div className="flex items-center gap-3 text-xs text-slate-400">
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" /> Available
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-amber-400" /> Booked
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-red-400" /> Blocked
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                {customSlots.map(slot => {
                  const isBlocked = slot.status === 'BLOCKED';
                  const isBooked = slot.status === 'BOOKED';

                  return (
                    <div
                      key={slot.id}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-4 transition-all ${
                        isBlocked
                          ? 'bg-red-950/20 border-red-900/40 opacity-70'
                          : isBooked
                          ? 'bg-slate-900/90 border-slate-800'
                          : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="font-mono-nums font-bold text-sm text-white">{slot.time}</div>
                        <StatusBadge
                          status={slot.status as any}
                          size="sm"
                          showIcon={false}
                        />
                      </div>

                      <div className="flex items-center gap-4 text-xs">
                        <span className="text-slate-400 font-mono-nums">
                          {slot.booked}/{slot.capacity} Vehicles Booked
                        </span>

                        {/* Action buttons */}
                        <button
                          onClick={() => toggleSlotBlock(slot.id)}
                          className={`px-2.5 py-1 rounded-lg border font-semibold flex items-center gap-1 transition-colors ${
                            isBlocked
                              ? 'bg-emerald-950/60 border-emerald-600 text-emerald-400 hover:bg-emerald-900'
                              : 'bg-red-950/60 border-red-800 text-red-400 hover:bg-red-900'
                          }`}
                        >
                          {isBlocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                          <span>{isBlocked ? 'Unblock' : 'Block Slot'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* STAFF MANAGEMENT TAB */}
        {activeTab === 'staff' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-extrabold text-white">Forecourt Attendants & Staff</h1>
                <p className="text-xs text-slate-400">Manage station staff, bay assignments, and shift rosters</p>
              </div>

              <Button
                size="sm"
                onClick={() => setShowAddStaff(true)}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                Add Attendant
              </Button>
            </div>

            {/* Add Staff Modal */}
            {showAddStaff && (
              <form onSubmit={handleAddStaff} className="surface-card p-4 rounded-2xl border-sky-500/40 space-y-3">
                <h3 className="text-sm font-bold text-white">Register New Forecourt Attendant</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-slate-400 block mb-1">Full Name</label>
                    <input
                      type="text"
                      value={newStaffName}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      placeholder="e.g. Ramesh Babu"
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Phone Number</label>
                    <input
                      type="text"
                      value={newStaffPhone}
                      onChange={(e) => setNewStaffPhone(e.target.value)}
                      placeholder="+91 98400 00000"
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono-nums"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Role</label>
                    <select
                      value={newStaffRole}
                      onChange={(e: any) => setNewStaffRole(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
                    >
                      <option value="Senior Attendant">Senior Attendant</option>
                      <option value="Dispenser Master">Dispenser Master</option>
                      <option value="Forecourt Cashier">Forecourt Cashier</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Assigned Dispenser Bay</label>
                    <input
                      type="text"
                      value={newStaffBay}
                      onChange={(e) => setNewStaffBay(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button size="sm" variant="ghost" type="button" onClick={() => setShowAddStaff(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" type="submit">
                    Save Attendant
                  </Button>
                </div>
              </form>
            )}

            {/* Staff Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {staff.map(s => (
                <div key={s.id} className="surface-card p-4 rounded-xl border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center font-bold text-sm">
                      {s.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-white">{s.name}</h4>
                        <span className={`text-[10px] font-bold px-2 py-0.2 rounded ${
                          s.status === 'ACTIVE' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-slate-800 text-slate-400'
                        }`}>
                          {s.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{s.role} · {s.assignedDispenser}</p>
                      <p className="text-[11px] text-slate-500 font-mono-nums">{s.phone}</p>
                    </div>
                  </div>

                  <button
                    onClick={() => storageService.removeStaffMember(s.id)}
                    className="p-2 text-slate-500 hover:text-red-400 hover:bg-red-950/40 rounded-lg transition-colors"
                    title="Remove staff member"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* EARNINGS & SETTLEMENTS TAB */}
        {activeTab === 'earnings' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-extrabold text-white">Daily Earnings & Bank Settlements</h1>
              <p className="text-xs text-slate-400">Automated T+1 settlements processed directly to current account</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[10px] uppercase font-bold text-slate-400">Total Billed Volume</span>
                <div className="text-2xl font-extrabold text-white font-mono-nums mt-1">₹1,69,500</div>
                <span className="text-[11px] text-emerald-400 font-semibold">151 orders settled</span>
              </div>
              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[10px] uppercase font-bold text-amber-400">Pending Settlement</span>
                <div className="text-2xl font-extrabold text-amber-400 font-mono-nums mt-1">₹47,530</div>
                <span className="text-[11px] text-slate-400">Processing by 11:59 PM</span>
              </div>
              <div className="surface-card p-4 rounded-xl border-slate-800">
                <span className="text-[10px] uppercase font-bold text-slate-400">Registered Bank</span>
                <div className="text-sm font-bold text-white mt-1">HDFC Bank Ltd.</div>
                <span className="text-[11px] text-slate-500 font-mono-nums">A/C: •••• 9821</span>
              </div>
            </div>

            {/* Settlements Table */}
            <div className="surface-card p-5 rounded-2xl border-slate-800 space-y-4">
              <h3 className="text-sm font-bold text-white">Settlement Statement Records</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono-nums">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                      <th className="pb-2.5">Date</th>
                      <th className="pb-2.5">Orders</th>
                      <th className="pb-2.5">Gross Amount</th>
                      <th className="pb-2.5">Platform Fee (2%)</th>
                      <th className="pb-2.5">Net Payout</th>
                      <th className="pb-2.5">Status & UTR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {settlements.map(s => (
                      <tr key={s.id} className="hover:bg-slate-900/50">
                        <td className="py-3 font-semibold text-white">{s.date}</td>
                        <td className="py-3 text-slate-300">{s.totalOrders} visits</td>
                        <td className="py-3 font-bold text-white">₹{s.grossAmount}</td>
                        <td className="py-3 text-slate-400">-₹{s.platformFee}</td>
                        <td className="py-3 font-extrabold text-emerald-400 text-sm">₹{s.netPayout}</td>
                        <td className="py-3 font-sans">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            s.status === 'SETTLED' ? 'bg-emerald-950 text-emerald-400' : 'bg-amber-950 text-amber-400'
                          }`}>
                            {s.status}
                          </span>
                          {s.payoutUtr && (
                            <span className="text-[10px] text-slate-500 font-mono-nums block mt-0.5">{s.payoutUtr}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* SETTINGS TAB */}
        {activeTab === 'settings' && (
          <div className="surface-card p-6 rounded-2xl border-slate-800 space-y-4 max-w-2xl">
            <h1 className="text-lg font-bold text-white">Fuel Station Profile & Operating Hours</h1>
            
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">Station Name</label>
                <input
                  type="text"
                  defaultValue={currentPump.name}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-semibold"
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Address</label>
                <input
                  type="text"
                  defaultValue={currentPump.address}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Contact Phone</label>
                  <input
                    type="text"
                    defaultValue="+91 98401 23456"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono-nums"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Operating Hours</label>
                  <input
                    type="text"
                    defaultValue="24 Hours Open"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
                  />
                </div>
              </div>
            </div>

            <Button size="md" onClick={() => alert('Settings saved successfully!')}>
              Save Profile Changes
            </Button>
          </div>
        )}
      </main>
    </div>
  );
};
