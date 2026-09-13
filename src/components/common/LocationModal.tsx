import React from 'react';
import { X, MapPin, Navigation, Check } from 'lucide-react';
import { Button } from './Button';

interface LocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentLocation: string;
  onSelectLocation: (loc: string) => void;
}

export const LocationModal: React.FC<LocationModalProps> = ({
  isOpen,
  onClose,
  currentLocation,
  onSelectLocation,
}) => {
  if (!isOpen) return null;

  const popularLocations = [
    'Anna Nagar, Chennai',
    'Guindy Kathipara, Chennai',
    'Adyar & Besant Nagar, Chennai',
    'OMR IT Corridor, Perungudi',
    'T. Nagar Panagal Park, Chennai',
    'Velachery Bypass, Chennai',
    'Airport GST Road, Chennai',
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="surface-card w-full max-w-md rounded-t-3xl sm:rounded-2xl border-slate-700 bg-slate-900 shadow-2xl overflow-hidden animate-in slide-in-from-bottom-5">
        {/* Header */}
        <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-bold text-white">Select Location</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-3">
          {/* Current GPS Simulation Button */}
          <button
            onClick={() => {
              onSelectLocation('Anna Nagar West, Chennai (GPS Detected)');
              onClose();
            }}
            className="w-full p-3 rounded-xl bg-sky-950/40 hover:bg-sky-950/70 border border-sky-500/40 text-left flex items-center gap-3 transition-colors"
          >
            <div className="p-2 rounded-lg bg-sky-500/20 text-sky-400">
              <Navigation className="w-4 h-4 animate-pulse" />
            </div>
            <div>
              <div className="text-xs font-bold text-sky-300">Use Exact GPS Location</div>
              <div className="text-[11px] text-slate-400">Anna Nagar West, Chennai (Accurate to 15m)</div>
            </div>
          </button>

          <div className="pt-2">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
              Popular Fuel Hubs
            </span>
            <div className="space-y-1 mt-1.5">
              {popularLocations.map(loc => {
                const isSelected = currentLocation === loc;
                return (
                  <button
                    key={loc}
                    onClick={() => {
                      onSelectLocation(loc);
                      onClose();
                    }}
                    className={`w-full p-2.5 rounded-xl text-left text-xs flex items-center justify-between transition-colors ${
                      isSelected
                        ? 'bg-slate-800 text-white font-bold'
                        : 'text-slate-300 hover:bg-slate-800/60'
                    }`}
                  >
                    <span>{loc}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-sky-400" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
