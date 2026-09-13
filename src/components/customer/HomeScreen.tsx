import React from 'react';
import { Search, MapPin, Star, Clock, ArrowRight, ShieldCheck, Zap, Ticket, Sparkles } from 'lucide-react';
import { PumpStation, Booking } from '../../types';
import { storageService } from '../../services/storage';
import { Button } from '../common/Button';

interface HomeScreenProps {
  onNavigate: (route: string) => void;
  onSelectPump: (pumpId: string) => void;
  currentLocation: string;
  onChangeLocation: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onNavigate,
  onSelectPump,
  currentLocation,
  onChangeLocation,
}) => {
  const [searchQuery, setSearchQuery] = React.useState('');
  const [pumps, setPumps] = React.useState<PumpStation[]>([]);
  const [activeBooking, setActiveBooking] = React.useState<Booking | null>(null);

  React.useEffect(() => {
    const updateData = () => {
      const allPumps = storageService.getPumps().filter(p => p.approvalStatus === 'APPROVED');
      setPumps(allPumps);
      const bookings = storageService.getBookings();
      const upcoming = bookings.find(b => b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'ARRIVING');
      setActiveBooking(upcoming || null);
    };

    updateData();
    return storageService.subscribe(updateData);
  }, []);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const filteredPumps = pumps.filter(p =>
    p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.area.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.brand.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6 pb-24 max-w-5xl mx-auto px-4 pt-5">
      {/* Top Welcome */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{getGreeting()}, Mohan</h1>
          <p className="text-sm text-slate-500 mt-0.5">Book your fuel slot in advance and skip the station queue.</p>
        </div>

        <div className="flex items-center gap-2 bg-white border border-slate-200 px-3 py-1.5 rounded-lg shadow-xs self-start sm:self-auto">
          <Sparkles className="w-4 h-4 text-amber-500" />
          <div className="text-left sm:text-right">
            <span className="text-[10px] text-slate-500 font-semibold uppercase block">Today's Petrol</span>
            <span className="text-xs font-bold text-slate-900 font-mono-nums">₹100.75 / L</span>
          </div>
        </div>
      </div>

      {/* Main Search & Location Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
        {/* Search Input */}
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search petrol pump, brand (HP, IndianOil, BPCL, Shell), or area..."
            className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition-all"
          />
        </div>

        {/* Location Row */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <MapPin className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Station area:</span>
            <button
              onClick={onChangeLocation}
              className="text-blue-700 font-semibold hover:underline cursor-pointer"
            >
              {currentLocation}
            </button>
          </div>

          <Button
            size="sm"
            onClick={() => onNavigate('/customer/pumps')}
            rightIcon={<ArrowRight className="w-4 h-4" />}
          >
            Browse All Pumps
          </Button>
        </div>
      </div>

      {/* Active Upcoming Pass Quick Card (if user has active booking) */}
      {activeBooking && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 shadow-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Ticket className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-100 text-blue-800 px-2 py-0.5 rounded">
                  Upcoming Slot
                </span>
                <span className="text-xs text-slate-500 font-mono-nums">{activeBooking.id}</span>
              </div>
              <h4 className="text-sm font-bold text-slate-900 mt-1">{activeBooking.pumpName}</h4>
              <p className="text-xs text-slate-600 flex items-center gap-1.5 mt-0.5 font-mono-nums">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>{activeBooking.date} · {activeBooking.timeSlot}</span>
              </p>
            </div>
          </div>

          <Button
            size="sm"
            variant="secondary"
            onClick={() => onNavigate(`/customer/bookings/${activeBooking.id}`)}
          >
            View Pass
          </Button>
        </div>
      )}

      {/* Daily Rates Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs text-center">
          <span className="text-xs font-semibold text-slate-500 block">Petrol (MS)</span>
          <span className="text-base font-bold text-slate-900 font-mono-nums mt-0.5 block">₹100.75</span>
          <span className="text-[10px] text-slate-400">per litre</span>
        </div>
        <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs text-center">
          <span className="text-xs font-semibold text-slate-500 block">Diesel (HSD)</span>
          <span className="text-base font-bold text-slate-900 font-mono-nums mt-0.5 block">₹92.34</span>
          <span className="text-[10px] text-slate-400">per litre</span>
        </div>
        <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs text-center">
          <span className="text-xs font-semibold text-slate-500 block">XP95 Premium</span>
          <span className="text-base font-bold text-slate-900 font-mono-nums mt-0.5 block">₹108.50</span>
          <span className="text-[10px] text-slate-400">per litre</span>
        </div>
      </div>

      {/* Nearby Pumps Section Header */}
      <div className="flex items-center justify-between pt-2">
        <div>
          <h2 className="text-base font-bold text-slate-900">Nearby Fuel Stations</h2>
          <p className="text-xs text-slate-500">Reserved express bays with zero waiting</p>
        </div>
        <button
          onClick={() => onNavigate('/customer/pumps')}
          className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer"
        >
          <span>View All</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Station Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredPumps.slice(0, 4).map((pump) => (
          <div
            key={pump.id}
            onClick={() => onSelectPump(pump.id)}
            className="surface-card surface-card-hover p-4 cursor-pointer flex flex-col justify-between group"
          >
            <div>
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0 relative flex items-center justify-center font-bold text-slate-600 text-xs">
                    <span className="font-bold text-slate-700">{pump.brand.slice(0, 2).toUpperCase()}</span>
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
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      {pump.brand}
                    </span>
                    <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                      {pump.name}
                    </h3>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 font-mono-nums">
                      <span className="flex items-center gap-1 text-amber-600 font-semibold">
                        <Star className="w-3 h-3 fill-amber-500" />
                        {pump.rating}
                      </span>
                      <span>·</span>
                      <span>{pump.distanceKm} km</span>
                    </div>
                  </div>
                </div>

                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                    pump.isOpen
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  {pump.isOpen ? 'Open' : 'Closed'}
                </span>
              </div>

              {/* Slot Availability row */}
              <div className="mt-3 flex items-center justify-between bg-slate-50 px-3 py-2 rounded-lg border border-slate-100 text-xs">
                <div className="flex items-center gap-1.5 text-slate-700">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="font-bold text-slate-900 font-mono-nums">{pump.availableSlotsCount} slots</span>
                  <span className="text-slate-500">available today</span>
                </div>
                <span className="text-slate-500 text-[11px]">~{pump.approxServiceTime} service</span>
              </div>
            </div>

            {/* Bottom price and action */}
            <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
              <div className="text-xs text-slate-600 font-mono-nums">
                <span>Petrol: </span>
                <strong className="text-slate-900">₹{pump.prices.petrol}/L</strong>
              </div>
              <span className="text-xs font-semibold text-blue-600 group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
                View Slots <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Trust & Guarantee Section */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-start gap-3">
          <div className="p-2 rounded-lg bg-blue-50 text-blue-600 shrink-0">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">Zero Queue Guarantee</h4>
            <p className="text-xs text-slate-500 mt-0.5">Reserved express bay access upon arrival at station.</p>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-start gap-3">
          <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">Automated Refunds</h4>
            <p className="text-xs text-slate-500 mt-0.5">Any difference in actual fuel dispensed is instantly refunded.</p>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex items-start gap-3">
          <div className="p-2 rounded-lg bg-amber-50 text-amber-600 shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">Fast Turnaround</h4>
            <p className="text-xs text-slate-500 mt-0.5">Average 6-minute turnaround time from entry to exit.</p>
          </div>
        </div>
      </div>
    </div>
  );
};
