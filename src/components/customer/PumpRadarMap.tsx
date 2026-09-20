// src/components/customer/PumpRadarMap.tsx — Interactive Forecourt Radar & Queue Map Visualizer
import React from 'react';
import {
  MapPin,
  Star,
  ChevronRight,
  Radio,
  Fuel,
  AlertCircle,
} from 'lucide-react';
import { PumpStation, FuelType, FuelPriceItem } from '../../types';
import { api } from '../../services/api';
import { Button } from '../common/Button';
import { formatVerificationTime } from '../../utils/fuelPriceHelpers';

interface PumpRadarMapProps {
  pumps: PumpStation[];
  selectedPumpId?: string | null;
  onSelectPump: (id: string) => void;
  onProceedToBooking: (pump: PumpStation) => void;
  currentLocation?: string;
}

// Station coordinate placements on the simulated Chennai grid (X%, Y%)
const STATION_COORDINATES: Record<string, { x: number; y: number; zone: string; congestion: 'smooth' | 'moderate' | 'busy' }> = {
  'pump-hp-annanagar': { x: 38, y: 32, zone: 'North West / 2nd Ave', congestion: 'smooth' },
  'pump-iocl-tnagar': { x: 46, y: 52, zone: 'Central / Usman Rd', congestion: 'busy' },
  'pump-bpcl-adyar': { x: 62, y: 68, zone: 'South / Sardar Patel Rd', congestion: 'smooth' },
  'pump-shell-omr': { x: 74, y: 82, zone: 'South East / Perungudi', congestion: 'moderate' },
  'pump-hp-velachery': { x: 55, y: 76, zone: 'South / Bypass Rd', congestion: 'moderate' },
  'pump-iocl-tambaram': { x: 28, y: 88, zone: 'South West / GST Rd', congestion: 'busy' },
};

export const PumpRadarMap: React.FC<PumpRadarMapProps> = ({
  pumps,
  selectedPumpId,
  onSelectPump,
  onProceedToBooking,
}) => {
  const [activePumpId, setActivePumpId] = React.useState<string>(selectedPumpId || pumps[0]?.id || 'pump-hp-annanagar');
  const [selectedFuelFilter, setSelectedFuelFilter] = React.useState<FuelType | 'all'>('all');
  const [radiusFilter, setRadiusFilter] = React.useState<number>(15);
  const [radarScanning, setRadarScanning] = React.useState(true);

  const [stationPrices, setStationPrices] = React.useState<FuelPriceItem[]>([]);
  const [loadingPrices, setLoadingPrices] = React.useState<boolean>(false);

  const selectedPump = pumps.find(p => p.id === activePumpId) || pumps[0];

  React.useEffect(() => {
    if (!selectedPump?.id) return;
    let isMounted = true;

    const loadPrices = async () => {
      try {
        const res = await api.getPumpFuelPrices(selectedPump.id);
        if (isMounted && res && Array.isArray(res.prices)) {
          setStationPrices(res.prices);
        } else if (isMounted) {
          setStationPrices([]);
        }
      } catch {
        if (isMounted) setStationPrices([]);
      } finally {
        if (isMounted) setLoadingPrices(false);
      }
    };

    loadPrices();

    return () => {
      isMounted = false;
    };
  }, [selectedPump?.id]);

  const filteredPumps = pumps.filter(p => {
    if (selectedFuelFilter !== 'all' && !p.fuels.includes(selectedFuelFilter)) return false;
    if (p.distanceKm > radiusFilter) return false;
    return true;
  });

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col xl:flex-row">
      {/* Map Radar Viewport (Left/Main) */}
      <div className="relative flex-1 bg-slate-950 min-h-[440px] sm:min-h-[520px] p-4 flex flex-col justify-between overflow-hidden select-none">
        {/* Background Grid & Chennai Arterial Corridors */}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,#1e293b15_1px,transparent_1px),linear-gradient(to_bottom,#1e293b15_1px,transparent_1px)] bg-[size:32px_32px]" />
        
        {/* Radar Concentric Circles */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-20">
          <div className="w-[180px] h-[180px] rounded-full border border-emerald-500/40" />
          <div className="absolute w-[360px] h-[360px] rounded-full border border-emerald-500/30" />
          <div className="absolute w-[560px] h-[560px] rounded-full border border-emerald-500/20" />
          <div className="absolute w-[760px] h-[760px] rounded-full border border-emerald-500/10" />
        </div>

        {/* Radar Rotating Sweep Line */}
        {radarScanning && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-[600px] h-[600px] rounded-full overflow-hidden animate-[spin_8s_linear_infinite] origin-center opacity-30">
              <div className="w-1/2 h-1/2 bg-gradient-to-br from-emerald-400/40 to-transparent transform -origin-bottom-right rotate-45" />
            </div>
          </div>
        )}

        {/* Simulated Road Lines */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none stroke-slate-800/60" strokeWidth="2" strokeDasharray="4 4" fill="none">
          <line x1="10%" y1="20%" x2="85%" y2="85%" stroke="#334155" strokeWidth="2" />
          <line x1="30%" y1="10%" x2="50%" y2="90%" stroke="#334155" strokeWidth="1.5" />
          <line x1="15%" y1="60%" x2="90%" y2="40%" stroke="#334155" strokeWidth="1.5" />
          <circle cx="48%" cy="48%" r="6" fill="#3b82f6" fillOpacity="0.4" />
        </svg>

        {/* Top Control Bar inside Map */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 bg-slate-900/80 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-800 text-xs">
            <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
              <Radio className={`w-3.5 h-3.5 ${radarScanning ? 'animate-pulse' : ''}`} />
              <span>FORECOURT RADAR</span>
            </div>
            <span className="text-slate-600">|</span>
            <span className="text-slate-300 font-mono-nums">{filteredPumps.length} Pumps Online</span>
          </div>

          {/* Fuel Filter Chips on Map */}
          <div className="flex items-center gap-1 bg-slate-900/80 backdrop-blur-md p-1 rounded-xl border border-slate-800 text-[11px]">
            {[
              { id: 'all', label: 'All' },
              { id: 'petrol', label: 'Petrol' },
              { id: 'diesel', label: 'Diesel' },
              { id: 'premium', label: 'XP95' },
            ].map(f => (
              <button
                key={f.id}
                onClick={() => setSelectedFuelFilter(f.id as any)}
                className={`px-2 py-0.5 rounded-md font-semibold transition-colors cursor-pointer ${
                  selectedFuelFilter === f.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setRadarScanning(!radarScanning)}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-900/80 text-slate-300 border border-slate-800 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {radarScanning ? 'Pause Sweep' : 'Resume Sweep'}
            </button>
          </div>
        </div>

        {/* Map Station Markers */}
        <div className="relative z-10 inset-0 flex-1 my-4">
          {filteredPumps.map((pump) => {
            const coords = STATION_COORDINATES[pump.id] || { x: 50, y: 50, congestion: 'smooth' };
            const isSelected = pump.id === activePumpId;

            const congestionColors = {
              smooth: { bg: 'bg-emerald-500', text: 'text-emerald-400', badge: 'Fast (0-2m)', border: 'border-emerald-500/50' },
              moderate: { bg: 'bg-amber-500', text: 'text-amber-400', badge: 'Moderate (4-6m)', border: 'border-amber-500/50' },
              busy: { bg: 'bg-rose-500', text: 'text-rose-400', badge: 'High (8m+)', border: 'border-rose-500/50' },
            };
            const cong = congestionColors[coords.congestion];

            return (
              <div
                key={pump.id}
                style={{ left: `${coords.x}%`, top: `${coords.y}%` }}
                onClick={() => {
                  setActivePumpId(pump.id);
                  onSelectPump(pump.id);
                }}
                className={`absolute transform -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-all duration-300 group z-20 ${
                  isSelected ? 'scale-110 z-30' : 'hover:scale-105'
                }`}
              >
                {/* Pulsing Beacon Circle */}
                <div
                  className={`absolute -inset-2 rounded-full opacity-60 animate-ping pointer-events-none ${cong.bg}`}
                  style={{ animationDuration: isSelected ? '1.5s' : '3s' }}
                />

                {/* Marker Card */}
                <div
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border backdrop-blur-md shadow-lg transition-all ${
                    isSelected
                      ? 'bg-slate-900 border-blue-500 shadow-blue-500/20 ring-2 ring-blue-500/50'
                      : 'bg-slate-900/90 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  <div
                    className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-[10px] text-white shrink-0 ${
                      pump.brand === 'HP'
                        ? 'bg-red-600'
                        : pump.brand === 'IndianOil'
                        ? 'bg-amber-600'
                        : pump.brand === 'Bharat Petroleum'
                        ? 'bg-blue-600'
                        : 'bg-yellow-500 text-slate-950'
                    }`}
                  >
                    {pump.brand === 'IndianOil' ? 'IOC' : pump.brand === 'Bharat Petroleum' ? 'BP' : pump.brand}
                  </div>

                  <div className="text-left">
                    <div className="text-[11px] font-bold text-white leading-tight flex items-center gap-1">
                      <span className="truncate max-w-[100px]">{pump.area}</span>
                      <span className={`w-1.5 h-1.5 rounded-full ${cong.bg}`} />
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono-nums flex items-center gap-1">
                      <span>{pump.distanceKm} km</span>
                      <span>·</span>
                      <span className="text-blue-400 font-semibold">{pump.availableSlotsCount} slots</span>
                    </div>
                  </div>
                </div>

                {/* Tooltip on Hover / Select */}
                {isSelected && (
                  <div className="absolute top-full left-1/2 transform -translate-x-1/2 mt-1.5 bg-slate-900 text-white text-[10px] px-2 py-0.5 rounded border border-slate-700 whitespace-nowrap shadow-md pointer-events-none">
                    <span className={cong.text}>● {cong.badge}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom Legend & Filters Bar */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 bg-slate-900/90 backdrop-blur-md p-3 rounded-xl border border-slate-800 text-xs">
          {/* Congestion Legend */}
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="text-slate-500 font-semibold">Queue Load:</span>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>Smooth</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>Moderate</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <span>Busy</span>
            </div>
          </div>

          {/* Quick Radius Filter */}
          <div className="flex items-center gap-1">
            <span className="text-slate-500 text-[11px] mr-1">Radius:</span>
            {[5, 10, 15].map(rad => (
              <button
                key={rad}
                onClick={() => setRadiusFilter(rad)}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                  radiusFilter === rad
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {rad} km
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Station Drawer & Fast Reservation Panel (Right) */}
      <div className="w-full xl:w-96 p-5 sm:p-6 bg-white flex flex-col justify-between border-t xl:border-t-0 xl:border-l border-slate-200">
        {selectedPump ? (
          <div className="space-y-5">
            {/* Header */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                  {selectedPump.brand} Partner Hub
                </span>
                <div className="flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                  <span>{selectedPump.rating}</span>
                  <span className="text-slate-400 font-normal">({selectedPump.totalReviews})</span>
                </div>
              </div>

              <h2 className="text-lg font-bold text-slate-900 leading-snug">{selectedPump.name}</h2>
              <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{selectedPump.address}</span>
              </p>
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-3 gap-2 p-3 bg-slate-50 rounded-xl border border-slate-200 text-center text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Distance</span>
                <span className="font-bold text-slate-900 font-mono-nums">{selectedPump.distanceKm} km</span>
              </div>
              <div className="border-x border-slate-200">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Turnaround</span>
                <span className="font-bold text-emerald-700 font-mono-nums">{selectedPump.approxServiceTime}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Open Slots</span>
                <span className="font-bold text-blue-700 font-mono-nums">{selectedPump.availableSlotsCount} bays</span>
              </div>
            </div>

            {/* Station Fuel Prices */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-700 uppercase flex items-center gap-1.5">
                  <Fuel className="w-3.5 h-3.5 text-blue-600" />
                  <span>Station Fuel Prices</span>
                </span>
                {stationPrices.length > 0 && (
                  <span className="text-[10px] text-slate-500 font-medium">
                    {formatVerificationTime(stationPrices[0]?.verifiedAt)}
                  </span>
                )}
              </div>

              {loadingPrices ? (
                <div className="p-4 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                  Loading verified station prices...
                </div>
              ) : stationPrices.length === 0 ? (
                <div className="p-3 text-center text-xs text-amber-700 bg-amber-50 rounded-xl border border-amber-200 flex items-center justify-center gap-1.5 font-medium">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                  <span>Price unavailable for this station</span>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {stationPrices.slice(0, 3).map((item) => (
                    <div key={item.priceId} className="p-2.5 rounded-lg border border-slate-200 bg-white text-center">
                      <span className="text-[10px] font-bold text-slate-500 block uppercase truncate" title={item.productName}>
                        {item.productName}
                      </span>
                      <div className="text-sm font-bold text-slate-900 font-mono-nums mt-0.5">
                        ₹{item.pricePerLitre.toFixed(2)}
                      </div>
                      <span className="text-[9px] text-slate-400">per {item.unit || 'L'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Express Bay Amenities */}
            <div>
              <span className="text-xs font-bold text-slate-700 uppercase block mb-2">Forecourt Amenities</span>
              <div className="flex flex-wrap gap-1.5">
                {selectedPump.amenities.map(a => (
                  <span key={a} className="text-[11px] px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-medium">
                    ✓ {a}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 text-slate-400 text-xs">
            Select a station on the radar to inspect forecourt bays.
          </div>
        )}

        {/* Action Button */}
        <div className="pt-4 border-t border-slate-100 mt-4 space-y-2">
          <Button
            size="lg"
            fullWidth
            onClick={() => selectedPump && onProceedToBooking(selectedPump)}
            rightIcon={<ChevronRight className="w-4 h-4" />}
          >
            Reserve Express Bay Slot
          </Button>
          <div className="text-center">
            <span className="text-[11px] text-slate-400">
              ⚡ Guaranteed zero queue delay · Instant unspent refund
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
