import React from 'react';
import { ArrowLeft, Share2, Star, MapPin, Check } from 'lucide-react';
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
        <h4 className="text-xs uppercase font-bold tracking-wider text-slate-500">{groupName}</h4>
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
                className={`touch-target p-3 rounded-lg text-left border transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'bg-blue-50 border-blue-600 text-blue-900 ring-1 ring-blue-600 shadow-xs'
                    : isBooked
                    ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                    : isAlmostFull
                    ? 'bg-white border-amber-300 text-slate-800 hover:border-amber-500 shadow-xs'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300 shadow-xs'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-bold font-mono-nums">{slot.time.split(' – ')[0]}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                </div>
                <div className="flex items-center justify-between w-full mt-1 text-[11px]">
                  <span className="text-slate-500">15 min window</span>
                  <span
                    className={`font-semibold ${
                      isBooked
                        ? 'text-slate-400'
                        : isAlmostFull
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                    }`}
                  >
                    {isBooked ? 'Booked' : isAlmostFull ? '1 Bay Left' : 'Available'}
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
    <div className="space-y-6 pb-32 max-w-4xl mx-auto px-4 pt-5">
      {/* Top Breadcrumb Header */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 shadow-xs cursor-pointer flex items-center gap-1.5 text-xs font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>All Stations</span>
        </button>
        <button
          onClick={() => {
            if (navigator.share) {
              navigator.share({ title: pump.name, text: pump.address, url: window.location.href });
            }
          }}
          className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 shadow-xs cursor-pointer"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Station Overview Hero */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0 relative flex items-center justify-center font-bold text-slate-700 text-base">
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
                  {pump.brand} Partner
                </span>
                <span className="text-xs text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  Open Now
                </span>
              </div>
              <h1 className="text-xl font-bold text-slate-900 mt-1">{pump.name}</h1>
              <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{pump.address}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-600 sm:text-right border-t sm:border-t-0 pt-2 sm:pt-0 w-full sm:w-auto font-mono-nums">
            <div>
              <span className="text-[10px] text-slate-400 block uppercase font-semibold">Rating</span>
              <span className="font-bold text-amber-600 flex items-center gap-1">
                <Star className="w-3.5 h-3.5 fill-amber-500" />
                {pump.rating} ({pump.totalReviews})
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block uppercase font-semibold">Distance</span>
              <span className="font-bold text-slate-900">{pump.distanceKm} km</span>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block uppercase font-semibold">Hours</span>
              <span className="font-bold text-slate-900 font-sans">{pump.openHours}</span>
            </div>
          </div>
        </div>

        {/* Amenities Pill Bar */}
        <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-100 flex flex-wrap gap-2 text-xs text-slate-600">
          {pump.amenities.map(a => (
            <span key={a} className="bg-white px-2.5 py-1 rounded border border-slate-200 shadow-2xs font-medium">
              ✓ {a}
            </span>
          ))}
        </div>
      </div>

      {/* Available Fuel Products & Pricing */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
        <h3 className="text-xs uppercase font-bold tracking-wider text-slate-500">
          Select Fuel Product & View Daily Rate
        </h3>
        <div className="grid grid-cols-3 gap-3">
          {[
            { type: 'petrol' as FuelType, name: 'Petrol (MS)', price: pump.prices.petrol },
            { type: 'diesel' as FuelType, name: 'Diesel (HSD)', price: pump.prices.diesel },
            { type: 'premium' as FuelType, name: 'XP95 Premium', price: pump.prices.premium },
          ].map(f => (
            <button
              key={f.type}
              onClick={() => setSelectedFuel(f.type)}
              className={`p-3.5 rounded-lg border text-left cursor-pointer transition-all ${
                selectedFuel === f.type
                  ? 'bg-blue-50 border-blue-600 text-blue-900 ring-1 ring-blue-600 shadow-xs'
                  : 'bg-white border-slate-200 hover:border-slate-300 text-slate-800'
              }`}
            >
              <span className="text-xs font-semibold text-slate-500 block">{f.name}</span>
              <span className="text-lg font-bold font-mono-nums text-slate-900 mt-0.5 block">₹{f.price}</span>
              <span className="text-[10px] text-slate-400">per litre</span>
            </button>
          ))}
        </div>
      </div>

      {/* Date Tabs */}
      <div className="space-y-2">
        <h3 className="text-xs uppercase font-bold tracking-wider text-slate-500">Select Booking Date</h3>
        <div className="grid grid-cols-4 gap-2.5">
          {dates.map((d, index) => {
            const isSelected = selectedDateIndex === index;
            return (
              <button
                key={d.dateStr}
                onClick={() => setSelectedDateIndex(index)}
                className={`touch-target p-2.5 rounded-lg border text-center cursor-pointer transition-all ${
                  isSelected
                    ? 'bg-blue-600 text-white border-blue-700 shadow-xs font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="text-[10px] uppercase block opacity-80">{d.day}</span>
                <span className="text-xs font-bold mt-0.5 block">{d.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Time Slot Selection Grid */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Available Time Slots</h3>
            <p className="text-xs text-slate-500">Reserve a dedicated express bay for {dates[selectedDateIndex].dateStr}</p>
          </div>
          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200">
            {pump.availableSlotsCount} slots available
          </span>
        </div>

        {renderSlotGroup('Morning Hours (08:00 AM – 12:00 PM)', 'morning')}
        {renderSlotGroup('Afternoon Hours (12:00 PM – 05:00 PM)', 'afternoon')}
        {renderSlotGroup('Evening Hours (05:00 PM – 10:00 PM)', 'evening')}
      </div>

      {/* Sticky Bottom Action Bar */}
      <div className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 p-4 z-40 shadow-lg">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
          <div>
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Selected Slot</span>
            <div className="text-sm font-bold text-slate-900 font-mono-nums">{selectedSlotTime}</div>
            <div className="text-xs text-slate-600 capitalize">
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
            Continue to Fuel & Payment
          </Button>
        </div>
      </div>
    </div>
  );
};
