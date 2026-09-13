import React from 'react';
import { Search, MapPin, Star, Filter, Map, List, ArrowLeft, ArrowRight, Clock, Navigation } from 'lucide-react';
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
    <div className="space-y-4 pb-24 max-w-4xl mx-auto px-4 pt-3">
      {/* Header with Back & View Toggle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={onBack}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white transition-colors touch-target"
            aria-label="Go back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-lg font-bold text-white tracking-tight">Partner Petrol Pumps</h1>
            <p className="text-xs text-slate-400">{filteredPumps.length} stations found nearby</p>
          </div>
        </div>

        {/* List / Map Switcher */}
        <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5">
          <button
            onClick={() => setViewMode('list')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
              viewMode === 'list'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>List</span>
          </button>
          <button
            onClick={() => setViewMode('map')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all ${
              viewMode === 'map'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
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
          className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500 transition-colors"
        />
      </div>

      {/* Filter Chips Horizontal Scroll */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar text-xs">
        {/* Sort dropdown */}
        <select
          value={sortBy}
          onChange={(e: any) => setSortBy(e.target.value)}
          className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-300 text-xs font-medium focus:outline-none focus:border-sky-500"
        >
          <option value="distance">Nearest First</option>
          <option value="rating">Top Rated</option>
          <option value="slots">Most Slots</option>
        </select>

        {/* Brand Filters */}
        {['ALL', 'HP', 'IndianOil', 'Bharat Petroleum', 'Shell'].map((brand) => (
          <button
            key={brand}
            onClick={() => setSelectedBrand(brand)}
            className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap border transition-all ${
              selectedBrand === brand
                ? 'bg-sky-500/20 text-sky-300 border-sky-500/40 font-semibold'
                : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:border-slate-700'
            }`}
          >
            {brand === 'ALL' ? 'All Brands' : brand}
          </button>
        ))}

        {/* Fuel Filters */}
        {['ALL', 'petrol', 'diesel', 'premium'].map((fuel) => (
          <button
            key={fuel}
            onClick={() => setSelectedFuel(fuel)}
            className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap border transition-all capitalize ${
              selectedFuel === fuel
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-semibold'
                : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:border-slate-700'
            }`}
          >
            {fuel === 'ALL' ? 'Any Fuel' : fuel}
          </button>
        ))}

        {/* Open Now Toggle */}
        <button
          onClick={() => setOnlyOpen(!onlyOpen)}
          className={`px-3 py-1.5 rounded-lg font-medium whitespace-nowrap border transition-all ${
            onlyOpen
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-semibold'
              : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:border-slate-700'
          }`}
        >
          Open Only
        </button>
      </div>

      {/* VIEW MODE: MAP */}
      {viewMode === 'map' ? (
        <div className="space-y-3">
          {/* Styled Radar Map Canvas */}
          <div className="relative w-full h-80 sm:h-96 rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden shadow-inner flex items-center justify-center">
            {/* Grid Lines */}
            <div
              className="absolute inset-0 opacity-15"
              style={{
                backgroundImage: 'radial-gradient(#38BDF8 1px, transparent 1px), radial-gradient(#38BDF8 1px, #0B1120 1px)',
                backgroundSize: '24px 24px',
              }}
            />
            {/* Map Roads simulation */}
            <svg className="absolute inset-0 w-full h-full opacity-30" xmlns="http://www.w3.org/2000/svg">
              <path d="M0 120 Q 150 90, 400 160 T 800 200" stroke="#334155" strokeWidth="8" fill="none" />
              <path d="M220 0 Q 240 180, 200 400" stroke="#334155" strokeWidth="6" fill="none" />
              <path d="M100 350 L 500 50" stroke="#1E293B" strokeWidth="5" fill="none" />
            </svg>

            {/* User Location Radar Pin */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
              <div className="w-6 h-6 rounded-full bg-sky-500 border-4 border-slate-950 shadow-lg flex items-center justify-center animate-ping opacity-60 absolute" />
              <div className="w-5 h-5 rounded-full bg-sky-400 border-2 border-white shadow-xl relative z-10 flex items-center justify-center">
                <div className="w-2 h-2 rounded-full bg-white" />
              </div>
              <span className="text-[10px] font-bold text-white bg-slate-900/90 px-2 py-0.5 rounded border border-slate-700 mt-1 shadow">
                You (Anna Nagar)
              </span>
            </div>

            {/* Pump Station Pins on Map */}
            {filteredPumps.map((pump, i) => {
              const offsets = [
                { top: '25%', left: '35%' },
                { top: '65%', left: '70%' },
                { top: '30%', left: '75%' },
                { top: '75%', left: '25%' },
                { top: '50%', left: '20%' },
              ];
              const pos = offsets[i % offsets.length];
              const isSelected = activeMapPumpId === pump.id;

              return (
                <button
                  key={pump.id}
                  onClick={() => setActiveMapPumpId(pump.id)}
                  style={{ top: pos.top, left: pos.left }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group transition-all z-20 ${
                    isSelected ? 'scale-110 z-30' : 'hover:scale-105'
                  }`}
                >
                  <div
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold shadow-lg border flex items-center gap-1 ${
                      isSelected
                        ? 'bg-sky-500 text-white border-white'
                        : 'bg-slate-900 text-slate-200 border-slate-700'
                    }`}
                  >
                    <span>{pump.brand}</span>
                    <span className="text-[10px] opacity-80">({pump.distanceKm}km)</span>
                  </div>
                  <div
                    className={`w-2 h-2 rotate-45 -mt-1 ${
                      isSelected ? 'bg-sky-500' : 'bg-slate-900'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Active Pump Details Card on Map */}
          {activeMapPump && (
            <div className="surface-card p-4 rounded-xl border-sky-500/40 shadow-xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={activeMapPump.imageUrl}
                  alt={activeMapPump.name}
                  className="w-14 h-14 rounded-lg object-cover border border-slate-700 shrink-0"
                />
                <div>
                  <h4 className="text-sm font-bold text-white">{activeMapPump.name}</h4>
                  <p className="text-xs text-slate-400 mt-0.5">{activeMapPump.address}</p>
                  <div className="flex items-center gap-3 text-xs text-slate-300 mt-1">
                    <span className="text-emerald-400 font-bold font-mono-nums">
                      {activeMapPump.availableSlotsCount} slots available
                    </span>
                    <span>·</span>
                    <span className="font-mono-nums">{activeMapPump.distanceKm} km</span>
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
        /* VIEW MODE: LIST */
        <div className="space-y-3">
          {filteredPumps.length === 0 ? (
            <div className="surface-card p-8 rounded-xl text-center">
              <p className="text-sm text-slate-400">No petrol pumps match your selected filters.</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-3"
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
                className="surface-card surface-card-hover p-4 rounded-xl cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 group transition-all"
              >
                <div className="flex items-start sm:items-center gap-3.5">
                  <div className="w-14 h-14 rounded-xl overflow-hidden bg-slate-800 border border-slate-700 shrink-0 relative">
                    <img
                      src={pump.imageUrl}
                      alt={pump.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <span className="absolute bottom-0 inset-x-0 bg-black/80 text-[9px] text-center font-bold text-sky-300 py-0.2">
                      {pump.brand}
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-white group-hover:text-sky-400 transition-colors">
                        {pump.name}
                      </h3>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          pump.isOpen
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : 'bg-red-500/10 text-red-400 border-red-500/30'
                        }`}
                      >
                        {pump.isOpen ? 'Open' : 'Closed'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                      <span className="truncate max-w-xs">{pump.address}</span>
                    </p>

                    <div className="flex items-center gap-3 text-xs text-slate-300 mt-1.5 font-mono-nums">
                      <span className="flex items-center gap-1 text-amber-400 font-semibold">
                        <Star className="w-3 h-3 fill-amber-400" />
                        {pump.rating} ({pump.totalReviews})
                      </span>
                      <span>·</span>
                      <span className="text-slate-400">{pump.distanceKm} km</span>
                      <span>·</span>
                      <span className="text-emerald-400 font-semibold">{pump.availableSlotsCount} slots</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800/80">
                  <div className="text-left sm:text-right">
                    <div className="text-[10px] uppercase text-slate-500 font-semibold">Petrol / L</div>
                    <div className="text-sm font-bold text-white font-mono-nums">₹{pump.prices.petrol}</div>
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
