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
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/40 backdrop-blur-xs">
      <div className="surface-card w-full max-w-md rounded-t-3xl sm:rounded-2xl border-slate-200 bg-white shadow-2xl overflow-hidden animate-in slide-in-from-bottom-5">
        {/* Header */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">Select Location</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg bg-slate-100 text-slate-500 hover:text-slate-800"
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
            className="w-full p-3 rounded-xl bg-blue-50/80 hover:bg-blue-100/80 border border-blue-200 text-left flex items-center gap-3 transition-colors"
          >
            <div className="p-2 rounded-lg bg-blue-600 text-white">
              <Navigation className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-blue-900">Use Exact GPS Location</div>
              <div className="text-[11px] text-slate-500">Anna Nagar West, Chennai (Accurate to 15m)</div>
            </div>
          </button>

          <div className="pt-2">
            <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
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
                        ? 'bg-blue-50 text-blue-700 font-bold border border-blue-100'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{loc}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-600" />}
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
