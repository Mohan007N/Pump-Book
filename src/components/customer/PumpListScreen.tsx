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
    <div className="space-y-4 pb-24 max-w-5xl mx-auto px-4 pt-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 shadow-xs cursor-pointer"
            aria-label="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Partner Petrol Stations</h1>
            <p className="text-xs text-slate-500">{filteredPumps.length} stations available with express slots</p>
          </div>
        </div>

        {/* View Mode Switcher */}
        <div className="flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5">
          <button
            onClick={() => setViewMode('list')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              viewMode === 'list'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>List</span>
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
            <span>Map</span>
          </button>
        </div>
      </div>

      {/* Search Input */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by station name, area, or oil company..."
          className="w-full bg-white border border-slate-200 rounded-lg pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 shadow-xs"
        />
      </div>

      {/* Filters Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
        <select
          value={sortBy}
          onChange={(e: any) => setSortBy(e.target.value)}
          className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-slate-700 font-medium focus:outline-none focus:border-blue-600 shadow-xs cursor-pointer"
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
                ? 'bg-blue-50 text-blue-700 border-blue-200 font-semibold'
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
                ? 'bg-blue-50 text-blue-700 border-blue-200 font-semibold'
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
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
          }`}
        >
          Open Only
        </button>
      </div>

      {/* Map View */}
      {viewMode === 'map' ? (
        <div className="space-y-3">
          <div className="relative w-full h-80 sm:h-96 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shadow-sm flex items-center justify-center">
            {/* Street Map Simulation Graphic */}
            <svg className="absolute inset-0 w-full h-full" xmlns="http://www.w3.org/2000/svg">
              <rect width="100%" height="100%" fill="#F1F5F9" />
              <path d="M0 120 Q 200 90, 450 180 T 900 220" stroke="#CBD5E1" strokeWidth="12" fill="none" />
              <path d="M260 0 Q 280 200, 240 450" stroke="#CBD5E1" strokeWidth="10" fill="none" />
              <path d="M120 400 L 600 60" stroke="#E2E8F0" strokeWidth="8" fill="none" />
            </svg>

            {/* Current Location Pin */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center z-10">
              <div className="w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-md" />
              <span className="text-[10px] font-bold text-slate-800 bg-white px-2 py-0.5 rounded shadow-xs border border-slate-200 mt-1">
                You (Anna Nagar)
              </span>
            </div>

            {/* Station Map Pins */}
            {filteredPumps.map((pump, i) => {
              const offsets = [
                { top: '28%', left: '35%' },
                { top: '65%', left: '68%' },
                { top: '32%', left: '72%' },
                { top: '75%', left: '26%' },
                { top: '48%', left: '22%' },
              ];
              const pos = offsets[i % offsets.length];
              const isSelected = activeMapPumpId === pump.id;

              return (
                <button
                  key={pump.id}
                  onClick={() => setActiveMapPumpId(pump.id)}
                  style={{ top: pos.top, left: pos.left }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer transition-all z-20 ${
                    isSelected ? 'scale-110 z-30' : 'hover:scale-105'
                  }`}
                >
                  <div
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold shadow-md border flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-700'
                        : 'bg-white text-slate-800 border-slate-300'
                    }`}
                  >
                    <span>{pump.brand}</span>
                    <span className="text-[10px] opacity-75">({pump.distanceKm}km)</span>
                  </div>
                  <div
                    className={`w-2 h-2 rotate-45 -mt-1 ${
                      isSelected ? 'bg-blue-600' : 'bg-white border-r border-b border-slate-300'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Active Pump Card on Map */}
          {activeMapPump && (
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0 relative flex items-center justify-center font-bold text-slate-700 text-sm">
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
                <div>
                  <h4 className="text-sm font-bold text-slate-900">{activeMapPump.name}</h4>
                  <p className="text-xs text-slate-500">{activeMapPump.address}</p>
                  <div className="flex items-center gap-3 text-xs text-slate-600 mt-1 font-mono-nums">
                    <span className="text-emerald-700 font-semibold">{activeMapPump.availableSlotsCount} slots today</span>
                    <span>·</span>
                    <span>{activeMapPump.distanceKm} km</span>
                  </div>
                </div>
              </div>

              <Button
                size="sm"
                onClick={() => onSelectPump(activeMapPump.id)}
                rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
              >
                Select
              </Button>
            </div>
          )}
        </div>
      ) : (
        /* List View */
        <div className="space-y-3">
          {filteredPumps.length === 0 ? (
            <div className="bg-white p-8 rounded-xl border border-slate-200 text-center space-y-3">
              <p className="text-sm text-slate-500">No petrol stations match your active filters.</p>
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
            filteredPumps.map((pump) => (
              <div
                key={pump.id}
                onClick={() => onSelectPump(pump.id)}
                className="surface-card surface-card-hover p-4 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
              >
                <div className="flex items-start sm:items-center gap-3.5">
                  <div className="w-14 h-14 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0 relative flex items-center justify-center font-bold text-slate-700 text-sm">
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
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        {pump.brand}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                        {pump.name}
                      </h3>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.2 rounded border ${
                          pump.isOpen
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        {pump.isOpen ? 'Open' : 'Closed'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate max-w-sm">{pump.address}</span>
                    </p>

                    <div className="flex items-center gap-3 text-xs text-slate-600 mt-1 font-mono-nums">
                      <span className="flex items-center gap-1 text-amber-600 font-semibold">
                        <Star className="w-3 h-3 fill-amber-500" />
                        {pump.rating} ({pump.totalReviews})
                      </span>
                      <span>·</span>
                      <span>{pump.distanceKm} km</span>
                      <span>·</span>
                      <span className="text-emerald-700 font-semibold">{pump.availableSlotsCount} slots</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                  <div className="text-left sm:text-right font-mono-nums">
                    <span className="text-[10px] uppercase text-slate-400 font-semibold block">Petrol</span>
                    <strong className="text-sm font-bold text-slate-900">₹{pump.prices.petrol}</strong>
                  </div>
                  <Button size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                    Select
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
