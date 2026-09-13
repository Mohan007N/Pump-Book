import React from 'react';
import { Search, MapPin, Star, Clock, Fuel, ArrowRight, ShieldCheck, Zap, Ticket, Sparkles, Navigation } from 'lucide-react';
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
    <div className="space-y-5 pb-24 max-w-4xl mx-auto px-4 pt-3">
      {/* Top Welcome & Tagline */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs uppercase font-bold tracking-wider text-sky-400">Express Fuel Booking</span>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">{getGreeting()}, Mohan</h1>
          <p className="text-xs text-slate-400 mt-0.5">Book your fuel. Skip the queue.</p>
        </div>

        <div className="hidden sm:flex items-center gap-2 bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-xl">
          <Sparkles className="w-4 h-4 text-amber-400" />
          <div className="text-right">
            <div className="text-[10px] text-slate-400 uppercase font-bold">Today's Petrol</div>
            <div className="text-xs font-bold text-white font-mono-nums">₹100.75 / L</div>
          </div>
        </div>
      </div>

      {/* Main Search & Location Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 shadow-lg space-y-3">
        {/* Search Input */}
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Where do you need fuel? Search station or brand..."
            className="w-full bg-slate-950/80 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500 transition-colors"
          />
        </div>

        {/* Location Row & CTA */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="text-slate-500">Using location:</span>
            <button
              onClick={onChangeLocation}
              className="text-slate-200 font-medium hover:text-sky-400 underline underline-offset-2 transition-colors truncate max-w-[200px]"
            >
              {currentLocation}
            </button>
          </div>

          <Button
            size="sm"
            onClick={() => onNavigate('/customer/pumps')}
            rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
          >
            Find Nearby Pumps
          </Button>
        </div>
      </div>

      {/* Active Upcoming Pass Quick Card (if user has an active booking) */}
      {activeBooking && (
        <div className="bg-gradient-to-r from-sky-950/70 via-slate-900 to-slate-900 border border-sky-500/40 rounded-2xl p-4 shadow-xl relative overflow-hidden">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-500/40 flex items-center justify-center text-sky-400 shrink-0">
                <Ticket className="w-5 h-5" />
              </div>
              <div>
                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 uppercase tracking-wider">
                  Upcoming Fuel Slot
                </span>
                <h4 className="text-sm font-bold text-white mt-1">{activeBooking.pumpName}</h4>
                <p className="text-xs text-slate-300 font-mono-nums flex items-center gap-2 mt-0.5">
                  <Clock className="w-3 h-3 text-sky-400" />
                  <span>{activeBooking.date} · {activeBooking.timeSlot}</span>
                </p>
              </div>
            </div>

            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigate(`/customer/bookings/${activeBooking.id}`)}
            >
              View Pass
            </Button>
          </div>
        </div>
      )}

      {/* Fuel Rate Pill Strip */}
      <div className="grid grid-cols-3 gap-2 bg-slate-900/50 p-2.5 rounded-xl border border-slate-800 text-center">
        <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
          <div className="text-[10px] uppercase font-bold text-sky-400">Petrol (MS)</div>
          <div className="text-sm font-bold text-white font-mono-nums mt-0.5">₹100.75</div>
        </div>
        <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
          <div className="text-[10px] uppercase font-bold text-emerald-400">Diesel (HSD)</div>
          <div className="text-sm font-bold text-white font-mono-nums mt-0.5">₹92.34</div>
        </div>
        <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
          <div className="text-[10px] uppercase font-bold text-amber-400">XP95 Premium</div>
          <div className="text-sm font-bold text-white font-mono-nums mt-0.5">₹108.50</div>
        </div>
      </div>

      {/* Nearby Pumps Section Header */}
      <div className="flex items-center justify-between pt-1">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight">Nearby Partner Stations</h2>
          <p className="text-xs text-slate-400">Express slots with zero forecourt waiting</p>
        </div>
        <button
          onClick={() => onNavigate('/customer/pumps')}
          className="text-xs font-semibold text-sky-400 hover:text-sky-300 flex items-center gap-1"
        >
          <span>View All</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Pump Cards List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {filteredPumps.slice(0, 4).map((pump) => (
          <div
            key={pump.id}
            onClick={() => onSelectPump(pump.id)}
            className="surface-card surface-card-hover p-4 rounded-xl cursor-pointer flex flex-col justify-between group"
          >
            <div>
              {/* Card Top */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-800 border border-slate-700 shrink-0 relative">
                    <img
                      src={pump.imageUrl}
                      alt={pump.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <span className="absolute bottom-0 inset-x-0 bg-black/70 text-[9px] text-center font-bold text-sky-300 py-0.2">
                      {pump.brand}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white group-hover:text-sky-400 transition-colors">
                      {pump.name}
                    </h3>
                    <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                      <span className="flex items-center gap-1 text-amber-400 font-semibold font-mono-nums">
                        <Star className="w-3 h-3 fill-amber-400" />
                        {pump.rating}
                      </span>
                      <span>·</span>
                      <span className="font-mono-nums">{pump.distanceKm} km away</span>
                    </div>
                  </div>
                </div>

                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                    pump.isOpen
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : 'bg-red-500/10 text-red-400 border-red-500/30'
                  }`}
                >
                  {pump.isOpen ? 'Open' : 'Closed'}
                </span>
              </div>

              {/* Slot Availability & Time */}
              <div className="mt-3 flex items-center justify-between bg-slate-950/60 px-3 py-2 rounded-lg border border-slate-800/80 text-xs">
                <div className="flex items-center gap-1.5 text-slate-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="font-bold text-white font-mono-nums">{pump.availableSlotsCount} slots</span>
                  <span className="text-slate-400">available today</span>
                </div>
                <div className="text-slate-400 flex items-center gap-1 text-[11px]">
                  <Clock className="w-3 h-3 text-slate-500" />
                  <span>~{pump.approxServiceTime}</span>
                </div>
              </div>
            </div>

            {/* Bottom Card Action */}
            <div className="mt-3 pt-2.5 border-t border-slate-800/60 flex items-center justify-between">
              <div className="flex items-center gap-1 text-[11px] text-slate-400">
                <span>Petrol:</span>
                <span className="text-slate-200 font-semibold font-mono-nums">₹{pump.prices.petrol}</span>
              </div>
              <span className="text-xs font-bold text-sky-400 group-hover:translate-x-1 transition-transform flex items-center gap-1">
                View Slots <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Core Value / Trust Section */}
      <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-800">
        <div className="p-3 rounded-xl bg-slate-900/40 border border-slate-800/80 text-center">
          <div className="w-8 h-8 rounded-lg bg-sky-500/10 text-sky-400 flex items-center justify-center mx-auto mb-1.5">
            <Zap className="w-4 h-4" />
          </div>
          <div className="text-xs font-bold text-white">Zero Queues</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Reserved express bay access</div>
        </div>

        <div className="p-3 rounded-xl bg-slate-900/40 border border-slate-800/80 text-center">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto mb-1.5">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="text-xs font-bold text-white">Auto Refund</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Instant refund on under-fill</div>
        </div>

        <div className="p-3 rounded-xl bg-slate-900/40 border border-slate-800/80 text-center">
          <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center mx-auto mb-1.5">
            <Clock className="w-4 h-4" />
          </div>
          <div className="text-xs font-bold text-white">Time Respected</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Average 6 min turnaround</div>
        </div>
      </div>
    </div>
  );
};
