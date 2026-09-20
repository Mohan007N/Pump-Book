import React from 'react';
import {
  LayoutDashboard,
  Clock,
  Users,
  DollarSign,
  Settings,
  Plus,
  Trash2,
  Lock,
  Unlock,
  Building2,
  Fuel,
  Radio,
} from 'lucide-react';
import { Booking, PumpStation, StaffMember, SettlementRecord } from '../../types';
import { storageService } from '../../services/storage';
import { StatusBadge } from '../common/StatusBadge';
import { Button } from '../common/Button';
import { OwnerFuelPrices } from './OwnerFuelPrices';

export const OwnerDashboard: React.FC = () => {
  const [activeTab, setActiveTab] = React.useState<'overview' | 'prices' | 'bays' | 'slots' | 'staff' | 'earnings' | 'settings'>('overview');
  const [bookings, setBookings] = React.useState<Booking[]>([]);
  const [pumps, setPumps] = React.useState<PumpStation[]>([]);
  const [staff, setStaff] = React.useState<StaffMember[]>([]);
  const [settlements, setSettlements] = React.useState<SettlementRecord[]>([]);

  // Slot management state
  const [selectedSlotDate, setSelectedSlotDate] = React.useState('19 Sep 2026');
  const [slotDuration, setSlotDuration] = React.useState<10 | 15 | 20 | 30>(15);
  const [slotCapacity, setSlotCapacity] = React.useState(4);
  const [customSlots, setCustomSlots] = React.useState([
    { id: 'sl-1', time: '08:00 AM – 08:15 AM', status: 'AVAILABLE', capacity: 4, booked: 1 },
    { id: 'sl-2', time: '08:15 AM – 08:30 AM', status: 'BOOKED', capacity: 4, booked: 4 },
    { id: 'sl-3', time: '08:30 AM – 08:45 AM', status: 'AVAILABLE', capacity: 4, booked: 2 },
    { id: 'sl-4', time: '08:45 AM – 09:00 AM', status: 'BLOCKED', capacity: 4, booked: 0 },
    { id: 'sl-5', time: '09:00 AM – 09:15 AM', status: 'AVAILABLE', capacity: 4, booked: 0 },
    { id: 'sl-6', time: '09:15 AM – 09:30 AM', status: 'AVAILABLE', capacity: 4, booked: 1 },
    { id: 'sl-7', time: '09:30 AM – 09:45 AM', status: 'AVAILABLE', capacity: 4, booked: 0 },
    { id: 'sl-8', time: '07:30 PM – 07:45 PM', status: 'BOOKED', capacity: 4, booked: 4 },
    { id: 'sl-9', time: '07:45 PM – 08:00 PM', status: 'AVAILABLE', capacity: 4, booked: 1 },
  ]);

  // Live Dispenser Bay simulation state
  const [bayFlowRate] = React.useState<number>(18.5); // L/min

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
    id: 'pump-hp-annanagar',
    name: 'HP Fuel Station — Anna Nagar',
    address: 'Plot 1204, 2nd Avenue, Anna Nagar West, Chennai',
  };

  const totalRevenue = bookings.reduce((sum, b) => sum + (b.actualAmount || b.estimatedAmount), 0);
  const completedCount = bookings.filter(b => b.bookingStatus === 'COMPLETED').length;
  const pendingCount = bookings.filter(b => b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'ARRIVING').length;
  const activeFuelingBooking = bookings.find(b => b.bookingStatus === 'FUELING' || b.bookingStatus === 'ARRIVING') || bookings[0];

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
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row text-slate-800">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-white border-r border-slate-200 p-5 shrink-0 flex flex-col justify-between">
        <div className="space-y-6">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Operator Portal</span>
              <h2 className="text-xs font-bold text-slate-900 truncate max-w-[150px]">{currentPump.name}</h2>
            </div>
          </div>

          <nav className="space-y-1">
            {[
              { id: 'overview', label: 'Overview & KPIs', icon: <LayoutDashboard className="w-4 h-4" /> },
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
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-blue-50 text-blue-700 font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="pt-4 border-t border-slate-100 text-xs text-slate-500">
          <div className="flex items-center justify-between">
            <span>Operating State</span>
            <span className="text-emerald-700 font-bold flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Live Online
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Express Bay 1 & 2 Operational</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 p-5 sm:p-8 overflow-y-auto w-full max-w-[1600px] mx-auto space-y-6 pb-12">
        {/* TAB: FUEL PRICES */}
        {activeTab === 'prices' && (
          <OwnerFuelPrices pumpId={currentPump.id} pumpName={currentPump.name} />
        )}

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Station Overview</h1>
              <p className="text-xs text-slate-500">Real-time express slot reservations and forecourt revenue performance</p>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[11px] uppercase font-bold text-slate-400 block">Total Bookings</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">{bookings.length}</div>
                <span className="text-xs text-blue-700 font-medium mt-1 block">12 scheduled for evening</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[11px] uppercase font-bold text-slate-400 block">Completed Visits</span>
                <div className="text-2xl font-bold text-emerald-700 font-mono-nums mt-1">{completedCount}</div>
                <span className="text-xs text-slate-500 mt-1 block">Avg 6.2 mins turnaround</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[11px] uppercase font-bold text-slate-400 block">Pending / Arriving</span>
                <div className="text-2xl font-bold text-amber-600 font-mono-nums mt-1">{pendingCount}</div>
                <span className="text-xs text-slate-500 mt-1 block">Bay 1 & 2 assigned</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[11px] uppercase font-bold text-slate-400 block">Gross Revenue</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">₹{totalRevenue.toLocaleString()}</div>
                <span className="text-xs text-emerald-700 font-medium mt-1 block">100% prepaid hold</span>
              </div>
            </div>

            {/* Hourly Peak Demand */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Hourly Demand Distribution</h3>
                  <p className="text-xs text-slate-500">Peak forecourt booking volume</p>
                </div>
                <span className="text-xs text-blue-800 font-semibold bg-blue-50 px-2.5 py-1 rounded border border-blue-200">
                  Peak: 07:00 PM – 08:30 PM
                </span>
              </div>

              <div className="grid grid-cols-8 gap-2 items-end h-32 pt-4 border-b border-slate-100">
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
                  <div key={col.time} className="flex flex-col items-center gap-1.5 h-full justify-end">
                    <div
                      style={{ height: col.height }}
                      className="w-full bg-blue-600 rounded-t hover:bg-blue-700 transition-colors"
                    />
                    <span className="text-[11px] text-slate-500 font-mono-nums">{col.time}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Bookings Queue */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Upcoming Forecourt Queue</h3>
                <span className="text-xs text-slate-500 font-mono-nums">{bookings.length} reservations</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-400 uppercase text-[10px]">
                      <th className="pb-2.5">ID</th>
                      <th className="pb-2.5">Customer & Vehicle</th>
                      <th className="pb-2.5">Slot Window</th>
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
                        <td className="py-3 text-slate-800 font-medium">{b.timeSlot}</td>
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
            </div>
          </div>
        )}

        {/* TAB 2: LIVE FORECOURT BAYS MONITOR */}
        {activeTab === 'bays' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Live Forecourt Bay Operations</h1>
                <p className="text-xs text-slate-500">Real-time dispenser flow telemetry, nozzle meters, and attendant monitoring</p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-200 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 animate-pulse text-emerald-600" />
                  <span>Telemetry Online</span>
                </span>
              </div>
            </div>

            {/* Forecourt Bay Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* BAY 1: EXPRESS DISPENSER (ACTIVE) */}
              <div className="bg-white rounded-2xl border-2 border-blue-500 shadow-md p-5 space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-600 text-white px-2 py-0.5 rounded">
                      Bay 1 · Express Dedicated
                    </span>
                    <h3 className="text-base font-bold text-slate-900 mt-1">Multi-Product Dispenser 01</h3>
                  </div>
                  <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 animate-pulse">
                    FUELING ACTIVE
                  </span>
                </div>

                {/* Live Meter & Flow Gauge */}
                <div className="p-4 bg-slate-950 text-white rounded-xl space-y-3 font-mono">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>DISPENSER FLOW RATE</span>
                    <span className="text-emerald-400 font-bold">{bayFlowRate} L/min</span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold text-emerald-400 tracking-wider">
                    ₹{activeFuelingBooking?.actualAmount || 1850}.00
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-300 pt-2 border-t border-slate-800">
                    <span>Volume: 17.98 Litres</span>
                    <span className="text-blue-400">Petrol (MS)</span>
                  </div>
                </div>

                {/* Occupying Customer Info */}
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1.5">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>Vehicle: TN 09 BX 4589</span>
                    <span className="text-blue-700 font-mono-nums">FS-20260913-4821</span>
                  </div>
                  <div className="text-slate-500 flex justify-between">
                    <span>Driver: Mohan K.</span>
                    <span className="text-emerald-600 font-semibold">Prepaid ₹2,015</span>
                  </div>
                  <div className="text-slate-400 text-[11px]">
                    Attendant: Ramesh Babu (Senior Attendant)
                  </div>
                </div>
              </div>

              {/* BAY 2: REGULAR DISPENSER */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-200 text-slate-700 px-2 py-0.5 rounded">
                      Bay 2 · Regular Multi-Product
                    </span>
                    <h3 className="text-base font-bold text-slate-900 mt-1">Multi-Product Dispenser 02</h3>
                  </div>
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    STANDBY READY
                  </span>
                </div>

                <div className="p-4 bg-slate-900 text-white rounded-xl space-y-3 font-mono">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>LAST DISPENSE</span>
                    <span className="text-slate-400">0.0 L/min</span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold text-slate-300 tracking-wider">
                    ₹0.00
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800">
                    <span>Nozzle: Docked (Ready)</span>
                    <span className="text-amber-400">Diesel (HSD)</span>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1.5">
                  <div className="flex justify-between font-bold text-slate-700">
                    <span>Next Arrival: 08:00 PM</span>
                    <span className="text-slate-500">Reserved</span>
                  </div>
                  <div className="text-slate-500">Attendant: Sunil Raj (Dispenser Master)</div>
                </div>
              </div>

              {/* BAY 3: CNG & XP95 DEDICATED */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-purple-100 text-purple-800 px-2 py-0.5 rounded">
                      Bay 3 · CNG & XP95
                    </span>
                    <h3 className="text-base font-bold text-slate-900 mt-1">High-Pressure CNG Unit</h3>
                  </div>
                  <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    OPERATIONAL
                  </span>
                </div>

                <div className="p-4 bg-slate-900 text-white rounded-xl space-y-3 font-mono">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>PRESSURE GAUGE</span>
                    <span className="text-purple-400">200 Bar</span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold text-slate-300 tracking-wider">
                    ₹0.00
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800">
                    <span>Safety Interlock: Active</span>
                    <span className="text-purple-400">CNG Cascades</span>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1.5">
                  <div className="flex justify-between font-bold text-slate-700">
                    <span>Assigned: Muthu K.</span>
                    <span className="text-emerald-600">Shift Active</span>
                  </div>
                  <div className="text-slate-500">Cleaned & Calibrated: 06:00 AM</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: SLOTS */}
        {activeTab === 'slots' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Forecourt Slot Capacity</h1>
                <p className="text-xs text-slate-500">Configure duration, concurrent capacity, and block intervals</p>
              </div>

              <div className="flex items-center gap-2">
                {['19 Sep 2026', '20 Sep 2026', '21 Sep 2026'].map(d => (
                  <button
                    key={d}
                    onClick={() => setSelectedSlotDate(d)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      selectedSlotDate === d
                        ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="text-slate-500 uppercase font-bold text-[10px] block mb-1">
                  Slot Interval Duration
                </label>
                <div className="flex items-center gap-1.5">
                  {[10, 15, 20, 30].map(mins => (
                    <button
                      key={mins}
                      onClick={() => setSlotDuration(mins as any)}
                      className={`px-2.5 py-1.5 rounded-lg font-bold border cursor-pointer ${
                        slotDuration === mins
                          ? 'bg-blue-600 text-white border-blue-700'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-slate-500 uppercase font-bold text-[10px] block mb-1">
                  Vehicles per Slot
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={slotCapacity}
                    onChange={(e) => setSlotCapacity(Number(e.target.value))}
                    className="w-16 bg-slate-50 border border-slate-300 rounded px-2.5 py-1 font-bold font-mono-nums text-slate-900 text-center"
                  />
                  <span className="text-slate-500">concurrent bays</span>
                </div>
              </div>

              <div>
                <label className="text-slate-500 uppercase font-bold text-[10px] block mb-1">
                  Hours
                </label>
                <span className="font-semibold text-slate-900 bg-slate-50 px-3 py-1.5 rounded border border-slate-200 inline-block">
                  06:00 AM – 11:30 PM
                </span>
              </div>
            </div>

            {/* Slot Timeline Grid */}
            <div className="bg-white p-5 sm:p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Slot Schedule ({selectedSlotDate})</h3>
                  <p className="text-xs text-slate-500">Forecourt bay capacity and real-time reservation occupancy</p>
                </div>
                <span className="text-xs font-semibold text-slate-500 font-mono-nums">
                  {customSlots.filter(s => s.status === 'AVAILABLE').length} Available Slots
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {customSlots.map(slot => {
                  const isBlocked = slot.status === 'BLOCKED';
                  const isBooked = slot.status === 'BOOKED';
                  const pct = Math.round((slot.booked / slot.capacity) * 100);

                  return (
                    <div
                      key={slot.id}
                      className={`p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                        isBlocked
                          ? 'bg-red-50/50 border-red-200'
                          : isBooked
                          ? 'bg-slate-50 border-slate-200'
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-xs'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono-nums font-bold text-xs text-slate-900 block">{slot.time}</span>
                          <span className="text-[11px] text-slate-500 font-mono-nums">Bay 1 & Express Dispenser</span>
                        </div>
                        <StatusBadge
                          status={slot.status as any}
                          size="sm"
                          showIcon={false}
                        />
                      </div>

                      {/* Capacity Meter */}
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-[11px] font-mono-nums">
                          <span className="text-slate-500">Forecourt Load</span>
                          <span className="font-bold text-slate-700">{slot.booked}/{slot.capacity} Booked</span>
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

                      <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                        <span className="text-[11px] text-slate-400">{slotDuration}-min Window</span>
                        <button
                          onClick={() => toggleSlotBlock(slot.id)}
                          className={`px-2.5 py-1 rounded-md text-xs border font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                            isBlocked
                              ? 'bg-white border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                              : 'bg-white border-red-300 text-red-700 hover:bg-red-50'
                          }`}
                        >
                          {isBlocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                          <span>{isBlocked ? 'Unblock Slot' : 'Block Slot'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: STAFF */}
        {activeTab === 'staff' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Forecourt Staff</h1>
                <p className="text-xs text-slate-500">Manage station staff, bay assignments, and shifts</p>
              </div>

              <Button
                size="sm"
                onClick={() => setShowAddStaff(true)}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                Add Attendant
              </Button>
            </div>

            {showAddStaff && (
              <form onSubmit={handleAddStaff} className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Add Staff Member</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-slate-600 block mb-1">Full Name</label>
                    <input
                      type="text"
                      value={newStaffName}
                      onChange={(e) => setNewStaffName(e.target.value)}
                      placeholder="e.g. Ramesh Babu"
                      className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-900"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1">Phone Number</label>
                    <input
                      type="text"
                      value={newStaffPhone}
                      onChange={(e) => setNewStaffPhone(e.target.value)}
                      placeholder="+91 98400 00000"
                      className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-900 font-mono-nums"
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
                      placeholder="e.g. Bay 1 (Express)"
                      className="w-full bg-slate-50 border border-slate-300 rounded px-3 py-2 text-slate-900"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button size="sm" variant="ghost" type="button" onClick={() => setShowAddStaff(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" type="submit">
                    Save Staff Member
                  </Button>
                </div>
              </form>
            )}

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
                    onClick={() => storageService.removeStaffMember(s.id)}
                    className="p-2 text-slate-400 hover:text-red-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    title="Remove staff"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: SETTLEMENTS */}
        {activeTab === 'earnings' && (
          <div className="space-y-6">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Daily Settlements</h1>
              <p className="text-xs text-slate-500">Automated T+1 bank payouts and revenue reconciliation</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Total Billed Volume</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">₹1,69,500</div>
                <span className="text-xs text-emerald-700 font-medium mt-1 block">151 orders settled</span>
              </div>
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Pending Settlement</span>
                <div className="text-2xl font-bold text-slate-900 font-mono-nums mt-1">₹47,530</div>
                <span className="text-xs text-slate-500 mt-1 block">Processing by 11:59 PM</span>
              </div>
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
                <span className="text-[10px] uppercase font-bold text-slate-400">Registered Account</span>
                <div className="text-sm font-bold text-slate-900 mt-1">HDFC Bank Ltd.</div>
                <span className="text-xs text-slate-500 font-mono-nums mt-1 block">A/C: •••• 9821 · IFSC: HDFC0000124</span>
              </div>
            </div>

            <div className="bg-white p-5 sm:p-6 rounded-xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Settlement Ledger</h3>
                  <p className="text-xs text-slate-500">Automated daily bank transfer receipts</p>
                </div>
                <span className="text-xs font-mono-nums text-slate-400">{settlements.length} settlement batches</span>
              </div>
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
            </div>
          </div>
        )}

        {/* TAB 6: SETTINGS */}
        {activeTab === 'settings' && (
          <div className="bg-white p-6 sm:p-8 rounded-xl border border-slate-200 shadow-xs space-y-6 max-w-3xl">
            <div>
              <h1 className="text-lg font-bold text-slate-900">Station Configuration</h1>
              <p className="text-xs text-slate-500">Forecourt parameters, operating hours, and merchant details</p>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="text-slate-600 font-medium block mb-1">Station Name</label>
                <input
                  type="text"
                  defaultValue={currentPump.name}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 font-medium"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-slate-600 font-medium block mb-1">Address</label>
                <input
                  type="text"
                  defaultValue={currentPump.address}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900"
                />
              </div>

              <div>
                <label className="text-slate-600 font-medium block mb-1">Contact Phone</label>
                <input
                  type="text"
                  defaultValue="+91 98401 23456"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 font-mono-nums"
                />
              </div>

              <div>
                <label className="text-slate-600 font-medium block mb-1">Operating Hours</label>
                <input
                  type="text"
                  defaultValue="06:00 AM – 11:30 PM"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900 font-mono-nums"
                />
              </div>

              <div>
                <label className="text-slate-600 font-medium block mb-1">Express Bay Allocation</label>
                <input
                  type="text"
                  defaultValue="Bay 1 & Bay 2 (Express Only)"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900"
                />
              </div>

              <div>
                <label className="text-slate-600 font-medium block mb-1">Buffer Interval Between Slots</label>
                <input
                  type="text"
                  defaultValue="5 Minutes"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3.5 py-2.5 text-slate-900"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <span className="text-xs text-slate-500">Changes apply to future booking slots immediately.</span>
              <Button size="md" onClick={() => alert('Settings saved successfully!')}>
                Save Profile
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
