import React, { useState } from 'react';
import { X, MapPin, Navigation, Check, Loader2, AlertCircle } from 'lucide-react';
import { fetchLiveLocation, Coordinates, DEFAULT_COORDS } from '../../services/geolocation';

interface LocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentLocation: string;
  onSelectLocation: (loc: string, coords?: Coordinates) => void;
}

export const LocationModal: React.FC<LocationModalProps> = ({
  isOpen,
  onClose,
  currentLocation,
  onSelectLocation,
}) => {
  const [isLocating, setIsLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);

  if (!isOpen) return null;

  const popularLocations = [
    { name: 'Anna Nagar, Chennai', coords: { latitude: 13.0850, longitude: 80.2101 } },
    { name: 'T. Nagar Panagal Park, Chennai', coords: { latitude: 13.0418, longitude: 80.2341 } },
    { name: 'Adyar & Besant Nagar, Chennai', coords: { latitude: 13.0012, longitude: 80.2565 } },
    { name: 'OMR IT Corridor, Perungudi', coords: { latitude: 12.9654, longitude: 80.2461 } },
    { name: 'Velachery Bypass, Chennai', coords: { latitude: 12.9750, longitude: 80.2200 } },
    { name: 'Tambaram Sanatorium, Chennai', coords: { latitude: 12.9249, longitude: 80.1000 } },
    { name: 'Guindy Kathipara, Chennai', coords: { latitude: 13.0067, longitude: 80.2025 } },
    { name: 'Airport GST Road, Chennai', coords: { latitude: 12.9856, longitude: 80.1693 } },
  ];

  const handleUseExactGps = async () => {
    setIsLocating(true);
    setLocError(null);
    try {
      const res = await fetchLiveLocation();
      const detectedName = res.areaName || `GPS (${res.coords.latitude.toFixed(4)}, ${res.coords.longitude.toFixed(4)})`;
      onSelectLocation(detectedName, res.coords);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not fetch GPS position.';
      setLocError(msg);
      // Fallback to Anna Nagar with coordinates
      setTimeout(() => {
        onSelectLocation('Anna Nagar, Chennai (GPS Default)', DEFAULT_COORDS);
        onClose();
      }, 1200);
    } finally {
      setIsLocating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/40 backdrop-blur-xs">
      <div className="surface-card w-full max-w-md rounded-t-3xl sm:rounded-2xl border-slate-200 bg-white shadow-2xl overflow-hidden animate-in slide-in-from-bottom-5">
        {/* Header */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">Select Forecourt Location</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg bg-slate-100 text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-3">
          {/* Live GPS Detection Button */}
          <button
            onClick={handleUseExactGps}
            disabled={isLocating}
            className="w-full p-3.5 rounded-2xl bg-gradient-to-r from-blue-50 to-indigo-50 hover:from-blue-100 hover:to-indigo-100 border border-blue-200 text-left flex items-center gap-3 transition-all cursor-pointer shadow-2xs active:scale-[0.98]"
          >
            <div className="p-2.5 rounded-xl bg-blue-600 text-white shadow-xs shrink-0">
              {isLocating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Navigation className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                <span>{isLocating ? 'Acquiring GPS Signal...' : 'Use Live GPS Location'}</span>
                {!isLocating && (
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {isLocating ? 'Detecting high-precision coordinates...' : 'Auto-detect nearest stations & re-sort distances'}
              </div>
            </div>
          </button>

          {locError && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{locError} (Using default location)</span>
            </div>
          )}

          <div className="pt-2">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
              Popular Chennai Fuel Corridors
            </span>
            <div className="space-y-1 mt-1.5 max-h-60 overflow-y-auto pr-1">
              {popularLocations.map((loc) => {
                const isSelected = currentLocation === loc.name;
                return (
                  <button
                    key={loc.name}
                    onClick={() => {
                      onSelectLocation(loc.name, loc.coords);
                      onClose();
                    }}
                    className={`w-full p-2.5 rounded-xl text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 text-blue-700 font-bold border border-blue-200/80 shadow-2xs'
                        : 'text-slate-700 hover:bg-slate-50 border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      <span>{loc.name}</span>
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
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
