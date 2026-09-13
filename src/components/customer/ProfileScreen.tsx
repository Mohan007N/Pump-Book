import React from 'react';
import { User, Phone, Mail, Car, Shield, Award, ChevronRight, Fuel, Clock, Bell, LogOut } from 'lucide-react';
import { Button } from '../common/Button';

interface ProfileScreenProps {
  onNavigateHome: () => void;
  onViewBookings: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onNavigateHome,
  onViewBookings,
}) => {
  const [vehicles, setVehicles] = React.useState([
    { id: 'v1', number: 'TN 09 BX 4589', model: 'Hyundai Creta', type: 'Petrol', isDefault: true },
    { id: 'v2', number: 'TN 02 CF 1204', model: 'Honda City', type: 'Petrol', isDefault: false },
  ]);

  const [newVehicle, setNewVehicle] = React.useState('');
  const [showAddVehicle, setShowAddVehicle] = React.useState(false);

  const handleAddVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    if (newVehicle.trim()) {
      setVehicles([
        ...vehicles,
        {
          id: `v-${Date.now()}`,
          number: newVehicle.toUpperCase().trim(),
          model: 'Registered Vehicle',
          type: 'Petrol',
          isDefault: false,
        },
      ]);
      setNewVehicle('');
      setShowAddVehicle(false);
    }
  };

  return (
    <div className="space-y-5 pb-28 max-w-xl mx-auto px-4 pt-3">
      <div>
        <h1 className="text-xl font-extrabold text-white tracking-tight">Account Profile</h1>
        <p className="text-xs text-slate-400">Manage your vehicles and fuel preferences</p>
      </div>

      {/* User Card */}
      <div className="surface-card p-4 rounded-2xl border-slate-800 flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-sky-500/20 border border-sky-500/40 flex items-center justify-center text-sky-400 text-xl font-bold">
          MK
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-white truncate">Mohan K.</h2>
            <span className="px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/30 text-[10px] font-bold">
              Express Member
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">+91 98765 43210 · mohan@example.com</p>
          <div className="flex items-center gap-3 text-xs text-slate-400 mt-1">
            <span className="text-emerald-400 font-semibold font-mono-nums">4 Queue-Free Visits</span>
            <span>·</span>
            <span className="font-mono-nums">~42 mins saved</span>
          </div>
        </div>
      </div>

      {/* Fuel Stats Card */}
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="surface-card p-3 rounded-xl border-slate-800">
          <Clock className="w-4 h-4 text-sky-400 mx-auto mb-1" />
          <div className="font-bold text-white font-mono-nums text-sm">45 mins</div>
          <div className="text-[10px] text-slate-400">Queue Time Saved</div>
        </div>
        <div className="surface-card p-3 rounded-xl border-slate-800">
          <Fuel className="w-4 h-4 text-emerald-400 mx-auto mb-1" />
          <div className="font-bold text-white font-mono-nums text-sm">49.2 L</div>
          <div className="text-[10px] text-slate-400">Fuel Dispensed</div>
        </div>
        <div className="surface-card p-3 rounded-xl border-slate-800">
          <Award className="w-4 h-4 text-amber-400 mx-auto mb-1" />
          <div className="font-bold text-white font-mono-nums text-sm">₹140</div>
          <div className="text-[10px] text-slate-400">Auto Refunds</div>
        </div>
      </div>

      {/* Saved Vehicles */}
      <div className="surface-card p-4 rounded-2xl border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs uppercase font-bold tracking-wider text-slate-400">Registered Vehicles</h3>
          <button
            onClick={() => setShowAddVehicle(!showAddVehicle)}
            className="text-xs font-semibold text-sky-400 hover:text-sky-300"
          >
            + Add Vehicle
          </button>
        </div>

        {showAddVehicle && (
          <form onSubmit={handleAddVehicle} className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex gap-2">
            <input
              type="text"
              value={newVehicle}
              onChange={(e) => setNewVehicle(e.target.value)}
              placeholder="e.g. TN 01 AA 1111"
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white uppercase font-mono-nums"
              required
            />
            <Button size="sm" type="submit">Save</Button>
          </form>
        )}

        <div className="space-y-2">
          {vehicles.map(v => (
            <div
              key={v.id}
              className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center text-slate-300">
                  <Car className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white font-mono-nums uppercase">{v.number}</div>
                  <div className="text-[11px] text-slate-400">{v.model} · {v.type}</div>
                </div>
              </div>

              {v.isDefault ? (
                <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-800/40 px-2 py-0.5 rounded">
                  Default
                </span>
              ) : (
                <button
                  onClick={() => {
                    setVehicles(vehicles.map(item => ({ ...item, isDefault: item.id === v.id })));
                  }}
                  className="text-[10px] text-slate-400 hover:text-white"
                >
                  Set Default
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Preferences & Help */}
      <div className="surface-card p-2 rounded-2xl border-slate-800 space-y-1">
        <button
          onClick={onViewBookings}
          className="w-full p-3 rounded-xl hover:bg-slate-850 flex items-center justify-between text-xs text-slate-200"
        >
          <div className="flex items-center gap-2.5">
            <Fuel className="w-4 h-4 text-sky-400" />
            <span className="font-semibold">Booking History & Digital Invoices</span>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-500" />
        </button>

        <button
          onClick={() => alert('Support helpline: 1800-FUEL-SLOT (24x7)')}
          className="w-full p-3 rounded-xl hover:bg-slate-850 flex items-center justify-between text-xs text-slate-200"
        >
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-emerald-400" />
            <span className="font-semibold">24x7 Forecourt Support & Disputes</span>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-500" />
        </button>
      </div>
    </div>
  );
};
