import React from 'react';
import { ArrowLeft, Share2, Star, MapPin, Clock, ShieldCheck, Check, Fuel, Phone, AlertCircle } from 'lucide-react';
import { PumpStation, FuelType, TimeSlot, SlotGroup } from '../../types';
import { Button } from '../common/Button';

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

export const PumpDetailsScreen: React.FC<PumpDetailsScreenProps> = ({
  pump,
  onBack,
  onProceedToBooking,
}) => {
  const dates = [
    { label: 'Today', dateStr: '13 Sep 2026', day: 'Sun' },
    { label: 'Tomorrow', dateStr: '14 Sep 2026', day: 'Mon' },
    { label: '15 Sep', dateStr: '15 Sep 2026', day: 'Tue' },
    { label: '16 Sep', dateStr: '16 Sep 2026', day: 'Wed' },
  ];

  const [selectedDateIndex, setSelectedDateIndex] = React.useState(0);
  const [selectedFuel, setSelectedFuel] = React.useState<FuelType>('petrol');
  const [selectedSlotTime, setSelectedSlotTime] = React.useState<string>('07:30 PM – 07:45 PM');

  // Realistic mock slots for the pump
  const slots: TimeSlot[] = [
    // Morning
    { id: 's1', pumpId: pump.id, time: '08:00 AM – 08:15 AM', group: 'morning', status: 'BOOKED', capacity: 3, bookedCount: 3, durationMin: 15 },
    { id: 's2', pumpId: pump.id, time: '08:15 AM – 08:30 AM', group: 'morning', status: 'ALMOST_FULL', capacity: 3, bookedCount: 2, durationMin: 15 },
    { id: 's3', pumpId: pump.id, time: '08:30 AM – 08:45 AM', group: 'morning', status: 'AVAILABLE', capacity: 3, bookedCount: 0, durationMin: 15 },
    { id: 's4', pumpId: pump.id, time: '08:45 AM – 09:00 AM', group: 'morning', status: 'AVAILABLE', capacity: 3, bookedCount: 1, durationMin: 15 },
    
    // Afternoon
    { id: 's5', pumpId: pump.id, time: '01:00 PM – 01:15 PM', group: 'afternoon', status: 'AVAILABLE', capacity: 3, bookedCount: 0, durationMin: 15 },
    { id: 's6', pumpId: pump.id, time: '01:15 PM – 01:30 PM', group: 'afternoon', status: 'AVAILABLE', capacity: 3, bookedCount: 1, durationMin: 15 },
    { id: 's7', pumpId: pump.id, time: '02:00 PM – 02:15 PM', group: 'afternoon', status: 'BOOKED', capacity: 3, bookedCount: 3, durationMin: 15 },
    { id: 's8', pumpId: pump.id, time: '03:30 PM – 03:45 PM', group: 'afternoon', status: 'AVAILABLE', capacity: 3, bookedCount: 0, durationMin: 15 },

    // Evening
    { id: 's9', pumpId: pump.id, time: '06:00 PM – 06:15 PM', group: 'evening', status: 'BOOKED', capacity: 3, bookedCount: 3, durationMin: 15 },
    { id: 's10', pumpId: pump.id, time: '06:30 PM – 06:45 PM', group: 'evening', status: 'ALMOST_FULL', capacity: 3, bookedCount: 2, durationMin: 15 },
    { id: 's11', pumpId: pump.id, time: '07:00 PM – 07:15 PM', group: 'evening', status: 'AVAILABLE', capacity: 3, bookedCount: 1, durationMin: 15 },
    { id: 's12', pumpId: pump.id, time: '07:30 PM – 07:45 PM', group: 'evening', status: 'AVAILABLE', capacity: 3, bookedCount: 1, durationMin: 15 },
    { id: 's13', pumpId: pump.id, time: '08:00 PM – 08:15 PM', group: 'evening', status: 'AVAILABLE', capacity: 3, bookedCount: 0, durationMin: 15 },
    { id: 's14', pumpId: pump.id, time: '08:30 PM – 08:45 PM', group: 'evening', status: 'AVAILABLE', capacity: 3, bookedCount: 0, durationMin: 15 },
  ];

  const renderSlotGroup = (groupName: string, groupKey: SlotGroup) => {
    const groupSlots = slots.filter(s => s.group === groupKey);
    return (
      <div className="space-y-2">
        <h4 className="text-xs uppercase font-bold tracking-wider text-slate-400">{groupName}</h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {groupSlots.map(slot => {
            const isSelected = selectedSlotTime === slot.time;
            const isBooked = slot.status === 'BOOKED' || slot.status === 'BLOCKED';
            const isAlmostFull = slot.status === 'ALMOST_FULL';

            return (
              <button
                key={slot.id}
                disabled={isBooked}
                onClick={() => setSelectedSlotTime(slot.time)}
                className={`touch-target p-2.5 rounded-xl text-left border transition-all flex flex-col justify-between ${
                  isSelected
                    ? 'bg-sky-600/20 border-sky-500 text-white shadow-md ring-1 ring-sky-500'
                    : isBooked
                    ? 'bg-slate-900/30 border-slate-800/40 text-slate-600 cursor-not-allowed'
                    : isAlmostFull
                    ? 'bg-slate-900/90 border-amber-500/40 text-slate-200 hover:border-amber-400'
                    : 'bg-slate-900/90 border-slate-800 text-slate-200 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-bold font-mono-nums">{slot.time.split(' – ')[0]}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                  {isAlmostFull && !isSelected && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" title="Filling Fast" />
                  )}
                </div>
                <div className="flex items-center justify-between w-full mt-1 text-[10px]">
                  <span className="text-slate-400">15 min slot</span>
                  <span
                    className={`font-semibold ${
                      isBooked
                        ? 'text-slate-600'
                        : isAlmostFull
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                    }`}
                  >
                    {isBooked ? 'Booked' : isAlmostFull ? '1 Left' : 'Available'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 pb-32 max-w-3xl mx-auto px-4 pt-3">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white transition-colors touch-target"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Station Overview</span>
        <button
          onClick={() => {
            if (navigator.share) {
              navigator.share({ title: pump.name, text: pump.address, url: window.location.href });
            }
          }}
          className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white transition-colors touch-target"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Hero Card */}
      <div className="surface-card overflow-hidden rounded-2xl border-slate-800 shadow-xl">
        <div className="relative h-44 sm:h-52 w-full bg-slate-800">
          <img
            src={pump.imageUrl}
            alt={pump.name}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
          <div className="absolute top-3 left-3 bg-slate-900/90 backdrop-blur-md px-2.5 py-1 rounded-lg border border-slate-700 text-xs font-bold text-sky-400">
            {pump.brand} Partner Station
          </div>
          <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between">
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">{pump.name}</h1>
              <p className="text-xs text-slate-300 flex items-center gap-1.5 mt-0.5">
                <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate">{pump.address}</span>
              </p>
            </div>
          </div>
        </div>

        {/* Station Stats Row */}
        <div className="grid grid-cols-3 gap-2 p-3 bg-slate-900 border-t border-slate-800 text-center text-xs">
          <div className="p-2 rounded-lg bg-slate-950/50">
            <span className="text-[10px] text-slate-400 uppercase font-semibold">Rating</span>
            <div className="font-bold text-amber-400 flex items-center justify-center gap-1 mt-0.5">
              <Star className="w-3.5 h-3.5 fill-amber-400" />
              <span>{pump.rating}</span>
              <span className="text-slate-500 text-[10px]">({pump.totalReviews})</span>
            </div>
          </div>

          <div className="p-2 rounded-lg bg-slate-950/50">
            <span className="text-[10px] text-slate-400 uppercase font-semibold">Distance</span>
            <div className="font-bold text-white mt-0.5 font-mono-nums">{pump.distanceKm} km</div>
          </div>

          <div className="p-2 rounded-lg bg-slate-950/50">
            <span className="text-[10px] text-slate-400 uppercase font-semibold">Status</span>
            <div className="font-bold text-emerald-400 mt-0.5 flex items-center justify-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Open 24/7</span>
            </div>
          </div>
        </div>
      </div>

      {/* Available Fuels & Live Rates */}
      <div className="surface-card p-4 rounded-2xl border-slate-800 space-y-2.5">
        <h3 className="text-xs uppercase font-bold tracking-wider text-slate-400">Available Fuel & Current Rates</h3>
        <div className="grid grid-cols-3 gap-2">
          {[
            { type: 'petrol' as FuelType, name: 'Petrol (MS)', price: pump.prices.petrol, color: 'text-sky-400', border: 'border-sky-500/40' },
            { type: 'diesel' as FuelType, name: 'Diesel (HSD)', price: pump.prices.diesel, color: 'text-emerald-400', border: 'border-emerald-500/40' },
            { type: 'premium' as FuelType, name: 'XP95 Premium', price: pump.prices.premium, color: 'text-amber-400', border: 'border-amber-500/40' },
          ].map(f => (
            <button
              key={f.type}
              onClick={() => setSelectedFuel(f.type)}
              className={`p-3 rounded-xl border text-left transition-all ${
                selectedFuel === f.type
                  ? `bg-slate-800 ${f.border} ring-1 ring-sky-500/40 shadow`
                  : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              <span className="text-[10px] uppercase font-bold block text-slate-400">{f.name}</span>
              <span className={`text-base font-bold font-mono-nums mt-0.5 block ${f.color}`}>
                ₹{f.price}
              </span>
              <span className="text-[10px] text-slate-500">per litre</span>
            </button>
          ))}
        </div>
      </div>

      {/* Amenities */}
      <div className="flex flex-wrap gap-2 text-xs">
        {pump.amenities.map(a => (
          <span key={a} className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-300 font-medium">
            ✓ {a}
          </span>
        ))}
      </div>

      {/* Date Selector */}
      <div className="space-y-2">
        <h3 className="text-xs uppercase font-bold tracking-wider text-slate-400">Select Date</h3>
        <div className="grid grid-cols-4 gap-2">
          {dates.map((d, index) => {
            const isSelected = selectedDateIndex === index;
            return (
              <button
                key={d.dateStr}
                onClick={() => setSelectedDateIndex(index)}
                className={`touch-target p-2.5 rounded-xl border text-center transition-all ${
                  isSelected
                    ? 'bg-sky-600 text-white border-sky-500 shadow-md'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="text-[10px] uppercase font-semibold opacity-80">{d.day}</div>
                <div className="text-sm font-bold mt-0.5">{d.label}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Slot Selection Section */}
      <div className="surface-card p-4 rounded-2xl border-slate-800 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <div>
            <h3 className="text-sm font-bold text-white">Select Express Slot</h3>
            <p className="text-xs text-slate-400">Guaranteed bay reservation for {dates[selectedDateIndex].dateStr}</p>
          </div>
          <span className="text-xs font-mono-nums text-sky-400 font-bold bg-sky-950/60 px-2 py-1 rounded border border-sky-800/40">
            {pump.availableSlotsCount} slots open
          </span>
        </div>

        {renderSlotGroup('Morning (08:00 AM – 12:00 PM)', 'morning')}
        {renderSlotGroup('Afternoon (12:00 PM – 05:00 PM)', 'afternoon')}
        {renderSlotGroup('Evening (05:00 PM – 10:00 PM)', 'evening')}
      </div>

      {/* Sticky Bottom Bar with CTA */}
      <div className="fixed bottom-0 inset-x-0 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 p-4 z-40">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div>
            <div className="text-[10px] uppercase text-slate-400 font-semibold">Selected Slot</div>
            <div className="text-sm font-bold text-white font-mono-nums">{selectedSlotTime}</div>
            <div className="text-xs text-amber-400 font-medium capitalize">
              {dates[selectedDateIndex].dateStr} · {selectedFuel}
            </div>
          </div>

          <Button
            size="lg"
            onClick={() =>
              onProceedToBooking({
                pump,
                selectedDate: dates[selectedDateIndex].dateStr,
                selectedSlot: selectedSlotTime,
                selectedFuel,
              })
            }
          >
            Continue to Fuel
          </Button>
        </div>
      </div>
    </div>
  );
};
