import React from 'react';
import { Search, MapPin, Star, List, ArrowLeft, ArrowRight, Map as MapIcon, Compass } from 'lucide-react';
import { PumpStation, FuelType, FuelPriceItem } from '../../types';
import { storageService } from '../../services/storage';
import { api } from '../../services/api';
import { Button } from '../common/Button';
import { PumpRadarMap } from './PumpRadarMap';
import { FuelPriceDisplay } from '../fuel-prices/FuelPriceDisplay';
import { calculateDistance, Coordinates } from '../../services/geolocation';

interface PumpListScreenProps {
  onBack: () => void;
  onSelectPump: (pumpId: string) => void;
  initialViewMode?: 'list' | 'radar';
  currentLocation?: string;
  userCoords?: Coordinates;
  onLocationChange?: (locationName: string, coords?: Coordinates) => void;
}

export const PumpListScreen: React.FC<PumpListScreenProps> = ({
  onBack,
  onSelectPump,
  initialViewMode = 'list',
  currentLocation = 'Set Location',
  userCoords,
  onLocationChange,
}) => {
  const [pumps, setPumps] = React.useState<PumpStation[]>(() =>
    storageService.getPumps().filter(p => p.approvalStatus === 'APPROVED')
  );
  const [stationPrices, setStationPrices] = React.useState<Record<string, FuelPriceItem[]>>({});
  const [search, setSearch] = React.useState('');
  const [viewMode, setViewMode] = React.useState<'list' | 'radar'>(initialViewMode);
  const [radiusFilter, setRadiusFilter] = React.useState<'2km' | '3km' | '5km' | 'all'>('5km');
  const [selectedBrand, setSelectedBrand] = React.useState<string>('ALL');
  const [selectedFuel, setSelectedFuel] = React.useState<string>('ALL');
  const [onlyOpen, setOnlyOpen] = React.useState(false);
  const [sortBy, setSortBy] = React.useState<'distance' | 'rating' | 'slots'>('distance');

  const activeCoords = userCoords;

  const [prevInitialViewMode, setPrevInitialViewMode] = React.useState(initialViewMode);
  if (prevInitialViewMode !== initialViewMode) {
    setPrevInitialViewMode(initialViewMode);
    setViewMode(initialViewMode);
  }

  React.useEffect(() => {
    let isMounted = true;
    const loadStations = async () => {
      try {
        if (activeCoords) {
          const nearby = await api.getNearbyPumps({
            lat: activeCoords.latitude,
            lng: activeCoords.longitude,
            radiusKm: radiusFilter === '2km' ? 2 : radiusFilter === '3km' ? 3 : radiusFilter === '5km' ? 5 : 15,
          });
          if (isMounted && Array.isArray(nearby)) {
            setPumps(nearby.filter(p => p.approvalStatus === 'APPROVED' || p.isPartner === false || p.approvalStatus === 'EXTERNAL'));
            const priceMap: Record<string, FuelPriceItem[]> = {};
            nearby.forEach((p: any) => {
              if (Array.isArray(p.fuelPrices) && p.fuelPrices.length > 0) {
                priceMap[p.id] = p.fuelPrices;
              }
            });
            setStationPrices(priceMap);
          }
        } else {
          const partnerOnly = await api.getPumps();
          if (isMounted && Array.isArray(partnerOnly)) {
            setPumps(partnerOnly.filter(p => p.approvalStatus === 'APPROVED'));
          }
        }
      } catch {
        // Retain current pumps if transient fetch error occurs
      }
    };
    loadStations();

    const unsub = storageService.subscribe(() => {
      setPumps(storageService.getPumps().filter(p => p.approvalStatus === 'APPROVED'));
    });
    return () => {
      isMounted = false;
      unsub();
    };
  }, [activeCoords, radiusFilter]);

  // Compute dynamic real-time distance from user coordinates
  const pumpsWithDistance = React.useMemo(() => {
    return pumps.map((p) => {
      if (p.latitude && p.longitude && activeCoords) {
        const dist = calculateDistance(activeCoords.latitude, activeCoords.longitude, p.latitude, p.longitude);
        return { ...p, distanceKm: dist };
      }
      return p;
    });
  }, [pumps, activeCoords]);

  const stationsWithin2kmCount = React.useMemo(() => {
    return pumpsWithDistance.filter(p => p.distanceKm <= 2.0).length;
  }, [pumpsWithDistance]);

  const stationsWithin3kmCount = React.useMemo(() => {
    return pumpsWithDistance.filter(p => p.distanceKm <= 3.0).length;
  }, [pumpsWithDistance]);

  const stationsWithin5kmCount = React.useMemo(() => {
    return pumpsWithDistance.filter(p => p.distanceKm <= 5.0).length;
  }, [pumpsWithDistance]);

  const filteredPumps = pumpsWithDistance
    .filter(p => {
      const matchSearch =
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.area.toLowerCase().includes(search.toLowerCase()) ||
        p.brand.toLowerCase().includes(search.toLowerCase());
      const matchBrand = selectedBrand === 'ALL' || p.brand === selectedBrand;
      const matchFuel = selectedFuel === 'ALL' || p.fuels.includes(selectedFuel as FuelType);
      const matchOpen = !onlyOpen || p.isOpen === true;
      const dist = p.distanceKm ?? 9999;
      const matchRadius =
        radiusFilter === 'all' || !activeCoords
          ? true
          : radiusFilter === '2km'
          ? dist <= 2.0
          : radiusFilter === '3km'
          ? dist <= 3.0
          : dist <= 5.0;
      return matchSearch && matchBrand && matchFuel && matchOpen && matchRadius;
    })
    .sort((a, b) => {
      if (sortBy === 'distance') return (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999);
      if (sortBy === 'rating') return (b.rating ?? 0) - (a.rating ?? 0);
      return (b.availableSlotsCount ?? 0) - (a.availableSlotsCount ?? 0);
    });

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-24 md:pb-12 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 shadow-xs cursor-pointer"
            aria-label="Back to home"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Partner Petrol Stations</h1>
            <p className="text-xs sm:text-sm text-slate-500">{filteredPumps.length} authorized forecourt stations with reserved express bays</p>
          </div>
        </div>

        {/* View Mode Switcher */}
        <div className="flex items-center bg-slate-100/90 border border-slate-200/90 rounded-xl p-1 self-start sm:self-auto shadow-2xs">
          <button
            onClick={() => setViewMode('list')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'list'
                ? 'bg-white text-blue-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>List View</span>
          </button>
          <button
            onClick={() => setViewMode('radar')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'radar'
                ? 'bg-white text-blue-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5 text-blue-600" />
            <span>Interactive Map</span>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse ml-0.5"></span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
        {/* Search Input */}
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by station name, area (Anna Nagar, Guindy, Adyar, OMR), or oil company..."
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-11 pr-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition-all shadow-2xs"
          />
        </div>

        {/* Radius Filter Strip (2km, 3km, 5km, All) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs pt-1 border-b border-slate-100 pb-2">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider shrink-0 flex items-center gap-1">
            <Compass className="w-3.5 h-3.5 text-blue-600" />
            <span>Radius:</span>
          </span>
          <button
            onClick={() => setRadiusFilter('2km')}
            className={`px-3 py-1.5 rounded-lg font-bold whitespace-nowrap border transition-all cursor-pointer flex items-center gap-1.5 ${
              radiusFilter === '2km'
                ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {radiusFilter === '2km' && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>}
            <span>≤ 2 km ({stationsWithin2kmCount})</span>
          </button>
          <button
            onClick={() => setRadiusFilter('3km')}
            className={`px-3 py-1.5 rounded-lg font-bold whitespace-nowrap border transition-all cursor-pointer flex items-center gap-1.5 ${
              radiusFilter === '3km'
                ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {radiusFilter === '3km' && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>}
            <span>≤ 3 km ({stationsWithin3kmCount})</span>
          </button>
          <button
            onClick={() => setRadiusFilter('5km')}
            className={`px-3 py-1.5 rounded-lg font-bold whitespace-nowrap border transition-all cursor-pointer flex items-center gap-1.5 ${
              radiusFilter === '5km'
                ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
            }`}
          >
            {radiusFilter === '5km' && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>}
            <span>≤ 5 km ({stationsWithin5kmCount})</span>
          </button>
          <button
            onClick={() => setRadiusFilter('all')}
            className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap border transition-all cursor-pointer ${
              radiusFilter === 'all'
                ? 'bg-blue-600 text-white border-blue-700 shadow-xs font-bold'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            All Forecourts ({pumpsWithDistance.length})
          </button>
        </div>

        {/* Secondary Filters Strip (Sort, Brand, Fuel, Open) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs pt-1">
          <select
            value={sortBy}
            onChange={(e: any) => setSortBy(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-slate-700 font-semibold focus:outline-none focus:border-blue-600 shadow-2xs cursor-pointer"
          >
            <option value="distance">Nearest Distance</option>
            <option value="rating">Top Rated</option>
            <option value="slots">Most Available Slots</option>
          </select>

          {['ALL', 'HP', 'IndianOil', 'Bharat Petroleum', 'Shell'].map((brand) => (
            <button
              key={brand}
              onClick={() => setSelectedBrand(brand)}
              className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap border transition-all cursor-pointer ${
                selectedBrand === brand
                  ? 'bg-blue-50 text-blue-700 border-blue-200 font-bold'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {brand === 'ALL' ? 'All Brands' : brand}
            </button>
          ))}

          {['ALL', 'petrol', 'diesel', 'premium'].map((fuel) => (
            <button
              key={fuel}
              onClick={() => setSelectedFuel(fuel)}
              className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap border transition-all capitalize cursor-pointer ${
                selectedFuel === fuel
                  ? 'bg-blue-50 text-blue-700 border-blue-200 font-bold'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {fuel === 'ALL' ? 'Any Fuel' : fuel}
            </button>
          ))}

          <button
            onClick={() => setOnlyOpen(!onlyOpen)}
            className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap border transition-all cursor-pointer ${
              onlyOpen
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 font-bold'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Open Only
          </button>
        </div>
      </div>

      {/* Interactive Map View vs Card Grid */}
      {viewMode === 'radar' ? (
        <PumpRadarMap
          pumps={pumpsWithDistance}
          selectedPumpId={filteredPumps[0]?.id || pumpsWithDistance[0]?.id}
          onSelectPump={onSelectPump}
          onProceedToBooking={(pump) => onSelectPump(pump.id)}
          currentLocation={currentLocation}
          userCoords={activeCoords}
          onLocationChange={onLocationChange}
        />
      ) : (
        /* List View */
        <div>
          {filteredPumps.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-4">
              <p className="text-base text-slate-600 font-medium">
                {radiusFilter === '5km'
                  ? `No partner petrol stations found within 5 km of ${currentLocation}.`
                  : 'No petrol stations match your active filters.'}
              </p>
              <div className="flex items-center justify-center gap-3">
                {radiusFilter === '5km' && (
                  <Button
                    size="sm"
                    onClick={() => setRadiusFilter('all')}
                  >
                    Expand to All Forecourts
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setRadiusFilter('all');
                    setSelectedBrand('ALL');
                    setSelectedFuel('ALL');
                    setOnlyOpen(false);
                    setSearch('');
                  }}
                >
                  Reset All Filters
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredPumps.map((pump) => {
                const isExternal = pump.isPartner === false || pump.bookingAvailable === false || pump.approvalStatus === 'EXTERNAL';
                return (
                <div
                  key={pump.id}
                  onClick={() => {
                    if (!isExternal) onSelectPump(pump.id);
                  }}
                  className={`surface-card p-5 flex flex-col justify-between group transition-all ${
                    isExternal ? 'bg-slate-50/80 border-slate-200' : 'surface-card-hover cursor-pointer'
                  }`}
                >
                  <div>
                    {/* Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-14 h-14 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 relative flex items-center justify-center font-bold text-slate-700 text-sm shadow-2xs">
                          <span>{pump.brand.slice(0, 2).toUpperCase()}</span>
                          {pump.imageUrl && (
                            <img
                              src={pump.imageUrl}
                              alt={pump.name}
                              className="absolute inset-0 w-full h-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              {pump.brand}
                            </span>
                            {isExternal ? (
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-slate-200 text-slate-700">
                                External
                              </span>
                            ) : (
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                Partner
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                            {pump.name}
                          </h3>
                          <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 font-mono-nums">
                            {pump.rating != null && (
                              <>
                                <span className="flex items-center gap-1 text-amber-600 font-semibold">
                                  <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                                  {pump.rating} {pump.totalReviews ? `(${pump.totalReviews})` : ''}
                                </span>
                                <span>·</span>
                              </>
                            )}
                            <span>{pump.distanceKm != null ? `${pump.distanceKm} km` : 'Distance N/A'}</span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                          pump.isOpen === true
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : pump.isOpen === false
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {pump.isOpen === true ? 'Open' : pump.isOpen === false ? 'Closed' : 'Hours N/A'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500 mt-3 flex items-center gap-1 line-clamp-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{pump.address || pump.area}</span>
                    </p>

                    {/* Slot Availability Row */}
                    {isExternal ? (
                      <div className="mt-3.5 bg-amber-50/70 px-3.5 py-2.5 rounded-xl border border-amber-200 text-[11px] text-amber-900 font-medium">
                        FuelSlot booking unavailable — external map station
                      </div>
                    ) : (
                      <div className="mt-3.5 flex items-center justify-between bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-100 text-xs">
                        <div className="flex items-center gap-2 text-slate-700">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          <span className="font-bold text-slate-900 font-mono-nums">{pump.availableSlotsCount} slots</span>
                          <span className="text-slate-500">today</span>
                        </div>
                        <span className="text-slate-500 text-[11px]">~{pump.approxServiceTime}</span>
                      </div>
                    )}
                  </div>

                  {/* Prices & Action Button */}
                  <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between">
                    {isExternal ? (
                      <>
                        <span className="text-[11px] text-slate-500">Live prices unavailable</span>
                        <span className="text-[11px] font-semibold text-slate-400">Discovery Only</span>
                      </>
                    ) : (
                      <>
                        <FuelPriceDisplay
                          prices={pump.fuelPrices || (stationPrices[pump.id] || [])}
                          variant="compact"
                        />
                        <Button size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                          Select Slots
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
