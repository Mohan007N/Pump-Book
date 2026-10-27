import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  MapPin,
  Navigation,
  Check,
  Loader2,
  AlertCircle,
  Search,
  Compass,
  Radio,
  ExternalLink,
} from 'lucide-react';
import {
  fetchLiveLocation,
  searchLocations,
  Coordinates,
  DEFAULT_COORDS,
  saveLocation,
  PlaceSearchResult,
  GeolocationResult,
} from '../../services/geolocation';

interface LocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentLocation: string;
  currentCoords?: Coordinates;
  onSelectLocation: (loc: string, coords?: Coordinates, source?: string) => void;
}

export const LocationModal: React.FC<LocationModalProps> = ({
  isOpen,
  onClose,
  currentLocation,
  currentCoords,
  onSelectLocation,
}) => {
  const [isLocating, setIsLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [locSuccess, setLocSuccess] = useState<string | null>(null);

  // Search autocomplete state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setSearchResults([]);
      setLocError(null);
      setLocSuccess(null);
    }
  }, [isOpen]);

  // Debounced Place Search
  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    setLocError(null);

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    if (val.trim().length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    searchDebounceRef.current = setTimeout(async () => {
      try {
        const results = await searchLocations(val.trim(), 6);
        setSearchResults(results);
      } catch (err) {
        console.warn('Place search error:', err);
      } finally {
        setIsSearching(false);
      }
    }, 350);
  };

  const handleSelectSearchResult = (place: PlaceSearchResult) => {
    const coords: Coordinates = { latitude: place.latitude, longitude: place.longitude };
    const name = place.displayName || place.name;
    const res: GeolocationResult = {
      coords,
      areaName: name,
      city: place.city,
      state: place.state,
      country: place.country,
      postcode: place.postcode,
      source: 'search',
    };
    saveLocation(res);
    onSelectLocation(name, coords, 'search');
    onClose();
  };

  const handleUseExactGps = async () => {
    setIsLocating(true);
    setLocError(null);
    setLocSuccess(null);
    try {
      const res = await fetchLiveLocation();
      const detectedName = res.areaName || `GPS (${res.coords.latitude.toFixed(4)}, ${res.coords.longitude.toFixed(4)})`;
      setLocSuccess(
        res.source === 'gps'
          ? `Locked via Device GPS (±${res.accuracyMeters || 15}m)`
          : `Detected via Network IP (${res.city || 'Nearby'})`
      );
      onSelectLocation(detectedName, res.coords, res.source);
      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not fetch GPS position.';
      setLocError(msg);
      // Resilient fallback
      setTimeout(() => {
        onSelectLocation('Chennai Central, Tamil Nadu', DEFAULT_COORDS, 'fallback');
        onClose();
      }, 1500);
    } finally {
      setIsLocating(false);
    }
  };

  if (!isOpen) return null;

  const popularLocations = [
    { name: 'Royapuram / Central, Chennai', coords: { latitude: 13.0895, longitude: 80.2739 } },
    { name: 'Anna Nagar, Chennai', coords: { latitude: 13.0850, longitude: 80.2101 } },
    { name: 'T. Nagar Panagal Park, Chennai', coords: { latitude: 13.0418, longitude: 80.2341 } },
    { name: 'Adyar & Besant Nagar, Chennai', coords: { latitude: 13.0012, longitude: 80.2565 } },
    { name: 'OMR IT Corridor, Perungudi', coords: { latitude: 12.9654, longitude: 80.2461 } },
    { name: 'Velachery Bypass, Chennai', coords: { latitude: 12.9750, longitude: 80.2200 } },
    { name: 'Guindy Kathipara, Chennai', coords: { latitude: 13.0067, longitude: 80.2025 } },
    { name: 'Tambaram Sanatorium, Chennai', coords: { latitude: 12.9249, longitude: 80.1000 } },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="surface-card w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden animate-in slide-in-from-bottom-5">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 to-blue-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-600/30 border border-blue-400/30 text-blue-300">
              <Compass className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white tracking-tight">Real-Time Forecourt Location</h3>
              <p className="text-[11px] text-slate-300">Live GPS tracking & instant station proximity sorting</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Live GPS Detection Button */}
          <button
            onClick={handleUseExactGps}
            disabled={isLocating}
            className="w-full p-4 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-700 text-white text-left flex items-center gap-3.5 transition-all cursor-pointer shadow-md shadow-blue-500/20 active:scale-[0.98]"
          >
            <div className="p-2.5 rounded-xl bg-white/20 text-white shadow-xs shrink-0">
              {isLocating ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Navigation className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-white flex items-center gap-2">
                <span>{isLocating ? 'Acquiring Real-Time Satellites...' : 'Detect Exact Live Location'}</span>
                {!isLocating && (
                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-400/25 border border-emerald-300/40 text-emerald-100 font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    Live GPS
                  </span>
                )}
              </div>
              <div className="text-[11px] text-blue-100/90 truncate mt-0.5">
                {isLocating
                  ? 'Querying high-accuracy GPS coordinates & reverse geocoding...'
                  : 'Auto-detect device coordinates & recalculate nearest forecourts'}
              </div>
            </div>
          </button>

          {/* Success Banner */}
          {locSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2 animate-in fade-in">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-semibold">{locSuccess}</span>
            </div>
          )}

          {/* Error Banner */}
          {locError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{locError} (Using resilient backup)</span>
            </div>
          )}

          {/* Live Search & Autocomplete Input */}
          <div className="space-y-1.5">
            <label className="text-[11px] uppercase font-bold text-slate-500 tracking-wider flex items-center justify-between">
              <span>Search Any Place / Street / City</span>
              {isSearching && (
                <span className="text-blue-600 font-medium normal-case flex items-center gap-1 text-[11px]">
                  <Loader2 className="w-3 h-3 animate-spin" /> Searching...
                </span>
              )}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Type any area, street name, pincode (e.g., Royapuram, Bandra, Indiranagar)..."
                className="w-full pl-10 pr-4 py-2.5 text-xs bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-all text-slate-800 placeholder:text-slate-400"
              />
              {searchQuery && (
                <button
                  onClick={() => handleSearchChange('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Search Autocomplete Results Dropdown */}
            {searchResults.length > 0 && (
              <div className="mt-1.5 border border-blue-200 rounded-2xl bg-white shadow-lg overflow-hidden divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {searchResults.map((place, idx) => (
                  <button
                    key={`${place.latitude}-${place.longitude}-${idx}`}
                    onClick={() => handleSelectSearchResult(place)}
                    className="w-full p-2.5 px-3 text-left text-xs hover:bg-blue-50/80 transition-colors flex items-start gap-2.5 cursor-pointer"
                  >
                    <MapPin className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900 truncate">{place.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">{place.displayName}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Current Active Location Info Box */}
          {currentCoords && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/90 text-xs flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
                <span className="text-slate-600 font-medium truncate max-w-[240px]">
                  {currentLocation}
                </span>
              </div>
              <span className="font-mono text-[10px] text-slate-400 bg-white px-2 py-0.5 rounded border border-slate-200">
                {currentCoords.latitude.toFixed(4)}, {currentCoords.longitude.toFixed(4)}
              </span>
            </div>
          )}

          {/* Popular Corridors */}
          <div className="pt-1">
            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
              Quick Corridors
            </span>
            <div className="space-y-1 mt-2 max-h-52 overflow-y-auto pr-1">
              {popularLocations.map((loc) => {
                const isSelected = currentLocation === loc.name;
                return (
                  <button
                    key={loc.name}
                    onClick={() => {
                      const res: GeolocationResult = {
                        coords: loc.coords,
                        areaName: loc.name,
                        source: 'preset',
                      };
                      saveLocation(res);
                      onSelectLocation(loc.name, loc.coords, 'preset');
                      onClose();
                    }}
                    className={`w-full p-2.5 px-3 rounded-xl text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 text-blue-700 font-bold border border-blue-200 shadow-2xs'
                        : 'text-slate-700 hover:bg-slate-50 border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <MapPin className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-blue-600' : 'text-slate-400'}`} />
                      <span className="truncate">{loc.name}</span>
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0 ml-2" />}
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
