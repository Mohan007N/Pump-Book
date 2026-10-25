import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Share2,
  Star,
  MapPin,
  Check,
  Radio,
  AlertCircle,
  Bike,
  Car,
  Truck,
  Flame,
  Calculator,
  ShieldCheck,
} from 'lucide-react';
import { PumpStation, FuelType, TimeSlot, SlotGroup, FuelPriceItem, VehicleCategory } from '../../types';
import { Button } from '../common/Button';
import { api } from '../../services/api';
import { wsClient } from '../../services/websocket';
import { FuelPriceDisplay } from '../fuel-prices/FuelPriceDisplay';
import { formatVerificationTime } from '../../utils/fuelPriceHelpers';
import { VEHICLE_CONFIGS, VehicleConfig } from '../../constants/vehicleConfigs';

export type { VehicleConfig };

interface PumpDetailsScreenProps {
  pump: PumpStation;
  onBack: () => void;
  onProceedToBooking: (params: {
    pump: PumpStation;
    selectedDate: string;
    selectedSlot: string;
    selectedFuel: FuelType;
    vehicleType?: VehicleCategory;
    fuelAmount?: number;
    fuelLitres?: number;
    allocatedBay?: string;
  }) => void;
}

const FALLBACK_SLOTS: TimeSlot[] = [
  // Morning
  { id: 's1', pumpId: '', time: '08:00 AM – 08:15 AM', group: 'morning', status: 'BOOKED', capacity: 3, bookedCount: 3, durationMin: 15 },
  { id: 's2', pumpId: '', time: '08:15 AM – 08:30 AM', group: 'morning', status: 'ALMOST_FULL', capacity: 3, bookedCount: 2, durationMin: 15 },
  { id: 's3', pumpId: '', time: '08:30 AM – 08:45 AM', group: 'morning', status: 'AVAILABLE', capacity: 3, bookedCount: 0, durationMin: 15 },
  { id: 's4', pumpId: '', time: '08:45 AM – 09:00 AM', group: 'morning', status: 'AVAILABLE', capacity: 3, bookedCount: 1, durationMin: 15 },
  { id: 's4b', pumpId: '', time: '09:00 AM – 09:15 AM', group: 'morning', status: 'AVAILABLE', capacity: 3, bookedCount: 0, durationMin: 15 },
  
  // Afternoon
  { id: 's5', pumpId: '', time: '01:00 PM – 01:15 PM', group: 'afternoon', status: 'AVAILABLE', capacity: 3, bookedCount: 0, durationMin: 15 },
  { id: 's6', pumpId: '', time: '01:15 PM – 01:30 PM', group: 'afternoon', status: 'AVAILABLE', capacity: 3, bookedCount: 1, durationMin: 15 },
  { id: 's7', pumpId: '', time: '02:00 PM – 02:15 PM', group: 'afternoon', status: 'BOOKED', capacity: 3, bookedCount: 3, durationMin: 15 },
  { id: 's8', pumpId: '', time: '03:30 PM – 03:45 PM', group: 'afternoon', status: 'AVAILABLE', capacity: 3, bookedCount: 0, durationMin: 15 },

  // Evening
  { id: 's9', pumpId: '', time: '06:00 PM – 06:15 PM', group: 'evening', status: 'BOOKED', capacity: 3, bookedCount: 3, durationMin: 15 },
  { id: 's10', pumpId: '', time: '06:30 PM – 06:45 PM', group: 'evening', status: 'ALMOST_FULL', capacity: 3, bookedCount: 2, durationMin: 15 },
  { id: 's11', pumpId: '', time: '07:00 PM – 07:15 PM', group: 'evening', status: 'AVAILABLE', capacity: 3, bookedCount: 1, durationMin: 15 },
  { id: 's12', pumpId: '', time: '07:30 PM – 07:45 PM', group: 'evening', status: 'AVAILABLE', capacity: 3, bookedCount: 1, durationMin: 15 },
  { id: 's13', pumpId: '', time: '08:00 PM – 08:15 PM', group: 'evening', status: 'AVAILABLE', capacity: 3, bookedCount: 0, durationMin: 15 },
  { id: 's14', pumpId: '', time: '08:30 PM – 08:45 PM', group: 'evening', status: 'AVAILABLE', capacity: 3, bookedCount: 0, durationMin: 15 },
];

export const PumpDetailsScreen: React.FC<PumpDetailsScreenProps> = ({
  pump,
  onBack,
  onProceedToBooking,
}) => {
  const dates = [
    { label: 'Today', dateStr: '19 Sep 2026', day: 'Sat' },
    { label: 'Tomorrow', dateStr: '20 Sep 2026', day: 'Sun' },
    { label: '21 Sep', dateStr: '21 Sep 2026', day: 'Mon' },
    { label: '22 Sep', dateStr: '22 Sep 2026', day: 'Tue' },
  ];

  // ─── Step 1: Vehicle Type State ─────────────────────────────
  const [selectedVehicleType, setSelectedVehicleType] = React.useState<VehicleCategory>('four_wheeler');

  // ─── Step 2: Fuel Type & Amount State ────────────────────────
  const [selectedFuel, setSelectedFuel] = React.useState<FuelType>('petrol');
  const [fuelAmount, setFuelAmount] = React.useState<number>(1000);
  const [customAmountStr, setCustomAmountStr] = React.useState<string>('1000');
  const [calcInputMode, setCalcInputMode] = React.useState<'amount' | 'litres'>('amount');
  const [customLitresStr, setCustomLitresStr] = React.useState<string>('9.93');

  // ─── Step 3: Slot & Date State ──────────────────────────────
  const [selectedDateIndex, setSelectedDateIndex] = React.useState(0);
  const [selectedSlotTime, setSelectedSlotTime] = React.useState<string>('07:30 PM – 07:45 PM');
  const [slotsList, setSlotsList] = React.useState<TimeSlot[]>(FALLBACK_SLOTS);
  const [liveSyncCount, setLiveSyncCount] = React.useState(0);

  // Dynamic Fuel Prices State
  const [stationPrices, setStationPrices] = React.useState<FuelPriceItem[]>([]);
  const [loadingPrices, setLoadingPrices] = React.useState(true);

  const selectedDate = dates[selectedDateIndex].dateStr;
  const currentVehicleConfig = VEHICLE_CONFIGS[selectedVehicleType];

  // Load verified prices and subscribe to live price updates
  React.useEffect(() => {
    let isMounted = true;
    const loadPrices = async () => {
      try {
        setLoadingPrices(true);
        const res = await api.getPumpFuelPrices(pump.id);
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

    const unsubPrices = wsClient.subscribe(`pump:${pump.id}`, (msg: any) => {
      if (msg?.type === 'fuel-price.updated' || msg?.type === 'fuel-price.batch-updated') {
        loadPrices();
      }
    });

    return () => {
      isMounted = false;
      unsubPrices();
    };
  }, [pump.id]);

  // Load dynamic slots from backend API with fallback
  React.useEffect(() => {
    let isMounted = true;
    const loadSlots = async () => {
      try {
        const data = await api.getAvailableSlots(pump.id, selectedDate);
        if (isMounted && Array.isArray(data) && data.length > 0) {
          const mapped: TimeSlot[] = data.map((d: any) => ({
            id: d.id,
            pumpId: d.pumpId,
            time: d.timeWindow,
            group: d.slotGroup as SlotGroup,
            status: d.status,
            capacity: d.capacity,
            bookedCount: d.bookedCount,
            durationMin: 15,
          }));
          setSlotsList(mapped);
        }
      } catch {
        // Keep fallback
      }
    };

    loadSlots();

    const unsub = wsClient.subscribe(`slots:${pump.id}`, () => {
      setLiveSyncCount(c => c + 1);
      loadSlots();
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [pump.id, selectedDate]);

  // Resolve active price item
  const selectedPriceItem = stationPrices.find(
    (p) =>
      p.fuelType.toLowerCase() === selectedFuel ||
      (p.fuelType === 'PREMIUM_PETROL' && selectedFuel === 'premium')
  ) || stationPrices[0] || null;

  const currentPricePerLitre = selectedPriceItem?.pricePerLitre || pump.prices?.[selectedFuel] || 100.75;
  const isPriceAvailable = Boolean(currentPricePerLitre && currentPricePerLitre > 0);

  // Automatic Litre Calculation: Amount -> Litres
  const calculatedLitres = React.useMemo(() => {
    if (!currentPricePerLitre || currentPricePerLitre <= 0 || !fuelAmount) return '0.00';
    return (fuelAmount / currentPricePerLitre).toFixed(2);
  }, [fuelAmount, currentPricePerLitre]);

  // Handle vehicle type selection
  const handleSelectVehicle = (vType: VehicleCategory) => {
    setSelectedVehicleType(vType);
    const cfg = VEHICLE_CONFIGS[vType];

    // Ensure selected fuel is compatible
    if (!cfg.compatibleFuels.includes(selectedFuel)) {
      setSelectedFuel(cfg.defaultFuel);
    }

    // Set suggested default amount for this vehicle
    setFuelAmount(cfg.defaultAmount);
    setCustomAmountStr(cfg.defaultAmount.toString());
  };

  // Handle amount change (User types the fuel amount in Rupees)
  const handleAmountInputChange = (val: string) => {
    setCustomAmountStr(val);
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed > 0) {
      setFuelAmount(parsed);
      if (currentPricePerLitre > 0) {
        setCustomLitresStr((parsed / currentPricePerLitre).toFixed(2));
      }
    } else {
      setFuelAmount(0);
      setCustomLitresStr('0.00');
    }
  };

  // Handle litres change (User types in litres, calculates amount)
  const handleLitresInputChange = (val: string) => {
    setCustomLitresStr(val);
    const parsedLitres = parseFloat(val);
    if (!isNaN(parsedLitres) && parsedLitres > 0 && currentPricePerLitre > 0) {
      const calculatedAmt = Math.round(parsedLitres * currentPricePerLitre);
      setFuelAmount(calculatedAmt);
      setCustomAmountStr(calculatedAmt.toString());
    }
  };

  // Handle quick amount preset chip
  const handleQuickPreset = (amt: number) => {
    setFuelAmount(amt);
    setCustomAmountStr(amt.toString());
    if (currentPricePerLitre > 0) {
      setCustomLitresStr((amt / currentPricePerLitre).toFixed(2));
    }
  };

  const getSlotTraffic = (slot: TimeSlot) => {
    const isBooked = slot.status === 'BOOKED' || slot.status === 'BLOCKED';
    const isAlmostFull = slot.status === 'ALMOST_FULL' || (slot.capacity - slot.bookedCount <= 1);
    
    const timeStart = slot.time.split(' – ')[0] || '';
    const hour = parseInt(timeStart.split(':')[0], 10) || 8;
    const isPM = timeStart.includes('PM');
    const normalizedHour = (isPM && hour !== 12) ? hour + 12 : (!isPM && hour === 12) ? 0 : hour;
    const isRushHour = (normalizedHour >= 8 && normalizedHour <= 9) || (normalizedHour >= 18 && normalizedHour <= 19);

    if (isBooked || (isRushHour && isAlmostFull)) {
      return {
        level: 'peak',
        label: isBooked ? 'Full' : 'Peak Rush',
        wait: selectedVehicleType === 'two_wheeler' ? '~3-4m wait' : '~8-10m wait',
        dotColor: 'bg-rose-500',
        barColor: 'bg-rose-500',
        badgeBg: 'bg-rose-50 text-rose-700 border-rose-200',
        trafficDesc: isBooked ? 'Lane Full' : 'Heavy Queue',
      };
    }

    if (isAlmostFull || isRushHour) {
      return {
        level: 'moderate',
        label: 'Moderate',
        wait: selectedVehicleType === 'two_wheeler' ? '< 2m wait' : '~3-5m wait',
        dotColor: 'bg-amber-500',
        barColor: 'bg-amber-500',
        badgeBg: 'bg-amber-50 text-amber-700 border-amber-200',
        trafficDesc: 'Steady Flow',
      };
    }

    return {
      level: 'normal',
      label: 'Normal Flow',
      wait: selectedVehicleType === 'two_wheeler' ? 'Zero Wait (<1m)' : '< 2m wait',
      dotColor: 'bg-emerald-500',
      barColor: 'bg-emerald-500',
      badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      trafficDesc: 'Immediate Bay',
    };
  };

  const renderSlotGroup = (groupName: string, groupKey: SlotGroup) => {
    const groupSlots = slotsList.filter(s => s.group === groupKey);
    if (groupSlots.length === 0) return null;

    return (
      <div className="space-y-2.5">
        <h4 className="text-xs uppercase font-bold tracking-wider text-slate-500">{groupName}</h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {groupSlots.map(slot => {
            const isSelected = selectedSlotTime === slot.time;
            const isBooked = slot.status === 'BOOKED' || slot.status === 'BLOCKED';
            const traffic = getSlotTraffic(slot);

            return (
              <button
                key={slot.id}
                disabled={isBooked}
                onClick={() => setSelectedSlotTime(slot.time)}
                className={`relative overflow-hidden p-3.5 rounded-xl text-left border transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'bg-blue-50/80 border-blue-600 text-blue-900 ring-2 ring-blue-500/30 shadow-xs'
                    : isBooked
                    ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed opacity-60'
                    : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-2xs text-slate-800'
                }`}
              >
                <div className={`absolute bottom-0 inset-x-0 h-1 ${traffic.barColor}`} />

                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-black font-mono-nums tracking-tight">
                    {slot.time.split(' – ')[0]}
                  </span>
                  
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold flex items-center gap-1 border ${traffic.badgeBg}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${traffic.dotColor} ${traffic.level === 'normal' ? 'animate-pulse' : ''}`} />
                    <span>{traffic.label}</span>
                  </span>
                </div>

                <div className="flex items-center justify-between w-full mt-2 text-[11px]">
                  <span className="text-slate-500 font-medium truncate mr-1">
                    {traffic.trafficDesc}
                  </span>
                  <span className="font-bold font-mono-nums text-slate-700 shrink-0">
                    {traffic.wait}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  // Helper for vehicle icon
  const renderVehicleIcon = (type: VehicleCategory, className: string = 'w-5 h-5') => {
    switch (type) {
      case 'two_wheeler':
        return <Bike className={className} />;
      case 'four_wheeler':
        return <Car className={className} />;
      case 'auto_gas':
        return (
          <div className="relative inline-flex items-center justify-center">
            <Flame className={className} />
          </div>
        );
      case 'lorry_heavy':
        return <Truck className={className} />;
    }
  };

  const handleProceed = () => {
    if (!isPriceAvailable || fuelAmount <= 0) return;
    onProceedToBooking({
      pump,
      selectedDate,
      selectedSlot: selectedSlotTime,
      selectedFuel,
      vehicleType: selectedVehicleType,
      fuelAmount,
      fuelLitres: parseFloat(calculatedLitres),
      allocatedBay: currentVehicleConfig.allocatedBay,
    });
  };

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-32 lg:pb-12 space-y-6">
      {/* Top Breadcrumb & Navigation */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 shadow-xs cursor-pointer flex items-center gap-2 text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to All Stations</span>
        </button>

        <div className="flex items-center gap-2">
          {liveSyncCount > 0 && (
            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md border border-emerald-200 flex items-center gap-1 animate-pulse">
              <Radio className="w-3 h-3" /> Live Slot Sync
            </span>
          )}
          <button
            onClick={() => {
              if (navigator.share) {
                navigator.share({ title: pump.name, text: pump.address, url: window.location.href });
              }
            }}
            className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 shadow-xs cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
          >
            <Share2 className="w-4 h-4" />
            <span className="hidden sm:inline">Share Station</span>
          </button>
        </div>
      </div>

      {/* 4-Step Process Breadcrumb Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
          {/* Step 1 Pill */}
          <div className="flex items-center gap-2.5 p-2 rounded-xl bg-blue-50/80 border border-blue-200/80">
            <span className="w-6 h-6 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
              1
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">Step 1</span>
              <span className="text-xs font-bold text-slate-900 truncate block">Vehicle Type</span>
            </div>
          </div>

          {/* Step 2 Pill */}
          <div className="flex items-center gap-2.5 p-2 rounded-xl bg-blue-50/80 border border-blue-200/80">
            <span className="w-6 h-6 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
              2
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">Step 2</span>
              <span className="text-xs font-bold text-slate-900 truncate block">Fuel & Amount</span>
            </div>
          </div>

          {/* Step 3 Pill */}
          <div className="flex items-center gap-2.5 p-2 rounded-xl bg-blue-50/80 border border-blue-200/80">
            <span className="w-6 h-6 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
              3
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">Step 3</span>
              <span className="text-xs font-bold text-slate-900 truncate block">Vehicle Slots</span>
            </div>
          </div>

          {/* Step 4 Pill */}
          <div className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 border border-slate-200">
            <span className="w-6 h-6 rounded-lg bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
              4
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Step 4</span>
              <span className="text-xs font-bold text-slate-700 truncate block">Payment (₹{fuelAmount})</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column (8/12): Station Hero + Step 1 + Step 2 + Step 3 */}
        <div className="lg:col-span-8 space-y-6">
          {/* Station Overview Hero */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
              <div className="flex items-start gap-4">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 relative flex items-center justify-center font-bold text-slate-700 text-base shadow-2xs">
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
                    <span className="text-xs font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                      {pump.brand} Authorized
                    </span>
                    <span className="text-xs text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      Express Bay Active
                    </span>
                  </div>
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1.5">{pump.name}</h1>
                  <p className="text-xs sm:text-sm text-slate-500 flex items-center gap-1.5 mt-0.5">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                    <span>{pump.address}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-5 text-xs text-slate-600 sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 w-full sm:w-auto font-mono-nums">
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase font-semibold">Rating</span>
                  <span className="font-bold text-amber-600 flex items-center gap-1 text-sm">
                    <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                    {pump.rating} ({pump.totalReviews})
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase font-semibold">Distance</span>
                  <span className="font-bold text-slate-900 text-sm">{pump.distanceKm} km</span>
                </div>
              </div>
            </div>

            {/* Forecourt Amenities Pill Strip */}
            <div className="flex flex-wrap gap-2 px-6 pb-4 pt-1 border-t border-slate-100">
              {pump.amenities.map(a => (
                <span
                  key={a}
                  className="text-[11px] bg-slate-50 border border-slate-200 text-slate-600 font-medium px-2.5 py-1 rounded-lg"
                >
                  ✓ {a}
                </span>
              ))}
            </div>
          </div>

          {/* ─────────────────────────────────────────────────────────────
              STEP 1: VEHICLE TYPE SELECTION
              ───────────────────────────────────────────────────────────── */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-lg bg-blue-600 text-white text-xs font-black flex items-center justify-center shadow-xs">
                  1
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Step 1: Select Vehicle Type</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Allocates matching forecourt bay and nozzle pressure for your vehicle
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-full border border-blue-200">
                {currentVehicleConfig.bayShort} Allocated
              </span>
            </div>

            {/* Vehicle Options Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(Object.keys(VEHICLE_CONFIGS) as VehicleCategory[]).map((vKey) => {
                const cfg = VEHICLE_CONFIGS[vKey];
                const isSelected = selectedVehicleType === vKey;

                return (
                  <button
                    key={vKey}
                    type="button"
                    onClick={() => handleSelectVehicle(vKey)}
                    className={`relative p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'bg-blue-50/90 border-blue-600 text-blue-900 ring-2 ring-blue-500/30 shadow-xs'
                        : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60 text-slate-800'
                    }`}
                  >
                    {isSelected && (
                      <span className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                    )}

                    <div className="space-y-2">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
                          isSelected ? 'bg-blue-600 text-white shadow-2xs' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {renderVehicleIcon(vKey, 'w-5 h-5')}
                      </div>

                      <div>
                        <span className="text-xs font-black block text-slate-900 leading-tight">
                          {cfg.title}
                        </span>
                        <span className="text-[10px] text-slate-500 block mt-0.5 leading-tight">
                          {cfg.badge}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-slate-100/80">
                      <span className="text-[10px] font-bold text-blue-700 block truncate">
                        {cfg.bayShort}
                      </span>
                      <span className="text-[10px] text-slate-500 block truncate">
                        {cfg.avgTurnaround}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ─────────────────────────────────────────────────────────────
              STEP 2: FUEL TYPE & PREPAID AMOUNT (LIVE LITRE CALCULATION)
              ───────────────────────────────────────────────────────────── */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-lg bg-blue-600 text-white text-xs font-black flex items-center justify-center shadow-xs">
                  2
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Step 2: Select Fuel Grade & Type Amount
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Compatible fuels for <strong className="text-slate-700">{currentVehicleConfig.title}</strong> · Litres calculated automatically
                  </p>
                </div>
              </div>

              {stationPrices.length > 0 && (
                <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">
                  {formatVerificationTime(stationPrices[0]?.verifiedAt)}
                </span>
              )}
            </div>

            {/* Fuel Product Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Available Fuel Products:
                </label>
                <span className="text-xs font-mono-nums font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                  Rate: ₹{currentPricePerLitre.toFixed(2)}/L
                </span>
              </div>

              {loadingPrices ? (
                <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                  Loading verified station fuel prices...
                </div>
              ) : stationPrices.length === 0 ? (
                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs flex items-center gap-2.5">
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0" />
                  <div>
                    <strong className="block font-bold">Price unavailable for this station</strong>
                    <span className="text-[11px] text-amber-700">Verification in progress with pump manager. Direct pump rates will appear here.</span>
                  </div>
                </div>
              ) : (
                <FuelPriceDisplay
                  prices={stationPrices}
                  variant="selector"
                  selectedFuelId={selectedFuel}
                  onSelectFuel={(item) => {
                    const mappedType = item.fuelType === 'PREMIUM_PETROL' ? 'premium' : item.fuelType.toLowerCase() as FuelType;
                    setSelectedFuel(mappedType);
                  }}
                />
              )}
            </div>

            {/* ─── Type Fuel Amount & Automatic Litre Calculation ─── */}
            <div className="bg-slate-50/80 rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <label className="text-xs font-black text-slate-900 uppercase tracking-wider block">
                    Type Prepaid Fuel Amount (₹)
                  </label>
                  <span className="text-[11px] text-slate-500 block">
                    Enter the amount you wish to fuel. Litres update in real time.
                  </span>
                </div>

                {/* Amount vs Litres mode toggle */}
                <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5 text-xs font-bold shadow-2xs self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setCalcInputMode('amount')}
                    className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                      calcInputMode === 'amount'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Enter in ₹
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalcInputMode('litres')}
                    className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                      calcInputMode === 'litres'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Enter in Litres
                  </button>
                </div>
              </div>

              {/* Dynamic Input & Live Conversion Card */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                {/* Main Input Field */}
                <div className="sm:col-span-7 relative">
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-black text-slate-400 font-mono-nums">
                      {calcInputMode === 'amount' ? '₹' : 'L'}
                    </span>
                    {calcInputMode === 'amount' ? (
                      <input
                        type="number"
                        min="50"
                        step="50"
                        value={customAmountStr}
                        onChange={(e) => handleAmountInputChange(e.target.value)}
                        placeholder="e.g. 1000"
                        className="w-full bg-white border-2 border-blue-600/60 focus:border-blue-600 rounded-xl pl-9 pr-4 py-3 text-xl font-black text-slate-900 font-mono-nums focus:outline-none focus:ring-4 focus:ring-blue-100 transition-all shadow-xs"
                      />
                    ) : (
                      <input
                        type="number"
                        min="1"
                        step="0.5"
                        value={customLitresStr}
                        onChange={(e) => handleLitresInputChange(e.target.value)}
                        placeholder="e.g. 10"
                        className="w-full bg-white border-2 border-blue-600/60 focus:border-blue-600 rounded-xl pl-9 pr-4 py-3 text-xl font-black text-slate-900 font-mono-nums focus:outline-none focus:ring-4 focus:ring-blue-100 transition-all shadow-xs"
                      />
                    )}
                  </div>
                </div>

                {/* Automatic Calculated Output Badge */}
                <div className="sm:col-span-5 bg-blue-600 text-white rounded-xl p-3 shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-blue-200 tracking-wider block">
                      {calcInputMode === 'amount' ? 'Dispenser Litres' : 'Total Payable'}
                    </span>
                    <strong className="text-lg font-black font-mono-nums block mt-0.5">
                      {calcInputMode === 'amount' ? `≈ ${calculatedLitres} L` : `₹${fuelAmount.toLocaleString('en-IN')}`}
                    </strong>
                  </div>
                  <Calculator className="w-6 h-6 text-blue-200 shrink-0" />
                </div>
              </div>

              {/* Quick Amount Chips (tailored to selected vehicle) */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  Quick Amount Presets for {currentVehicleConfig.title}:
                </span>
                <div className="grid grid-cols-5 gap-2">
                  {currentVehicleConfig.presetAmounts.map((amt) => {
                    const isSelected = fuelAmount === amt;
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => handleQuickPreset(amt)}
                        className={`py-2 px-1 rounded-xl text-xs font-black font-mono-nums border cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        ₹{amt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Automated Refund Note */}
              <div className="flex items-center gap-2.5 text-xs text-slate-600 bg-emerald-50/80 border border-emerald-200/80 p-3 rounded-xl">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  <strong>100% Automated Refund:</strong> Pump meter dispenses to exact paise. Any unspent balance (e.g. ₹920 pumped vs ₹1000 prepaid) is reversed back to your source account automatically.
                </span>
              </div>
            </div>
          </div>

          {/* ─────────────────────────────────────────────────────────────
              STEP 3: SERVICE SLOTS (BASED ON CHOSEN VEHICLE)
              ───────────────────────────────────────────────────────────── */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-3 gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-lg bg-blue-600 text-white text-xs font-black flex items-center justify-center shadow-xs">
                  3
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Step 3: Reserve 15-Minute Slot ({currentVehicleConfig.title})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Dedicated express bay reserved for {selectedDate}
                  </p>
                </div>
              </div>

              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200 self-start sm:self-auto">
                {pump.availableSlotsCount} slots available
              </span>
            </div>

            {/* Vehicle Bay Allocation Banner */}
            <div className="flex items-center gap-3 p-3.5 bg-gradient-to-r from-blue-50 to-indigo-50/60 rounded-xl border border-blue-200/80">
              <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                {renderVehicleIcon(selectedVehicleType, 'w-5 h-5')}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black text-blue-900">
                    {currentVehicleConfig.allocatedBay}
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-full">
                    {currentVehicleConfig.avgTurnaround}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Calibrated for {currentVehicleConfig.title} dimensions & nozzle flow rate. Zero queue delay.
                </p>
              </div>
            </div>

            {/* Date Selector Tabs */}
            <div className="space-y-2">
              <span className="text-xs uppercase font-bold tracking-wider text-slate-500 block">
                Select Service Date:
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {dates.map((d, index) => {
                  const isSelected = selectedDateIndex === index;
                  return (
                    <button
                      key={d.dateStr}
                      onClick={() => setSelectedDateIndex(index)}
                      className={`p-3 rounded-xl border text-center cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-blue-600 text-white border-blue-700 shadow-xs font-semibold ring-2 ring-blue-300'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className="text-[10px] uppercase block opacity-80 font-bold">{d.day}</span>
                      <span className="text-sm font-bold mt-0.5 block">{d.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Traffic Density Legend */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200/80 text-[11px] text-slate-600">
              <span className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">Forecourt Congestion:</span>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="font-bold text-slate-900">Normal Flow</span>
                  <span className="text-slate-400">(&lt;2m)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                  <span className="font-bold text-slate-900">Moderate</span>
                  <span className="text-slate-400">(3-5m)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                  <span className="font-bold text-slate-900">Peak Rush</span>
                  <span className="text-slate-400">(Queue)</span>
                </div>
              </div>
            </div>

            {/* Time Slot Grids */}
            {renderSlotGroup('Morning Hours (08:00 AM – 12:00 PM)', 'morning')}
            {renderSlotGroup('Afternoon Hours (12:00 PM – 05:00 PM)', 'afternoon')}
            {renderSlotGroup('Evening Hours (05:00 PM – 10:00 PM)', 'evening')}
          </div>
        </div>

        {/* ─────────────────────────────────────────────────────────────
            RIGHT COLUMN (4/12): STEP 4 PAYMENT & BOOKING SUMMARY
            ───────────────────────────────────────────────────────────── */}
        <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
            <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-bold text-blue-700 tracking-wider block">
                  Step 4 Preview
                </span>
                <h2 className="text-lg font-bold text-slate-900">Booking Summary</h2>
              </div>
              <span className="w-6 h-6 rounded-lg bg-blue-600 text-white text-xs font-black flex items-center justify-center shadow-xs">
                4
              </span>
            </div>

            {/* Selected Station */}
            <div className="flex items-start gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
              <div className="w-10 h-10 rounded-lg bg-blue-600 text-white font-bold flex items-center justify-center shrink-0 text-xs">
                {pump.brand.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-slate-900 truncate">{pump.name}</h4>
                <p className="text-[11px] text-slate-500 truncate">{pump.area}</p>
              </div>
            </div>

            {/* 4 Steps Parameter Rows */}
            <div className="space-y-3 text-xs">
              {/* Step 1 Vehicle */}
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500 flex items-center gap-1.5">
                  {renderVehicleIcon(selectedVehicleType, 'w-3.5 h-3.5 text-slate-400')}
                  <span>Vehicle Type</span>
                </span>
                <strong className="text-slate-900 font-semibold">{currentVehicleConfig.title}</strong>
              </div>

              {/* Step 2 Fuel */}
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Fuel Selected</span>
                <strong className="text-slate-900 font-semibold capitalize">
                  {selectedFuel} (₹{currentPricePerLitre.toFixed(2)}/L)
                </strong>
              </div>

              {/* Step 2 Amount & Litres */}
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Prepaid Value</span>
                <strong className="text-blue-700 font-bold font-mono-nums">
                  ₹{fuelAmount.toLocaleString('en-IN')} (≈ {calculatedLitres} L)
                </strong>
              </div>

              {/* Step 3 Date & Time */}
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Reserved Slot</span>
                <strong className="text-slate-900 font-bold font-mono-nums">
                  {selectedSlotTime.split(' – ')[0]} · {selectedDate.split(' ')[0]} {selectedDate.split(' ')[1]}
                </strong>
              </div>

              {/* Step 3 Allocated Bay */}
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Allocated Bay</span>
                <strong className="text-emerald-700 font-bold">{currentVehicleConfig.allocatedBay}</strong>
              </div>

              {/* Step 4 Convenience Fee */}
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Convenience Fee</span>
                <span className="text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded text-[10px]">
                  ₹0 (FREE)
                </span>
              </div>

              {/* Total Payable */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-slate-900 font-bold text-sm">Total Payable</span>
                <strong className="text-xl font-black text-slate-900 font-mono-nums">
                  ₹{fuelAmount.toLocaleString('en-IN')}
                </strong>
              </div>
            </div>

            {/* Zero Queue Guarantee */}
            <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-100 text-xs text-blue-900 flex items-center gap-2">
              <Check className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Zero-queue express lane entry upon presentation of boarding pass QR code.</span>
            </div>

            {/* Desktop Proceed to Step 4 CTA Button */}
            <Button
              size="lg"
              disabled={!isPriceAvailable || fuelAmount <= 0}
              className="w-full font-bold shadow-sm"
              onClick={handleProceed}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Proceed to Step 4: Payment (₹{fuelAmount.toLocaleString('en-IN')})
            </Button>
          </div>
        </div>
      </div>

      {/* Mobile/Tablet Only Sticky Bottom Bar (< 1024px) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 p-4 z-40 shadow-lg">
        <div className="max-w-md mx-auto flex items-center justify-between gap-4">
          <div>
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">
              Step 4: Total Payable
            </span>
            <div className="text-base font-black text-slate-900 font-mono-nums">
              ₹{fuelAmount.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-600">
              ≈ {calculatedLitres} L · {currentVehicleConfig.title}
            </div>
          </div>

          <Button
            size="md"
            disabled={!isPriceAvailable || fuelAmount <= 0}
            onClick={handleProceed}
          >
            Step 4: Pay ₹{fuelAmount.toLocaleString('en-IN')}
          </Button>
        </div>
      </div>
    </div>
  );
};
