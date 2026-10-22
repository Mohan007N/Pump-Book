import React from 'react';
import { ArrowLeft, ArrowRight, Share2, Star, MapPin, Check, Radio, AlertCircle } from 'lucide-react';
import { PumpStation, FuelType, TimeSlot, SlotGroup, FuelPriceItem } from '../../types';
import { Button } from '../common/Button';
import { api } from '../../services/api';
import { wsClient } from '../../services/websocket';
import { FuelPriceDisplay } from '../fuel-prices/FuelPriceDisplay';
import { formatVerificationTime } from '../../utils/fuelPriceHelpers';

interface PumpDetailsScreenProps {
  pump: PumpStation;
  onBack: () => void;
  onProceedToBooking: (params: {
    pump: PumpStation;
    selectedDate: string;
    selectedSlot: string;
    selectedFuel: FuelType;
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

  const [selectedDateIndex, setSelectedDateIndex] = React.useState(0);
  const [selectedFuel, setSelectedFuel] = React.useState<FuelType>('petrol');
  const [selectedSlotTime, setSelectedSlotTime] = React.useState<string>('07:30 PM – 07:45 PM');
  const [slotsList, setSlotsList] = React.useState<TimeSlot[]>(FALLBACK_SLOTS);
  const [liveSyncCount, setLiveSyncCount] = React.useState(0);

  // Dynamic Fuel Prices State
  const [stationPrices, setStationPrices] = React.useState<FuelPriceItem[]>([]);
  const [loadingPrices, setLoadingPrices] = React.useState(true);

  const selectedDate = dates[selectedDateIndex].dateStr;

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

    // Subscribe to WebSocket live price updates for this pump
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

    // Subscribe to WebSocket live updates for this station
    const unsub = wsClient.subscribe(`slots:${pump.id}`, () => {
      setLiveSyncCount(c => c + 1);
      loadSlots();
    });

    return () => {
      isMounted = false;
      unsub();
    };
  }, [pump.id, selectedDate]);

  const getSlotTraffic = (slot: TimeSlot) => {
    const isBooked = slot.status === 'BOOKED' || slot.status === 'BLOCKED';
    const isAlmostFull = slot.status === 'ALMOST_FULL' || (slot.capacity - slot.bookedCount <= 1);
    
    // Extract hour for peak traffic determination
    const timeStart = slot.time.split(' – ')[0] || '';
    const hour = parseInt(timeStart.split(':')[0], 10) || 8;
    const isPM = timeStart.includes('PM');
    const normalizedHour = (isPM && hour !== 12) ? hour + 12 : (!isPM && hour === 12) ? 0 : hour;
    const isRushHour = (normalizedHour >= 8 && normalizedHour <= 9) || (normalizedHour >= 18 && normalizedHour <= 19);

    if (isBooked || (isRushHour && isAlmostFull)) {
      return {
        level: 'peak',
        label: isBooked ? 'Full' : 'Peak Rush',
        wait: isBooked ? 'Full' : '~8-10m wait',
        dotColor: 'bg-rose-500',
        barColor: 'bg-rose-500',
        badgeBg: 'bg-rose-50 text-rose-700 border-rose-200',
        trafficDesc: isBooked ? 'Forecourt Full' : 'Heavy Rush',
      };
    }

    if (isAlmostFull || isRushHour) {
      return {
        level: 'moderate',
        label: 'Moderate',
        wait: '~3-5m wait',
        dotColor: 'bg-amber-500',
        barColor: 'bg-amber-500',
        badgeBg: 'bg-amber-50 text-amber-700 border-amber-200',
        trafficDesc: 'Steady Flow',
      };
    }

    return {
      level: 'normal',
      label: 'Normal Flow',
      wait: '<2m wait',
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
                {/* Traffic Color Line on Bottom */}
                <div className={`absolute bottom-0 inset-x-0 h-1 ${traffic.barColor}`} />

                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-black font-mono-nums tracking-tight">
                    {slot.time.split(' – ')[0]}
                  </span>
                  
                  {/* Real-time traffic badge */}
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold flex items-center gap-1 border ${traffic.badgeBg}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${traffic.dotColor} ${traffic.level === 'normal' ? 'animate-pulse' : ''}`} />
                    <span>{traffic.label}</span>
                  </span>
                </div>

                <div className="flex items-center justify-between w-full mt-2 text-[11px]">
                  <span className="text-slate-500 font-medium">
                    {traffic.trafficDesc}
                  </span>
                  <span className="font-bold font-mono-nums text-slate-700">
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

  const selectedPriceItem = stationPrices.find(
    (p) =>
      p.fuelType.toLowerCase() === selectedFuel ||
      (p.fuelType === 'PREMIUM_PETROL' && selectedFuel === 'premium')
  ) || stationPrices[0] || null;

  const isPriceAvailable = Boolean(selectedPriceItem && selectedPriceItem.pricePerLitre > 0);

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

      {/* Desktop 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column (8/12 on desktop): Station Hero, Fuels, Dates, Slot Grid */}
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

            <p className="text-xs text-slate-600 flex items-center gap-1.5 pt-2 border-t border-slate-100">
              <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
              <span>{pump.address}</span>
            </p>

            {/* Forecourt Amenities Pill Strip */}
            <div className="flex flex-wrap gap-2 pt-1">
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

          {/* Available Fuel Products & Pricing Selector */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs uppercase font-bold tracking-wider text-slate-500">
                Step 1: Select Fuel Product
              </h3>
              {stationPrices.length > 0 && (
                <span className="text-[11px] text-slate-400 font-medium">
                  {formatVerificationTime(stationPrices[0]?.verifiedAt)}
                </span>
              )}
            </div>

            {loadingPrices ? (
              <div className="py-8 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                Loading verified station prices...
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

          {/* Date Selector Tabs */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <h3 className="text-xs uppercase font-bold tracking-wider text-slate-500">Step 2: Select Booking Date</h3>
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

          {/* Time Slot Selection Grid */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Step 3: Choose 15-Minute Service Slot</h3>
                <p className="text-xs text-slate-500 mt-0.5">Reserve dedicated express forecourt bay for {selectedDate}</p>
              </div>
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                {pump.availableSlotsCount} slots available
              </span>
            </div>

            {/* Live Forecourt Road-Traffic Density Legend */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200/80 text-[11px] text-slate-600">
              <span className="font-bold text-slate-700 uppercase tracking-wider text-[10px]">Forecourt Congestion:</span>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="font-bold text-slate-900">Normal Flow</span>
                  <span className="text-slate-400">(&lt;2m wait)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                  <span className="font-bold text-slate-900">Moderate</span>
                  <span className="text-slate-400">(3-5m wait)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                  <span className="font-bold text-slate-900">Peak Rush</span>
                  <span className="text-slate-400">(Heavy Queue)</span>
                </div>
              </div>
            </div>

            {renderSlotGroup('Morning Hours (08:00 AM – 12:00 PM)', 'morning')}
            {renderSlotGroup('Afternoon Hours (12:00 PM – 05:00 PM)', 'afternoon')}
            {renderSlotGroup('Evening Hours (05:00 PM – 10:00 PM)', 'evening')}
          </div>
        </div>

        {/* Right Column (4/12 on desktop): Sticky Booking Summary Card */}
        <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <span className="text-[10px] uppercase font-bold text-blue-700 tracking-wider block">Express Reservation</span>
              <h2 className="text-lg font-bold text-slate-900">Booking Summary</h2>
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

            {/* Parameter Rows */}
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Date</span>
                <strong className="text-slate-900 font-semibold">{selectedDate}</strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Time Window</span>
                <strong className="text-blue-700 font-bold font-mono-nums">{selectedSlotTime}</strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Fuel Selected</span>
                {isPriceAvailable ? (
                  <strong className="text-slate-900 font-semibold capitalize">
                    {selectedPriceItem.productName} (₹{selectedPriceItem.pricePerLitre.toFixed(2)}/{selectedPriceItem.unit || 'L'})
                  </strong>
                ) : (
                  <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded text-[11px] font-semibold border border-amber-200">
                    Price unavailable
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Allocated Bay</span>
                <strong className="text-emerald-700 font-bold">Express Bay 1</strong>
              </div>
            </div>

            {/* Guarantee Tag */}
            <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-100 text-xs text-blue-900 flex items-center gap-2">
              <Check className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Zero-queue express lane entry upon presentation of boarding pass QR code.</span>
            </div>

            {/* Desktop CTA Button */}
            <Button
              size="lg"
              disabled={!isPriceAvailable}
              className="w-full font-bold shadow-sm"
              onClick={() =>
                onProceedToBooking({
                  pump,
                  selectedDate,
                  selectedSlot: selectedSlotTime,
                  selectedFuel,
                })
              }
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              {isPriceAvailable ? 'Proceed to Fast Checkout' : 'Price Unavailable'}
            </Button>
          </div>
        </div>
      </div>

      {/* Mobile/Tablet Only Sticky Bottom Bar (< 1024px) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 p-4 z-40 shadow-lg">
        <div className="max-w-md mx-auto flex items-center justify-between gap-4">
          <div>
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Selected Slot</span>
            <div className="text-sm font-bold text-slate-900 font-mono-nums">{selectedSlotTime}</div>
            <div className="text-xs text-slate-600 capitalize">
              {selectedDate} · {selectedFuel}
            </div>
          </div>

          <Button
            size="md"
            disabled={!isPriceAvailable}
            onClick={() =>
              onProceedToBooking({
                pump,
                selectedDate,
                selectedSlot: selectedSlotTime,
                selectedFuel,
              })
            }
          >
            {isPriceAvailable ? 'Checkout' : 'Price Unavailable'}
          </Button>
        </div>
      </div>
    </div>
  );
};
