import React from 'react';
import { Car, Award, ChevronRight, Fuel, Clock, Shield } from 'lucide-react';
import { Button } from '../common/Button';

interface ProfileScreenProps {
  onNavigateHome: () => void;
  onViewBookings: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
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
    <div className="space-y-6 pb-28 max-w-xl mx-auto px-4 pt-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Account Profile</h1>
        <p className="text-xs text-slate-500">Manage your saved vehicles and fuel preferences</p>
      </div>

      {/* User Card */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-center gap-4">
        <div className="w-12 h-12 rounded-full bg-blue-600 text-white flex items-center justify-center text-sm font-bold">
          MK
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900 truncate">Mohan K.</h2>
            <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
              Express Member
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">+91 98765 43210 · mohan@example.com</p>
        </div>
      </div>

      {/* Fuel Stats */}
      <div className="grid grid-cols-3 gap-3 text-center text-xs">
        <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
          <Clock className="w-4 h-4 text-blue-600 mx-auto mb-1" />
          <div className="font-bold text-slate-900 font-mono-nums text-sm">45 mins</div>
          <div className="text-[10px] text-slate-400">Queue Time Saved</div>
        </div>
        <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
          <Fuel className="w-4 h-4 text-emerald-600 mx-auto mb-1" />
          <div className="font-bold text-slate-900 font-mono-nums text-sm">49.2 L</div>
          <div className="text-[10px] text-slate-400">Fuel Dispensed</div>
        </div>
        <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
          <Award className="w-4 h-4 text-amber-500 mx-auto mb-1" />
          <div className="font-bold text-slate-900 font-mono-nums text-sm">₹140</div>
          <div className="text-[10px] text-slate-400">Auto Refunds</div>
        </div>
      </div>

      {/* Saved Vehicles */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs uppercase font-bold tracking-wider text-slate-600">Registered Vehicles</h3>
          <button
            onClick={() => setShowAddVehicle(!showAddVehicle)}
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
          >
            + Add Vehicle
          </button>
        </div>

        {showAddVehicle && (
          <form onSubmit={handleAddVehicle} className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex gap-2">
            <input
              type="text"
              value={newVehicle}
              onChange={(e) => setNewVehicle(e.target.value)}
              placeholder="e.g. TN 01 AA 1111"
              className="flex-1 bg-white border border-slate-300 rounded px-3 py-1.5 text-xs text-slate-900 uppercase font-mono-nums"
              required
            />
            <Button size="sm" type="submit">Save</Button>
          </form>
        )}

        <div className="space-y-2">
          {vehicles.map(v => (
            <div
              key={v.id}
              className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600">
                  <Car className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-slate-900 font-mono-nums uppercase">{v.number}</div>
                  <div className="text-[11px] text-slate-500">{v.model} · {v.type}</div>
                </div>
              </div>

              {v.isDefault ? (
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                  Default
                </span>
              ) : (
                <button
                  onClick={() => {
                    setVehicles(vehicles.map(item => ({ ...item, isDefault: item.id === v.id })));
                  }}
                  className="text-[11px] text-blue-600 hover:underline cursor-pointer"
                >
                  Set Default
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Links */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs divide-y divide-slate-100">
        <button
          onClick={onViewBookings}
          className="w-full p-3.5 hover:bg-slate-50 flex items-center justify-between text-xs text-slate-700 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Fuel className="w-4 h-4 text-blue-600" />
            <span className="font-medium">Booking History & Receipts</span>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>

        <button
          onClick={() => alert('Customer helpline: 1800-419-SLOT (24x7)')}
          className="w-full p-3.5 hover:bg-slate-50 flex items-center justify-between text-xs text-slate-700 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Shield className="w-4 h-4 text-emerald-600" />
            <span className="font-medium">24x7 Customer Support & Help</span>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>
      </div>
    </div>
  );
};
