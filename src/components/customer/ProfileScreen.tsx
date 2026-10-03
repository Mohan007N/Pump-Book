import React from 'react';
import {
  Car,
  Award,
  Fuel,
  Clock,
  Wallet,
  Plus,
  Trash2,
  CheckCircle2,
  CreditCard,
} from 'lucide-react';
import { Button } from '../common/Button';

interface ProfileScreenProps {
  onNavigateHome: () => void;
  onViewBookings: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onNavigateHome,
  onViewBookings,
}) => {
  const [walletBalance, setWalletBalance] = React.useState(2450);
  const [topUpSuccess, setTopUpSuccess] = React.useState(false);
  const [vehicles, setVehicles] = React.useState([
    { id: 'v1', number: 'TN 09 BX 4589', model: 'Hyundai Creta SX', type: 'Petrol', isDefault: true },
    { id: 'v2', number: 'TN 02 CF 1204', model: 'Honda City ZX', type: 'Petrol', isDefault: false },
    { id: 'v3', number: 'TN 10 AB 9002', model: 'Tata Nexon EV Max', type: 'Electric', isDefault: false },
  ]);

  const [newVehicleNumber, setNewVehicleNumber] = React.useState('');
  const [newVehicleModel, setNewVehicleModel] = React.useState('');
  const [newVehicleType, setNewVehicleType] = React.useState<'Petrol' | 'Diesel' | 'CNG' | 'Electric'>('Petrol');
  const [showAddVehicle, setShowAddVehicle] = React.useState(false);

  const handleAddVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    if (newVehicleNumber.trim()) {
      setVehicles([
        ...vehicles,
        {
          id: `v-${Date.now()}`,
          number: newVehicleNumber.toUpperCase().trim(),
          model: newVehicleModel.trim() || 'Registered Vehicle',
          type: newVehicleType,
          isDefault: vehicles.length === 0,
        },
      ]);
      setNewVehicleNumber('');
      setNewVehicleModel('');
      setShowAddVehicle(false);
    }
  };

  const handleSetDefault = (id: string) => {
    setVehicles(vehicles.map(v => ({ ...v, isDefault: v.id === id })));
  };

  const handleDeleteVehicle = (id: string) => {
    setVehicles(vehicles.filter(v => v.id !== id));
  };

  const handleTopUp = (amount: number) => {
    setWalletBalance(prev => prev + amount);
    setTopUpSuccess(true);
    setTimeout(() => setTopUpSuccess(false), 2500);
  };

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-20 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Account & Fleet Profile</h1>
          <p className="text-xs text-slate-500 mt-0.5">Manage your driver identity, saved vehicles, and FuelPass wallet</p>
        </div>

        <div className="flex items-center gap-3">
          <Button size="sm" variant="secondary" onClick={onViewBookings}>
            My Bookings History
          </Button>
          <Button size="sm" onClick={onNavigateHome}>
            Find Fuel
          </Button>
        </div>
      </div>

      {/* 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column (5/12): User Identity, FuelPass Wallet & Fuel Metrics */}
        <div className="lg:col-span-5 space-y-6">
          {/* User Card */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-5">
            <div className="relative shrink-0">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 text-white flex items-center justify-center text-xl font-extrabold shadow-md shadow-blue-500/25 ring-4 ring-blue-50">
                MK
              </div>
              <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 ring-2 ring-white flex items-center justify-center text-[10px] text-white font-bold" title="Verified Driver">
                ✓
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-bold text-slate-900 tracking-tight truncate">Mohan Kumar</h2>
                <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-extrabold uppercase tracking-wide">
                  Express VIP
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1 font-mono-nums flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-slate-700">+91 98765 43210</span>
                <span className="text-slate-300">•</span>
                <span className="text-slate-400">mohan.k@fuelslot.in</span>
              </p>
              <div className="flex items-center gap-2 mt-2.5 pt-2.5 border-t border-slate-100 text-xs text-slate-500">
                <span>Primary Zone:</span>
                <strong className="text-slate-800 font-semibold">Anna Nagar & Mogappair</strong>
              </div>
            </div>
          </div>

          {/* FuelPass Wallet */}
          <div className="bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 rounded-2xl p-6 text-white shadow-md space-y-4 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-5 h-5 text-blue-400" />
                <span className="text-xs uppercase font-bold tracking-wider text-blue-300">FuelPass Balance</span>
              </div>
              <span className="text-[10px] bg-white/10 px-2 py-0.5 rounded text-slate-300">Auto-Debit Active</span>
            </div>

            <div>
              <div className="text-3xl font-extrabold font-mono-nums tracking-tight">₹{walletBalance.toLocaleString()}.00</div>
              <p className="text-[11px] text-slate-400 mt-1">1-click express lane checkout with zero bank OTP delay</p>
            </div>

            {topUpSuccess && (
              <div className="p-2 bg-emerald-500/20 border border-emerald-400/30 rounded-lg text-emerald-300 text-xs font-semibold flex items-center gap-1.5 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Wallet topped up successfully!</span>
              </div>
            )}

            <div className="pt-2 border-t border-white/10 flex items-center gap-2">
              <span className="text-[11px] text-slate-400">Quick Top Up:</span>
              {[500, 1000, 2000].map(amt => (
                <button
                  key={amt}
                  onClick={() => handleTopUp(amt)}
                  className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-white text-xs font-mono-nums font-semibold transition-colors cursor-pointer"
                >
                  +₹{amt}
                </button>
              ))}
            </div>
          </div>

          {/* Cumulative Forecourt Metrics */}
          <div className="grid grid-cols-3 gap-3 text-center text-xs">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <Clock className="w-5 h-5 text-blue-600 mx-auto mb-1.5" />
              <div className="font-extrabold text-slate-900 font-mono-nums text-lg">4.8 Hrs</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Queue Time Saved</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <Fuel className="w-5 h-5 text-emerald-600 mx-auto mb-1.5" />
              <div className="font-extrabold text-slate-900 font-mono-nums text-lg">148.5 L</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Total Dispensed</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <Award className="w-5 h-5 text-amber-500 mx-auto mb-1.5" />
              <div className="font-extrabold text-slate-900 font-mono-nums text-lg">₹340</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Auto Refunds</div>
            </div>
          </div>

          {/* Monthly Consumption Chart */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Monthly Fuel Volume (Litres)</h4>
              <span className="text-[11px] text-slate-400 font-mono-nums">2026 YTD</span>
            </div>
            <div className="grid grid-cols-6 gap-2 items-end h-28 pt-2 border-b border-slate-100">
              {[
                { month: 'Apr', litres: 38, pct: '50%' },
                { month: 'May', litres: 44, pct: '60%' },
                { month: 'Jun', litres: 52, pct: '75%' },
                { month: 'Jul', litres: 48, pct: '70%' },
                { month: 'Aug', litres: 62, pct: '90%' },
                { month: 'Sep', litres: 35, pct: '48%' },
              ].map(m => (
                <div key={m.month} className="flex flex-col items-center gap-1 h-full justify-end">
                  <div
                    style={{ height: m.pct }}
                    className="w-full bg-blue-600 rounded-t hover:bg-blue-700 transition-all cursor-pointer"
                    title={`${m.month}: ${m.litres} Litres`}
                  />
                  <span className="text-[10px] text-slate-400 font-mono-nums">{m.month}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column (7/12): Saved Vehicles & Station Preferences */}
        <div className="lg:col-span-7 space-y-6">
          {/* Saved Vehicles Card */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Registered Vehicles ({vehicles.length})</h3>
                <p className="text-xs text-slate-500">Fast autofill during slot reservation checkout</p>
              </div>
              <Button
                size="sm"
                onClick={() => setShowAddVehicle(!showAddVehicle)}
                leftIcon={<Plus className="w-4 h-4" />}
              >
                Add Vehicle
              </Button>
            </div>

            {/* Add Vehicle Form */}
            {showAddVehicle && (
              <form onSubmit={handleAddVehicle} className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <h4 className="text-xs font-bold text-slate-900 uppercase">Register New Vehicle</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="text-slate-600 block mb-1">Registration Number</label>
                    <input
                      type="text"
                      value={newVehicleNumber}
                      onChange={(e) => setNewVehicleNumber(e.target.value)}
                      placeholder="e.g. TN 01 AA 1234"
                      className="w-full bg-white border border-slate-300 rounded px-3 py-2 uppercase font-mono-nums text-slate-900 font-semibold"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1">Vehicle Make & Model</label>
                    <input
                      type="text"
                      value={newVehicleModel}
                      onChange={(e) => setNewVehicleModel(e.target.value)}
                      placeholder="e.g. Tata Nexon"
                      className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-slate-600 block mb-1">Fuel Type</label>
                    <select
                      value={newVehicleType}
                      onChange={(e) => setNewVehicleType(e.target.value as any)}
                      className="w-full bg-white border border-slate-300 rounded px-3 py-2 text-slate-900"
                    >
                      <option value="Petrol">Petrol</option>
                      <option value="Diesel">Diesel</option>
                      <option value="CNG">CNG</option>
                      <option value="Electric">Electric (EV)</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button size="sm" variant="ghost" type="button" onClick={() => setShowAddVehicle(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" type="submit">
                    Save Vehicle
                  </Button>
                </div>
              </form>
            )}

            {/* Vehicles List */}
            <div className="space-y-3">
              {vehicles.map(v => (
                <div
                  key={v.id}
                  className={`p-4 rounded-xl border transition-all flex items-center justify-between gap-4 ${
                    v.isDefault
                      ? 'bg-blue-50/40 border-blue-200 shadow-2xs'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700 shrink-0">
                      <Car className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-nums font-bold text-sm text-slate-900 uppercase tracking-wide">
                          {v.number}
                        </span>
                        {v.isDefault && (
                          <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">
                            Default Vehicle
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          {v.type}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{v.model}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!v.isDefault && (
                      <button
                        onClick={() => handleSetDefault(v.id)}
                        className="px-2.5 py-1 rounded text-xs font-semibold text-slate-600 hover:text-blue-700 hover:bg-slate-100 cursor-pointer transition-colors"
                      >
                        Set Default
                      </button>
                    )}

                    <button
                      onClick={() => handleDeleteVehicle(v.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                      title="Remove Vehicle"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Saved Payment Methods */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <h3 className="text-base font-bold text-slate-900">Pre-Authorized Payment Methods</h3>
            <div className="space-y-2.5 text-xs">
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-xs">
                    UPI
                  </div>
                  <div>
                    <div className="font-bold text-slate-900">mohan.k@okhdfcbank</div>
                    <span className="text-[10px] text-emerald-700 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Auto-Refund Target Verified
                    </span>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-slate-400 uppercase">Primary</span>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-slate-800 text-white flex items-center justify-center">
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-slate-900">HDFC Millennia Credit Card (•••• 8192)</div>
                    <span className="text-[10px] text-slate-400">Expires 09/29</span>
                  </div>
                </div>
                <span className="text-[10px] text-slate-400 font-semibold">Backup</span>
              </div>
            </div>
          </div>

          {/* Preferences Box */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 text-xs">
            <h3 className="text-base font-bold text-slate-900">Forecourt Booking Preferences</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-slate-500 font-medium block mb-1">Preferred OMC Brand</label>
                <input
                  type="text"
                  defaultValue="Hindustan Petroleum (HPCL)"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 font-semibold"
                />
              </div>
              <div>
                <label className="text-slate-500 font-medium block mb-1">Slot Arrival Reminder</label>
                <input
                  type="text"
                  defaultValue="15 Minutes Prior via Push & SMS"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-800 font-semibold"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
