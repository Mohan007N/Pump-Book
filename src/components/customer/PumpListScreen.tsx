import React from 'react';
import { Search, MapPin, Star, List, ArrowLeft, ArrowRight, Map as MapIcon, Compass, RefreshCw, AlertCircle } from 'lucide-react';
import { PumpStation, FuelType, FuelPriceItem } from '../../types';
import { api } from '../../services/api';
import { Button } from '../common/Button';
import { PumpRadarMap, RadiusFilterOption, StationDiscoveryDiagnostics } from './PumpRadarMap';
import { FuelPriceDisplay } from '../fuel-prices/FuelPriceDisplay';
import { calculateDistance, Coordinates } from '../../services/geolocation';
import { StationVerificationModal } from '../owner/StationVerificationModal';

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
  const [pumps, setPumps] = React.useState<PumpStation[]>([]);
  const [stationPrices, setStationPrices] = React.useState<Record<string, FuelPriceItem[]>>({});
  const [search, setSearch] = React.useState('');
  const [viewMode, setViewMode] = React.useState<'list' | 'radar'>(initialViewMode);
  const [radiusFilter, setRadiusFilter] = React.useState<RadiusFilterOption>('5km');
  const [selectedBrand, setSelectedBrand] = React.useState<string>('ALL');
  const [selectedFuel, setSelectedFuel] = React.useState<string>('ALL');
  const [onlyOpen, setOnlyOpen] = React.useState(false);
  const [sortBy, setSortBy] = React.useState<'distance' | 'rating' | 'slots'>('distance');
  const [isLoadingStations, setIsLoadingStations] = React.useState<boolean>(true);
  const [discoveryError, setDiscoveryError] = React.useState<string | null>(null);
  const [discoveryDiagnostics, setDiscoveryDiagnostics] = React.useState<StationDiscoveryDiagnostics | null>(null);
  const [claimTarget, setClaimTarget] = React.useState<PumpStation | null>(null);
  const isOwnerAccount = api.getStoredUser()?.role === 'owner';

  const activeCoords = userCoords;

  const [prevInitialViewMode, setPrevInitialViewMode] = React.useState(initialViewMode);
  if (prevInitialViewMode !== initialViewMode) {
    setPrevInitialViewMode(initialViewMode);
    setViewMode(initialViewMode);
  }

  const radiusKmValue = React.useMemo(() => {
    if (radiusFilter === '2km') return 2;
    if (radiusFilter === '3km') return 3;
    if (radiusFilter === '5km') return 5;
    if (radiusFilter === '10km') return 10;
    if (radiusFilter === '15km') return 15;
    return 25;
  }, [radiusFilter]);

  const loadStations = React.useCallback(async () => {
    setIsLoadingStations(true);
    setDiscoveryError(null);
    try {
      if (activeCoords) {
        const res = await api.discoverNearbyPumps({
          lat: activeCoords.latitude,
          lng: activeCoords.longitude,
          radiusKm: radiusKmValue,
        });
        const stations = Array.isArray(res?.stations) ? res.stations : [];
        setPumps(
          stations.filter(
            p => p.approvalStatus === 'APPROVED' || p.isPartner === false || p.approvalStatus === 'EXTERNAL'
          )
        );
        setDiscoveryDiagnostics(res?.diagnostics || null);
        const priceMap: Record<string, FuelPriceItem[]> = {};
        stations.forEach((p: any) => {
          if (Array.isArray(p.fuelPrices) && p.fuelPrices.length > 0) {
            priceMap[p.id] = p.fuelPrices;
          }
        });
        setStationPrices(priceMap);
      } else {
        const partnerOnly = await api.getPumps();
        const approved = Array.isArray(partnerOnly)
          ? partnerOnly.filter(p => p.approvalStatus === 'APPROVED')
          : [];
        setPumps(approved);
        setDiscoveryDiagnostics(null);
      }
    } catch (err: any) {
      setPumps([]);
      setDiscoveryDiagnostics(null);
      setDiscoveryError(err?.message || 'Unable to discover nearby fuel stations right now. Please retry.');
    } finally {
      setIsLoadingStations(false);
    }
  }, [activeCoords, radiusKmValue]);

  React.useEffect(() => {
    loadStations();
  }, [loadStations]);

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
    return pumpsWithDistance.filter(p => (p.distanceKm ?? 9999) <= 2.0).length;
  }, [pumpsWithDistance]);

  const stationsWithin3kmCount = React.useMemo(() => {
    return pumpsWithDistance.filter(p => (p.distanceKm ?? 9999) <= 3.0).length;
  }, [pumpsWithDistance]);

  const stationsWithin5kmCount = React.useMemo(() => {
    return pumpsWithDistance.filter(p => (p.distanceKm ?? 9999) <= 5.0).length;
  }, [pumpsWithDistance]);

  const stationsWithin10kmCount = React.useMemo(() => {
    return pumpsWithDistance.filter(p => (p.distanceKm ?? 9999) <= 10.0).length;
  }, [pumpsWithDistance]);

  const stationsWithin15kmCount = React.useMemo(() => {
    return pumpsWithDistance.filter(p => (p.distanceKm ?? 9999) <= 15.0).length;
  }, [pumpsWithDistance]);

  const filteredPumps = React.useMemo(() => {
    return pumpsWithDistance
      .filter(p => {
        const matchSearch =
          p.name.toLowerCase().includes(search.toLowerCase()) ||
          p.area.toLowerCase().includes(search.toLowerCase()) ||
          p.brand.toLowerCase().includes(search.toLowerCase());
        const matchBrand = selectedBrand === 'ALL' || p.brand === selectedBrand;
        const matchFuel = selectedFuel === 'ALL' || (p.fuels || []).includes(selectedFuel as FuelType);
        const matchOpen = !onlyOpen || p.isOpen === true;
        const dist = p.distanceKm ?? 9999;
        const matchRadius =
          radiusFilter === 'all' || !activeCoords
            ? true
            : radiusFilter === '2km'
            ? dist <= 2.0
            : radiusFilter === '3km'
            ? dist <= 3.0
            : radiusFilter === '5km'
            ? dist <= 5.0
            : radiusFilter === '10km'
            ? dist <= 10.0
            : dist <= 15.0;
        return matchSearch && matchBrand && matchFuel && matchOpen && matchRadius;
      })
      .sort((a, b) => {
        if (sortBy === 'distance') return (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999);
        if (sortBy === 'rating') return (b.rating ?? 0) - (a.rating ?? 0);
        return (b.availableSlotsCount ?? 0) - (a.availableSlotsCount ?? 0);
      });
  }, [pumpsWithDistance, search, selectedBrand, selectedFuel, onlyOpen, radiusFilter, activeCoords, sortBy]);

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
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Nearby Petrol Stations</h1>
            <p className="text-xs sm:text-sm text-slate-500">
              {filteredPumps.length} station(s) around {currentLocation} · Live FuelSlot partners &amp; surrounding map stations
            </p>
          </div>
        </div>

        {/* View Mode Switcher & Refresh */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={loadStations}
            disabled={isLoadingStations}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-2xs flex items-center gap-1.5 cursor-pointer"
            title="Refresh live stations"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isLoadingStations ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <div className="flex items-center bg-slate-100/90 border border-slate-200/90 rounded-xl p-1 shadow-2xs">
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

        {/* Radius Filter Strip (2km, 3km, 5km, 10km, 15km, All) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs pt-1 border-b border-slate-100 pb-2">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider shrink-0 flex items-center gap-1">
            <Compass className="w-3.5 h-3.5 text-blue-600" />
            <span>Radius:</span>
          </span>
          {([
            { id: '2km', label: `≤ 2 km (${stationsWithin2kmCount})` },
            { id: '3km', label: `≤ 3 km (${stationsWithin3kmCount})` },
            { id: '5km', label: `≤ 5 km (${stationsWithin5kmCount})` },
            { id: '10km', label: `≤ 10 km (${stationsWithin10kmCount})` },
            { id: '15km', label: `≤ 15 km (${stationsWithin15kmCount})` },
            { id: 'all', label: `All (${pumpsWithDistance.length})` },
          ] as { id: RadiusFilterOption; label: string }[]).map((opt) => (
            <button
              key={opt.id}
              onClick={() => setRadiusFilter(opt.id)}
              className={`px-3 py-1.5 rounded-lg font-bold whitespace-nowrap border transition-all cursor-pointer flex items-center gap-1.5 ${
                radiusFilter === opt.id
                  ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {radiusFilter === opt.id && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>}
              <span>{opt.label}</span>
            </button>
          ))}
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

      {/* Provider Diagnostics & Honest Error Banner */}
      {discoveryError && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-900">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Live Station Discovery Failed</p>
              <p className="text-rose-700 mt-0.5">{discoveryError}</p>
            </div>
          </div>
          <Button size="sm" onClick={loadStations}>Retry</Button>
        </div>
      )}

      {!discoveryError && discoveryDiagnostics?.degraded && discoveryDiagnostics?.summary && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Live External Provider Notice: </span>
            <span>{discoveryDiagnostics.summary}</span>
          </div>
        </div>
      )}

      {/* Interactive Map View vs Card Grid */}
      {viewMode === 'radar' ? (
        <PumpRadarMap
          pumps={filteredPumps}
          selectedPumpId={filteredPumps[0]?.id}
          onSelectPump={onSelectPump}
          onProceedToBooking={(pump) => onSelectPump(pump.id)}
          currentLocation={currentLocation}
          userCoords={activeCoords}
          onLocationChange={onLocationChange}
          radiusFilter={radiusFilter}
          onRadiusChange={setRadiusFilter}
          discoveryDiagnostics={discoveryDiagnostics}
          discoveryError={discoveryError}
          isLoadingStations={isLoadingStations}
          onRefreshStations={loadStations}
          onClaimStation={isOwnerAccount ? (pump) => setClaimTarget(pump) : undefined}
        />
      ) : (
        /* List View */
        <div>
          {isLoadingStations && filteredPumps.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-3">
              <RefreshCw className="w-6 h-6 text-blue-600 animate-spin mx-auto" />
              <p className="text-sm font-semibold text-slate-700">Discovering surrounding petrol stations around {currentLocation}…</p>
            </div>
          ) : filteredPumps.length === 0 ? (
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
                      isOwnerAccount ? (
                        pump.claimStatus && pump.claimStatus !== 'UNCLAIMED' ? (
                          <div className="w-full flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-500">Verification Status</span>
                            <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                              Claim: {pump.claimStatus.replace(/_/g, ' ')}
                            </span>
                          </div>
                        ) : (
                          <div className="w-full flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-500">Unclaimed Station</span>
                            <Button
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setClaimTarget(pump);
                              }}
                              rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                            >
                              Claim This Petrol Bunk
                            </Button>
                          </div>
                        )
                      ) : (
                        <>
                          <span className="text-[11px] text-slate-500">Live prices unavailable</span>
                          <span className="text-[11px] font-semibold text-slate-400">Discovery Only</span>
                        </>
                      )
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

      {isOwnerAccount && (
        <StationVerificationModal
          isOpen={!!claimTarget}
          initialMode="claim"
          initialExternalStation={claimTarget}
          onClose={() => setClaimTarget(null)}
          onSuccess={() => {
            setClaimTarget(null);
            loadStations();
          }}
        />
      )}
    </div>
  );
};
