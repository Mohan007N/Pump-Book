import React from 'react';
import {
  Car,
  Award,
  Fuel,
  Ticket,
  Plus,
  Trash2,
  ShieldCheck,
  Lock,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { Button } from '../common/Button';
import { api } from '../../services/api';
import { Booking } from '../../types';

interface ProfileScreenProps {
  onNavigateHome: () => void;
  onViewBookings: () => void;
}

interface SavedVehicle {
  id: string;
  number: string;
  model: string;
  type: 'Petrol' | 'Diesel' | 'CNG' | 'Electric';
  isDefault: boolean;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onNavigateHome,
  onViewBookings,
}) => {
  const user = api.getStoredUser();
  const storageKey = `fuelslot_user_vehicles_${user?.id || 'guest'}`;

  const [bookings, setBookings] = React.useState<Booking[]>([]);
  const [vehicles, setVehicles] = React.useState<SavedVehicle[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    if (user?.vehicleNumber) {
      return [
        {
          id: 'v-profile',
          number: user.vehicleNumber.toUpperCase(),
          model: 'Primary Registered Vehicle',
          type: 'Petrol',
          isDefault: true,
        },
      ];
    }
    return [];
  });

  const [newVehicleNumber, setNewVehicleNumber] = React.useState('');
  const [newVehicleModel, setNewVehicleModel] = React.useState('');
  const [newVehicleType, setNewVehicleType] = React.useState<'Petrol' | 'Diesel' | 'CNG' | 'Electric'>('Petrol');
  const [showAddVehicle, setShowAddVehicle] = React.useState(false);

  const [currentPwd, setCurrentPwd] = React.useState('');
  const [newPwd, setNewPwd] = React.useState('');
  const [pwdSaving, setPwdSaving] = React.useState(false);
  const [pwdMsg, setPwdMsg] = React.useState<string | null>(null);
  const [pwdErr, setPwdErr] = React.useState<string | null>(null);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    setPwdErr(null);
    if (newPwd.length < 8) {
      setPwdErr('New password must be at least 8 characters.');
      return;
    }
    setPwdSaving(true);
    try {
      const res = await api.changePassword(currentPwd, newPwd);
      setPwdMsg(res.message);
      setCurrentPwd('');
      setNewPwd('');
    } catch (err: any) {
      setPwdErr(err.message || 'Could not update password.');
    } finally {
      setPwdSaving(false);
    }
  };

  React.useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(vehicles));
    } catch {}
  }, [vehicles, storageKey]);

  React.useEffect(() => {
    api.getMyBookings()
      .then(data => setBookings(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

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

  const displayName = user?.name || 'Customer Account';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w: string) => w[0].toUpperCase())
    .join('') || 'CU';

  const completedBookings = bookings.filter(b => b.bookingStatus === 'COMPLETED');
  const totalLitres = completedBookings.reduce((sum, b) => sum + (b.actualLitres || b.estimatedLitres || 0), 0);
  const totalRefunds = bookings.reduce((sum, b) => sum + (b.refundAmount || 0), 0);

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-20 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Account & Vehicle Profile</h1>
          <p className="text-xs text-slate-500 mt-0.5">Manage your verified account details and saved vehicles</p>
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
        {/* Left Column (5/12): User Identity & Real Booking Metrics */}
        <div className="lg:col-span-5 space-y-6">
          {/* User Card */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-5">
            <div className="relative shrink-0">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 text-white flex items-center justify-center text-xl font-extrabold shadow-md shadow-blue-500/25 ring-4 ring-blue-50">
                {initials}
              </div>
              <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 ring-2 ring-white flex items-center justify-center text-[10px] text-white font-bold" title="Verified Account">
                ✓
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-bold text-slate-900 tracking-tight truncate">{displayName}</h2>
                <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-extrabold uppercase tracking-wide">
                  {user?.role || 'customer'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1 font-mono-nums flex items-center gap-1.5 flex-wrap">
                {user?.phone && <span className="font-semibold text-slate-700">{user.phone}</span>}
                {user?.phone && user?.email && <span className="text-slate-300">•</span>}
                {user?.email && <span className="text-slate-400">{user.email}</span>}
              </p>
              <div className="flex items-center gap-2 mt-2.5 pt-2.5 border-t border-slate-100 text-xs text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Authenticated single-device session active</span>
              </div>
            </div>
          </div>

          {/* Cumulative Forecourt Metrics (Computed from Real Bookings) */}
          <div className="grid grid-cols-3 gap-3 text-center text-xs">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <Ticket className="w-5 h-5 text-blue-600 mx-auto mb-1.5" />
              <div className="font-extrabold text-slate-900 font-mono-nums text-lg">{bookings.length}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Total Bookings</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <Fuel className="w-5 h-5 text-emerald-600 mx-auto mb-1.5" />
              <div className="font-extrabold text-slate-900 font-mono-nums text-lg">{totalLitres.toFixed(1)} L</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Fuel Dispensed</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <Award className="w-5 h-5 text-amber-500 mx-auto mb-1.5" />
              <div className="font-extrabold text-slate-900 font-mono-nums text-lg">₹{totalRefunds.toFixed(0)}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">Auto Refunds</div>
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
              {vehicles.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                  No vehicles saved yet. Add a vehicle above for faster slot reservations.
                </div>
              ) : vehicles.map(v => (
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

          {/* Password & Security */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-600" />
              <h3 className="text-base font-bold text-slate-900">Account Security & Password</h3>
            </div>
            {pwdMsg && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{pwdMsg}</span>
              </div>
            )}
            {pwdErr && (
              <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{pwdErr}</span>
              </div>
            )}
            <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs items-end">
              <div>
                <label className="text-slate-600 font-medium block mb-1">Current Password</label>
                <input
                  type="password"
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-900"
                  required
                />
              </div>
              <div>
                <label className="text-slate-600 font-medium block mb-1">New Password (min 8 chars)</label>
                <input
                  type="password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  placeholder="••••••••"
                  minLength={8}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-900"
                  required
                />
              </div>
              <Button size="sm" type="submit" disabled={pwdSaving}>
                {pwdSaving ? 'Updating...' : 'Update Password'}
              </Button>
            </form>
          </div>

          {/* Razorpay Checkout Info */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <h3 className="text-base font-bold text-slate-900">Payments & Refunds</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              All slot prepayments are processed securely via Razorpay Checkout (UPI, Cards, Netbanking). Excess or cancelled booking amounts are automatically refunded to your original payment source.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
