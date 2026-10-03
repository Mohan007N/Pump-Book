// src/components/customer/PumpRadarMap.tsx — Interactive Google Maps-style Forecourt Map & Live Location Search
import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import L from 'leaflet';
import {
  MapPin,
  Star,
  Compass,
  Navigation,
  Search,
  ChevronRight,
  ExternalLink,
  X,
  Radio,
  SlidersHorizontal,
} from 'lucide-react';
import { PumpStation, FuelType, FuelPriceItem } from '../../types';
import { api } from '../../services/api';
import { Button } from '../common/Button';
import {
  fetchLiveLocation,
  calculateDistance,
  Coordinates,
  CHENNAI_HUBS,
  DEFAULT_COORDS,
} from '../../services/geolocation';

interface PumpRadarMapProps {
  pumps: PumpStation[];
  selectedPumpId?: string | null;
  onSelectPump: (id: string) => void;
  onProceedToBooking?: (pump: PumpStation) => void;
  currentLocation?: string;
  onLocationChange?: (locationName: string, coords?: Coordinates) => void;
}

// Brand color schemes for custom map markers
const BRAND_COLORS: Record<string, { bg: string; border: string; text: string; label: string; pinBg: string }> = {
  HP: {
    bg: '#1E40AF',
    border: '#1D4ED8',
    text: '#FFFFFF',
    label: 'HP',
    pinBg: '#2563EB',
  },
  IndianOil: {
    bg: '#EA580C',
    border: '#C2410C',
    text: '#FFFFFF',
    label: 'IOCL',
    pinBg: '#F97316',
  },
  'Bharat Petroleum': {
    bg: '#CA8A04',
    border: '#A16207',
    text: '#FFFFFF',
    label: 'BPCL',
    pinBg: '#EAB308',
  },
  Shell: {
    bg: '#DC2626',
    border: '#B91C1C',
    text: '#FFFFFF',
    label: 'SHELL',
    pinBg: '#EF4444',
  },
};

export const PumpRadarMap: React.FC<PumpRadarMapProps> = ({
  pumps,
  selectedPumpId,
  onSelectPump,
  onProceedToBooking,
  currentLocation: initialLocation = 'Anna Nagar, Chennai',
  onLocationChange,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerLayerRef = useRef<L.LayerGroup | null>(null);

  // Active Selected Station
  const [activePumpId, setActivePumpId] = useState<string>(selectedPumpId || pumps[0]?.id || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [fuelFilter, setFuelFilter] = useState<FuelType | 'all'>('all');
  const [brandFilter, setBrandFilter] = useState<string>('ALL');
  const [onlyOpen, setOnlyOpen] = useState(false);

  // Live Location State
  const [userCoords, setUserCoords] = useState<Coordinates | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locationName, setLocationName] = useState(initialLocation);
  const [locationError, setLocationError] = useState<string | null>(null);

  // Map Navigation & Area Search State
  const [hasMovedMap, setHasMovedMap] = useState(false);
  const [mapBounds, setMapBounds] = useState<L.LatLngBounds | null>(null);
  const [isAreaFiltered, setIsAreaFiltered] = useState(false);
  const [stationPrices, setStationPrices] = useState<FuelPriceItem[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Initial Center Coordinates Ref (avoids re-creating map on selectedPump changes)
  const initialMapCenterRef = useRef<[number, number]>([
    pumps.find((p) => p.id === (selectedPumpId || pumps[0]?.id))?.latitude || DEFAULT_COORDS.latitude,
    pumps.find((p) => p.id === (selectedPumpId || pumps[0]?.id))?.longitude || DEFAULT_COORDS.longitude,
  ]);

  // Selected pump details
  const selectedPump = useMemo(() => {
    return pumps.find((p) => p.id === activePumpId) || pumps[0] || null;
  }, [pumps, activePumpId]);

  // Compute dynamic distance from userCoords if available
  const pumpsWithDynamicDistance = useMemo(() => {
    if (!userCoords) return pumps;
    return pumps.map((p) => {
      if (p.latitude && p.longitude) {
        const dist = calculateDistance(userCoords.latitude, userCoords.longitude, p.latitude, p.longitude);
        return { ...p, distanceKm: dist };
      }
      return p;
    });
  }, [pumps, userCoords]);

  // Filtered stations based on search, fuel, brand, open, and map bounds
  const filteredPumps = useMemo(() => {
    return pumpsWithDynamicDistance
      .filter((p) => {
        const matchesQuery =
          p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.area.toLowerCase().includes(searchQuery.toLowerCase()) ||
          p.brand.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesFuel = fuelFilter === 'all' || p.fuels.includes(fuelFilter);
        const matchesBrand = brandFilter === 'ALL' || p.brand === brandFilter;
        const matchesOpen = !onlyOpen || p.isOpen;

        let inBounds = true;
        if (isAreaFiltered && mapBounds && p.latitude && p.longitude) {
          inBounds = mapBounds.contains([p.latitude, p.longitude]);
        }

        return matchesQuery && matchesFuel && matchesBrand && matchesOpen && inBounds;
      })
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [pumpsWithDynamicDistance, searchQuery, fuelFilter, brandFilter, onlyOpen, isAreaFiltered, mapBounds]);

  // Fetch prices for selected station
  useEffect(() => {
    if (!selectedPump?.id) return;
    let isMounted = true;
    api
      .getPumpFuelPrices(selectedPump.id)
      .then((res) => {
        if (isMounted && res && Array.isArray(res.prices)) {
          setStationPrices(res.prices);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [selectedPump?.id]);

  // Handle Live Location Request
  const handleFetchLiveLocation = useCallback(async () => {
    setIsLocating(true);
    setLocationError(null);
    try {
      const res = await fetchLiveLocation();
      setUserCoords(res.coords);
      if (res.areaName) {
        setLocationName(res.areaName);
        onLocationChange?.(res.areaName, res.coords);
      }

      if (mapRef.current) {
        mapRef.current.flyTo([res.coords.latitude, res.coords.longitude], 14, {
          duration: 1.5,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not fetch live location';
      setLocationError(msg);
      // Fall back to default centroid
      if (!userCoords) {
        setUserCoords(DEFAULT_COORDS);
      }
    } finally {
      setIsLocating(false);
    }
  }, [onLocationChange, userCoords]);

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const [initialLat, initialLng] = initialMapCenterRef.current;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: 13,
      zoomControl: false,
      attributionControl: false,
    });

    // Add CartoDB Voyager tiles (crisp modern street map resembling Google Maps)
    L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
      {
        maxZoom: 19,
        subdomains: 'abcd',
      }
    ).addTo(map);

    // Create layer groups for markers
    markersLayerRef.current = L.layerGroup().addTo(map);
    userMarkerLayerRef.current = L.layerGroup().addTo(map);

    mapRef.current = map;

    // Listen to user map movement
    map.on('moveend', () => {
      setHasMovedMap(true);
      setMapBounds(map.getBounds());
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []); // Run once on mount

  // Update User Marker Layer
  useEffect(() => {
    if (!mapRef.current || !userMarkerLayerRef.current) return;
    userMarkerLayerRef.current.clearLayers();

    if (userCoords) {
      const userHtml = `
        <div class="relative flex items-center justify-center -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <span class="absolute w-9 h-9 rounded-full bg-blue-500/25 animate-ping"></span>
          <span class="absolute w-6 h-6 rounded-full bg-blue-500/40"></span>
          <span class="w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-md"></span>
        </div>
      `;

      const userIcon = L.divIcon({
        className: 'user-live-pin',
        html: userHtml,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      L.marker([userCoords.latitude, userCoords.longitude], {
        icon: userIcon,
        zIndexOffset: 1000,
      })
        .bindTooltip('<b>Your Live Location</b>', { direction: 'top', offset: [0, -10] })
        .addTo(userMarkerLayerRef.current);
    }
  }, [userCoords]);

  // Update Station Pins on Map
  useEffect(() => {
    if (!mapRef.current || !markersLayerRef.current) return;
    markersLayerRef.current.clearLayers();

    filteredPumps.forEach((pump) => {
      if (!pump.latitude || !pump.longitude) return;

      const isSelected = pump.id === activePumpId;
      const brandStyle = BRAND_COLORS[pump.brand] || BRAND_COLORS.HP;

      const markerHtml = `
        <div class="group relative flex flex-col items-center -translate-x-1/2 -translate-y-full cursor-pointer transition-transform duration-200 ${
          isSelected ? 'scale-110 z-50' : 'hover:scale-105 z-10'
        }">
          <!-- Price/Rating Floating Chip -->
          <div class="mb-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold shadow-md flex items-center gap-1 whitespace-nowrap border ${
            isSelected
              ? 'bg-blue-600 text-white border-blue-700 ring-2 ring-blue-400/40'
              : 'bg-white text-slate-800 border-slate-200'
          }">
            <span class="w-1.5 h-1.5 rounded-full ${pump.isOpen ? 'bg-emerald-500' : 'bg-red-500'}"></span>
            <span>${pump.brand.slice(0, 4)}</span>
            <span class="text-slate-400">·</span>
            <span>★${pump.rating}</span>
          </div>

          <!-- Teardrop Pin -->
          <div class="w-8 h-8 rounded-full rounded-br-none rotate-45 flex items-center justify-center shadow-lg border-2 border-white transition-all" style="background-color: ${brandStyle.pinBg}">
            <div class="-rotate-45 flex items-center justify-center text-white font-black text-[9px] tracking-tight">
              ${brandStyle.label}
            </div>
          </div>
        </div>
      `;

      const customIcon = L.divIcon({
        className: 'station-map-pin',
        html: markerHtml,
        iconSize: [36, 44],
        iconAnchor: [18, 44],
      });

      const marker = L.marker([pump.latitude, pump.longitude], { icon: customIcon });

      marker.on('click', () => {
        setActivePumpId(pump.id);
        onSelectPump(pump.id);
        if (mapRef.current) {
          mapRef.current.panTo([pump.latitude!, pump.longitude!], {
            animate: true,
            duration: 0.8,
          });
        }
      });

      marker.addTo(markersLayerRef.current!);
    });
  }, [filteredPumps, activePumpId, onSelectPump]);

  // Center on a specific pump when activePumpId changes from external props
  const handleSelectPumpOnMap = (pump: PumpStation) => {
    setActivePumpId(pump.id);
    onSelectPump(pump.id);
    if (mapRef.current && pump.latitude && pump.longitude) {
      mapRef.current.panTo([pump.latitude, pump.longitude], {
        animate: true,
        duration: 0.8,
      });
    }
  };

  // Quick Preset Area Jump
  const handlePresetAreaJump = (hubName: string) => {
    const coords = CHENNAI_HUBS[hubName];
    if (coords && mapRef.current) {
      setUserCoords(coords);
      setLocationName(hubName);
      onLocationChange?.(hubName, coords);
      mapRef.current.flyTo([coords.latitude, coords.longitude], 13.5, { duration: 1.2 });
    }
  };

  return (
    <div className="relative w-full h-[620px] sm:h-[720px] rounded-3xl overflow-hidden border border-slate-200/90 shadow-lg bg-slate-100 flex flex-col">
      {/* ─── Top Floating Search & Filter Bar (Google Maps Style) ─── */}
      <div className="absolute top-3 inset-x-3 sm:inset-x-5 z-[500] flex flex-col gap-2 pointer-events-none">
        <div className="flex items-center gap-2 max-w-2xl pointer-events-auto">
          {/* Main Search Input */}
          <div className="relative flex-1 bg-white/95 backdrop-blur-md rounded-2xl shadow-md border border-slate-200/90 flex items-center px-3.5 py-2.5">
            <Search className="w-4 h-4 text-slate-400 shrink-0 mr-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search pumps by name, area, or brand (e.g. Anna Nagar, HP, Shell)..."
              className="w-full text-xs sm:text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none bg-transparent"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Live Location GPS Button */}
          <button
            onClick={handleFetchLiveLocation}
            disabled={isLocating}
            className={`flex items-center gap-1.5 px-4 py-2.5 rounded-2xl font-bold text-xs shadow-md border transition-all cursor-pointer whitespace-nowrap active:scale-95 ${
              userCoords
                ? 'bg-blue-600 text-white border-blue-700 hover:bg-blue-700 ring-2 ring-blue-400/30'
                : 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200'
            }`}
            title="Fetch your exact GPS location"
          >
            <Navigation className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : userCoords ? 'text-white' : 'text-blue-600'}`} />
            <span className="hidden sm:inline">{isLocating ? 'Locating...' : userCoords ? 'Live GPS Active' : 'Locate Me'}</span>
          </button>

          {/* Toggle Sidebar Button (Desktop) */}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="hidden lg:flex items-center gap-1 px-3 py-2.5 rounded-2xl bg-white text-slate-700 hover:bg-slate-50 border border-slate-200 shadow-md font-semibold text-xs cursor-pointer active:scale-95"
            title="Toggle Station List Panel"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
            <span>{sidebarOpen ? 'Hide List' : 'Show List'}</span>
          </button>
        </div>

        {/* Floating "Search this area" Button (appears after panning) */}
        {hasMovedMap && (
          <div className="flex justify-center pointer-events-auto">
            <button
              onClick={() => {
                setIsAreaFiltered(true);
                setHasMovedMap(false);
              }}
              className="px-4 py-1.5 rounded-full bg-white hover:bg-slate-50 text-blue-700 font-bold text-xs shadow-md border border-slate-200 flex items-center gap-2 cursor-pointer transition-all hover:scale-105 active:scale-95 animate-in fade-in zoom-in-95"
            >
              <Radio className="w-3.5 h-3.5 text-blue-600 animate-pulse" />
              <span>Search this area</span>
              {isAreaFiltered && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsAreaFiltered(false);
                  }}
                  className="ml-1 text-[10px] text-slate-400 hover:text-slate-700"
                >
                  ✕
                </span>
              )}
            </button>
          </div>
        )}

        {/* Quick Filter Chips (Pill Bar) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full pointer-events-auto no-scrollbar">
          {/* Preset Hub Dropdown Chips */}
          {['Anna Nagar, Chennai', 'Guindy, Chennai', 'Adyar, Chennai', 'OMR / Perungudi, Chennai', 'T. Nagar, Chennai'].map((hub) => (
            <button
              key={hub}
              onClick={() => handlePresetAreaJump(hub)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shadow-xs border transition-all cursor-pointer active:scale-95 ${
                locationName.includes(hub.split(',')[0])
                  ? 'bg-blue-600 text-white border-blue-700'
                  : 'bg-white/95 backdrop-blur-md text-slate-700 border-slate-200/90 hover:bg-slate-100'
              }`}
            >
              <MapPin className="w-2.5 h-2.5 inline mr-1" />
              {hub.split(',')[0]}
            </button>
          ))}

          {/* Fuel Filters */}
          {(['all', 'petrol', 'diesel', 'premium'] as (FuelType | 'all')[]).map((f) => (
            <button
              key={f}
              onClick={() => setFuelFilter(f)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider whitespace-nowrap shadow-xs border transition-all cursor-pointer active:scale-95 ${
                fuelFilter === f
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white/95 backdrop-blur-md text-slate-600 border-slate-200/90 hover:bg-slate-100'
              }`}
            >
              {f}
            </button>
          ))}

          {/* Brand Filters */}
          {[
            { label: 'All Brands', value: 'ALL' },
            { label: 'HP', value: 'HP' },
            { label: 'IOCL', value: 'IndianOil' },
            { label: 'BPCL', value: 'Bharat Petroleum' },
            { label: 'Shell', value: 'Shell' },
          ].map((b) => (
            <button
              key={b.value}
              onClick={() => setBrandFilter(b.value)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shadow-xs border transition-all cursor-pointer active:scale-95 ${
                brandFilter === b.value
                  ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                  : 'bg-white/95 backdrop-blur-md text-slate-600 border-slate-200/90 hover:bg-slate-100'
              }`}
            >
              {b.label}
            </button>
          ))}

          <button
            onClick={() => setOnlyOpen(!onlyOpen)}
            className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap shadow-xs border transition-all cursor-pointer active:scale-95 ${
              onlyOpen
                ? 'bg-emerald-600 text-white border-emerald-700'
                : 'bg-white/95 backdrop-blur-md text-slate-600 border-slate-200/90 hover:bg-slate-100'
            }`}
          >
            ● Open Now
          </button>
        </div>

        {/* Location error notice */}
        {locationError && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs px-3 py-1.5 rounded-xl shadow-sm flex items-center justify-between max-w-md pointer-events-auto">
            <span>{locationError}</span>
            <button onClick={() => setLocationError(null)} className="font-bold text-amber-700 ml-2">✕</button>
          </div>
        )}
      </div>

      {/* ─── Map Surface & Left Station Sidebar ─── */}
      <div className="relative flex-1 flex overflow-hidden">
        {/* Left Floating Station List (Desktop Google Maps Side-Rail) */}
        {sidebarOpen && (
          <div className="hidden lg:flex w-84 xl:w-96 bg-white/95 backdrop-blur-md border-r border-slate-200 z-[400] flex-col justify-between overflow-hidden shadow-xl mt-20 mb-3 ml-3 rounded-2xl">
            <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">Area Stations</span>
                <h4 className="text-xs font-bold text-slate-900">
                  {filteredPumps.length} Pumps Near {locationName.split(',')[0]}
                </h4>
              </div>
              <span className="text-[11px] font-mono-nums font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                Live Forecourt
              </span>
            </div>

            {/* Scrollable Pump Items */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1">
              {filteredPumps.map((pump) => {
                const isSelected = pump.id === activePumpId;
                return (
                  <div
                    key={pump.id}
                    onClick={() => handleSelectPumpOnMap(pump)}
                    className={`p-3 rounded-xl cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-blue-50/80 border border-blue-300 ring-1 ring-blue-500/20 shadow-xs'
                        : 'hover:bg-slate-50 border border-transparent'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                          {pump.brand}
                        </span>
                        <h5 className="text-xs font-bold text-slate-900 truncate">{pump.name}</h5>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">{pump.address}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono-nums font-bold text-xs text-blue-700 block">
                          {pump.distanceKm} km
                        </span>
                        <span className="text-[10px] font-semibold text-amber-600 flex items-center justify-end gap-0.5">
                          <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                          {pump.rating}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px]">
                      <span className="text-emerald-700 font-semibold flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        {pump.availableSlotsCount} slots open
                      </span>
                      <span className="text-blue-700 font-bold hover:underline">
                        View details →
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Leaflet Map Canvas */}
        <div ref={mapContainerRef} className="w-full h-full flex-1 z-0 outline-none" />

        {/* ─── Map Controls in Bottom Right ─── */}
        <div className="absolute right-4 bottom-24 sm:bottom-6 z-[500] flex flex-col gap-2">
          {/* Zoom Controls */}
          <div className="bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden flex flex-col">
            <button
              onClick={() => mapRef.current?.zoomIn()}
              className="w-10 h-10 flex items-center justify-center text-slate-700 hover:bg-slate-100 font-bold text-lg border-b border-slate-100 transition-colors cursor-pointer"
              title="Zoom In"
            >
              +
            </button>
            <button
              onClick={() => mapRef.current?.zoomOut()}
              className="w-10 h-10 flex items-center justify-center text-slate-700 hover:bg-slate-100 font-bold text-lg transition-colors cursor-pointer"
              title="Zoom Out"
            >
              −
            </button>
          </div>

          {/* Quick Recentering GPS Button */}
          <button
            onClick={handleFetchLiveLocation}
            className="w-10 h-10 rounded-2xl bg-white hover:bg-slate-50 text-blue-600 flex items-center justify-center shadow-lg border border-slate-200 transition-all cursor-pointer active:scale-95"
            title="Recenter on Live Location"
          >
            <Compass className={`w-5 h-5 ${isLocating ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* ─── Bottom Floating Station Card (Google Maps Bottom Sheet) ─── */}
        {selectedPump && (
          <div className="absolute bottom-3 inset-x-3 sm:inset-x-auto sm:right-16 sm:left-auto sm:w-[420px] z-[500] bg-white/95 backdrop-blur-md rounded-3xl border border-slate-200 shadow-2xl p-4 sm:p-5 transition-all animate-in slide-in-from-bottom-4">
            {/* Top Row: Brand & Close */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center font-black text-xs text-white shrink-0 shadow-sm"
                  style={{ backgroundColor: BRAND_COLORS[selectedPump.brand]?.pinBg || '#2563EB' }}
                >
                  {selectedPump.brand.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      {selectedPump.brand} Express Bay
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.2 rounded-full border ${
                        selectedPump.isOpen
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-red-50 text-red-700 border-red-200'
                      }`}
                    >
                      {selectedPump.isOpen ? 'Open 24/7' : 'Closed'}
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate mt-0.5">
                    {selectedPump.name}
                  </h3>
                </div>
              </div>

              <button
                onClick={() => {
                  window.open(
                    `https://maps.google.com/?q=${encodeURIComponent(selectedPump.address)}`,
                    '_blank'
                  );
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-blue-600 hover:bg-slate-100 transition-colors"
                title="Open in Google Maps"
              >
                <ExternalLink className="w-4 h-4" />
              </button>
            </div>

            {/* Address & Live Distance */}
            <p className="text-xs text-slate-500 mt-2 flex items-center gap-1 truncate">
              <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate">{selectedPump.address}</span>
            </p>

            {/* Stats Row */}
            <div className="grid grid-cols-3 gap-2 my-3 p-2.5 bg-slate-50 rounded-2xl border border-slate-100 text-center">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Distance</span>
                <span className="text-xs font-extrabold text-slate-900 font-mono-nums mt-0.5 block">
                  {selectedPump.distanceKm} km
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Rating</span>
                <span className="text-xs font-extrabold text-amber-600 font-mono-nums mt-0.5 flex items-center justify-center gap-0.5">
                  <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                  {selectedPump.rating}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Slots Left</span>
                <span className="text-xs font-extrabold text-emerald-700 font-mono-nums mt-0.5 flex items-center justify-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  {selectedPump.availableSlotsCount}
                </span>
              </div>
            </div>

            {/* Fuel Prices Preview Chip Row */}
            {stationPrices.length > 0 && (
              <div className="flex items-center gap-1.5 mb-3 overflow-x-auto pb-1 text-[11px] font-mono-nums">
                {stationPrices.slice(0, 3).map((item) => (
                  <div
                    key={item.fuelType}
                    className="px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-slate-800 flex items-center gap-1.5 shadow-2xs shrink-0"
                  >
                    <span className="font-bold text-[10px] text-slate-400 uppercase">
                      {item.fuelType.replace('PREMIUM_PETROL', 'XP95')}
                    </span>
                    <strong className="text-slate-900 font-bold">₹{item.pricePerLitre.toFixed(2)}</strong>
                  </div>
                ))}
              </div>
            )}

            {/* Action CTA Buttons */}
            <div className="flex items-center gap-2 pt-1">
              <Button
                size="md"
                className="flex-1 font-bold shadow-md"
                onClick={() => {
                  if (onProceedToBooking) {
                    onProceedToBooking(selectedPump);
                  } else {
                    onSelectPump(selectedPump.id);
                  }
                }}
                rightIcon={<ChevronRight className="w-4 h-4" />}
              >
                Reserve Slot at {selectedPump.brand}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
