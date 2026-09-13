import React from 'react';
import { Search, MapPin, Star, Map, List, ArrowLeft, ArrowRight } from 'lucide-react';
import { PumpStation, FuelType } from '../../types';
import { storageService } from '../../services/storage';
import { Button } from '../common/Button';

interface PumpListScreenProps {
  onBack: () => void;
  onSelectPump: (pumpId: string) => void;
}

export const PumpListScreen: React.FC<PumpListScreenProps> = ({
  onBack,
  onSelectPump,
}) => {
  const [pumps, setPumps] = React.useState<PumpStation[]>([]);
  const [search, setSearch] = React.useState('');
  const [viewMode, setViewMode] = React.useState<'list' | 'map'>('list');
  const [selectedBrand, setSelectedBrand] = React.useState<string>('ALL');
  const [selectedFuel, setSelectedFuel] = React.useState<string>('ALL');
  const [onlyOpen, setOnlyOpen] = React.useState(false);
  const [sortBy, setSortBy] = React.useState<'distance' | 'rating' | 'slots'>('distance');
  const [activeMapPumpId, setActiveMapPumpId] = React.useState<string | null>(null);

  React.useEffect(() => {
    const list = storageService.getPumps().filter(p => p.approvalStatus === 'APPROVED');
    setPumps(list);
    if (list.length > 0) setActiveMapPumpId(list[0].id);
  }, []);

  const filteredPumps = pumps
    .filter(p => {
      const matchSearch =
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.area.toLowerCase().includes(search.toLowerCase()) ||
        p.brand.toLowerCase().includes(search.toLowerCase());
      const matchBrand = selectedBrand === 'ALL' || p.brand === selectedBrand;
      const matchFuel = selectedFuel === 'ALL' || p.fuels.includes(selectedFuel as FuelType);
      const matchOpen = !onlyOpen || p.isOpen;
      return matchSearch && matchBrand && matchFuel && matchOpen;
    })
    .sort((a, b) => {
      if (sortBy === 'distance') return a.distanceKm - b.distanceKm;
      if (sortBy === 'rating') return b.rating - a.rating;
      return b.availableSlotsCount - a.availableSlotsCount;
    });

  const activeMapPump = pumps.find(p => p.id === activeMapPumpId) || pumps[0];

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
        <div className="flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5 self-start sm:self-auto">
          <button
            onClick={() => setViewMode('list')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'list'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>List View</span>
          </button>
          <button
            onClick={() => setViewMode('map')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'map'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Map className="w-3.5 h-3.5" />
            <span>Map View</span>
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

        {/* Filters Strip */}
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

      {/* Map View (Split-Screen on Desktop) */}
      {viewMode === 'map' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7/12: Interactive Map Graphic */}
          <div className="lg:col-span-7 relative w-full h-[400px] lg:h-[520px] rounded-2xl bg-slate-100 border border-slate-200 overflow-hidden shadow-xs flex items-center justify-center">
            {/* Street Map Simulation Graphic */}
            <svg className="absolute inset-0 w-full h-full" xmlns="http://www.w3.org/2000/svg">
              <rect width="100%" height="100%" fill="#F8FAFC" />
              <path d="M0 120 Q 200 90, 450 180 T 900 220" stroke="#CBD5E1" strokeWidth="16" fill="none" />
              <path d="M260 0 Q 280 200, 240 550" stroke="#CBD5E1" strokeWidth="14" fill="none" />
              <path d="M120 400 L 700 60" stroke="#E2E8F0" strokeWidth="10" fill="none" />
              <circle cx="280" cy="200" r="140" stroke="#93C5FD" strokeWidth="1" strokeDasharray="4 4" fill="none" opacity="0.5" />
              <circle cx="280" cy="200" r="240" stroke="#93C5FD" strokeWidth="1" strokeDasharray="4 4" fill="none" opacity="0.3" />
            </svg>

            {/* Current User Location Pin */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center z-10">
              <div className="w-5 h-5 rounded-full bg-blue-600 border-3 border-white shadow-md animate-pulse" />
              <span className="text-[11px] font-bold text-slate-800 bg-white px-2.5 py-1 rounded-md shadow-xs border border-slate-200 mt-1.5">
                Your GPS (Anna Nagar)
              </span>
            </div>

            {/* Station Map Pins */}
            {filteredPumps.map((pump, i) => {
              const offsets = [
                { top: '30%', left: '32%' },
                { top: '65%', left: '70%' },
                { top: '35%', left: '74%' },
                { top: '78%', left: '28%' },
                { top: '48%', left: '20%' },
              ];
              const pos = offsets[i % offsets.length];
              const isSelected = activeMapPumpId === pump.id;

              return (
                <button
                  key={pump.id}
                  onClick={() => setActiveMapPumpId(pump.id)}
                  style={{ top: pos.top, left: pos.left }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer transition-all z-20 ${
                    isSelected ? 'scale-115 z-30' : 'hover:scale-105 opacity-90'
                  }`}
                >
                  <div
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold shadow-md flex items-center gap-1.5 border ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-700 ring-2 ring-blue-300'
                        : 'bg-white text-slate-800 border-slate-200 hover:border-blue-400'
                    }`}
                  >
                    <span>{pump.brand}</span>
                    <span className="text-[10px] opacity-80">· ₹{pump.prices.petrol}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right 5/12: Station Details Card in Map View */}
          <div className="lg:col-span-5 space-y-4">
            {activeMapPump && (
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-start gap-4">
                  <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 relative flex items-center justify-center font-bold text-slate-700 text-base">
                    <span>{activeMapPump.brand.slice(0, 2).toUpperCase()}</span>
                    {activeMapPump.imageUrl && (
                      <img
                        src={activeMapPump.imageUrl}
                        alt={activeMapPump.name}
                        className="absolute inset-0 w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-100 inline-block mb-1">
                      {activeMapPump.brand}
                    </span>
                    <h3 className="text-base font-bold text-slate-900">{activeMapPump.name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{activeMapPump.address}</span>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">Rating</span>
                    <strong className="text-xs font-bold text-amber-600 flex items-center justify-center gap-1 mt-0.5">
                      <Star className="w-3 h-3 fill-amber-500" />
                      {activeMapPump.rating}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">Distance</span>
                    <strong className="text-xs font-bold text-slate-800 font-mono-nums mt-0.5 block">{activeMapPump.distanceKm} km</strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-slate-400 block">Slots Today</span>
                    <strong className="text-xs font-bold text-emerald-700 font-mono-nums mt-0.5 block">{activeMapPump.availableSlotsCount} bays</strong>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <div className="font-mono-nums">
                    <span className="text-[10px] uppercase text-slate-400 font-semibold block">Petrol Price</span>
                    <strong className="text-base font-extrabold text-slate-900">₹{activeMapPump.prices.petrol} / L</strong>
                  </div>
                  <Button
                    size="md"
                    onClick={() => onSelectPump(activeMapPump.id)}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                  >
                    Select Station
                  </Button>
                </div>
              </div>
            )}

            {/* Other Stations List in Map Mode */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">Other Stations Nearby</span>
              <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {filteredPumps.filter(p => p.id !== activeMapPumpId).map(p => (
                  <div
                    key={p.id}
                    onClick={() => setActiveMapPumpId(p.id)}
                    className="p-3 bg-white hover:bg-slate-50 rounded-xl border border-slate-200 cursor-pointer flex items-center justify-between transition-colors"
                  >
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-slate-900 truncate">{p.name}</h4>
                      <span className="text-[11px] text-slate-500">{p.distanceKm} km · {p.availableSlotsCount} slots</span>
                    </div>
                    <span className="text-xs font-bold text-blue-700 font-mono-nums">₹{p.prices.petrol}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* List View (Responsive 3-Column Grid on Desktop) */
        <div>
          {filteredPumps.length === 0 ? (
            <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-4">
              <p className="text-base text-slate-600">No petrol stations match your active filters.</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSelectedBrand('ALL');
                  setSelectedFuel('ALL');
                  setOnlyOpen(false);
                  setSearch('');
                }}
              >
                Reset Filters
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredPumps.map((pump) => (
                <div
                  key={pump.id}
                  onClick={() => onSelectPump(pump.id)}
                  className="surface-card surface-card-hover p-5 cursor-pointer flex flex-col justify-between group transition-all"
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
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                            {pump.brand}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                            {pump.name}
                          </h3>
                          <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 font-mono-nums">
                            <span className="flex items-center gap-1 text-amber-600 font-semibold">
                              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                              {pump.rating} ({pump.totalReviews})
                            </span>
                            <span>·</span>
                            <span>{pump.distanceKm} km</span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                          pump.isOpen
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        {pump.isOpen ? 'Open' : 'Closed'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500 mt-3 flex items-center gap-1 line-clamp-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{pump.address}</span>
                    </p>

                    {/* Slot Availability Row */}
                    <div className="mt-3.5 flex items-center justify-between bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-100 text-xs">
                      <div className="flex items-center gap-2 text-slate-700">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        <span className="font-bold text-slate-900 font-mono-nums">{pump.availableSlotsCount} slots</span>
                        <span className="text-slate-500">today</span>
                      </div>
                      <span className="text-slate-500 text-[11px]">~{pump.approxServiceTime}</span>
                    </div>
                  </div>

                  {/* Prices & Action Button */}
                  <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between">
                    <div className="font-mono-nums">
                      <span className="text-[10px] uppercase text-slate-400 font-semibold block">Petrol</span>
                      <strong className="text-sm font-bold text-slate-900">₹{pump.prices.petrol} / L</strong>
                    </div>
                    <Button size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                      Select Slots
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
