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
  const [selectedFilter, setSelectedFilter] = React.useState<'all' | 'open' | 'petrol' | 'diesel' | 'premium' | 'ev'>('all');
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

  const filteredPumps = pumps.filter(p => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.area.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.brand.toLowerCase().includes(searchQuery.toLowerCase());
    
    if (!matchesSearch) return false;
    if (selectedFilter === 'open') return p.isOpen;
    if (selectedFilter === 'petrol') return p.fuels.includes('petrol');
    if (selectedFilter === 'diesel') return p.fuels.includes('diesel');
    if (selectedFilter === 'ev') return p.amenities?.some(a => a.toLowerCase().includes('ev'));
    return true;
  });

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-24 md:pb-12 space-y-8">
      {/* Top Hero / Welcome & Fuel Rates Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7/12: Greeting, Subtitle & Large Search Bar */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs flex flex-col justify-between space-y-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold mb-3">
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              <span>Forecourt Express Lane Reservation</span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-900 tracking-tight">
              {getGreeting()}, Mohan
            </h1>
            <p className="text-sm sm:text-base text-slate-600 mt-2 max-w-xl">
              Reserve your dedicated fuel dispenser bay in advance, pay online, and skip the forecourt queue entirely.
            </p>
          </div>

          {/* Search & Location Bar */}
          <div className="space-y-3 pt-2">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search petrol pump, brand (HP, IndianOil, BPCL, Shell), or area..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-12 pr-4 py-3.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition-all shadow-2xs"
              />
            </div>

            {/* Quick Action Strip below search */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <MapPin className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Selected Area:</span>
                <button
                  onClick={onChangeLocation}
                  className="text-blue-700 font-bold hover:underline cursor-pointer flex items-center gap-1"
                >
                  <span>{currentLocation}</span>
                  <span className="text-[10px] text-slate-400 font-normal">(Change)</span>
                </button>
              </div>

              <Button
                size="sm"
                onClick={() => onNavigate('/customer/pumps')}
                rightIcon={<ArrowRight className="w-4 h-4" />}
              >
                Browse All Stations
              </Button>
            </div>
          </div>
        </div>

        {/* Right 5/12: Today's Chennai Official Fuel Rates Card */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 shadow-xs flex flex-col justify-between space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Market Benchmark</span>
              <h2 className="text-base font-bold text-slate-900">Today's Official Fuel Rates</h2>
            </div>
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
              Chennai Central
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 text-center">
              <span className="text-xs font-semibold text-slate-600 block">Petrol (MS)</span>
              <span className="text-lg sm:text-xl font-extrabold text-slate-900 font-mono-nums mt-1 block">₹100.75</span>
              <span className="text-[10px] text-slate-400">per litre</span>
            </div>
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 text-center">
              <span className="text-xs font-semibold text-slate-600 block">Diesel (HSD)</span>
              <span className="text-lg sm:text-xl font-extrabold text-slate-900 font-mono-nums mt-1 block">₹92.34</span>
              <span className="text-[10px] text-slate-400">per litre</span>
            </div>
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 text-center">
              <span className="text-xs font-semibold text-slate-600 block">XP95 Speed</span>
              <span className="text-lg sm:text-xl font-extrabold text-slate-900 font-mono-nums mt-1 block">₹108.50</span>
              <span className="text-[10px] text-slate-400">per litre</span>
            </div>
          </div>

          <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-3 flex items-center gap-3 text-xs text-blue-900">
            <Zap className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Prices are synchronized in real-time with authorized OMC pricing daily at 06:00 AM.</span>
          </div>
        </div>
      </div>

      {/* Active Upcoming Pass Banner (if active reservation exists) */}
      {activeBooking && (
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Ticket className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-600 text-white px-2 py-0.5 rounded">
                  Upcoming Active Slot
                </span>
                <span className="text-xs text-slate-500 font-mono-nums font-semibold">{activeBooking.id}</span>
              </div>
              <h3 className="text-base font-bold text-slate-900 mt-1">{activeBooking.pumpName}</h3>
              <p className="text-xs text-slate-600 flex items-center gap-2 mt-0.5 font-mono-nums">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                <span>{activeBooking.date} · {activeBooking.timeSlot}</span>
                <span>·</span>
                <span className="font-semibold text-blue-700 capitalize">{activeBooking.fuelType} (₹{activeBooking.actualAmount || activeBooking.estimatedAmount})</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <Button
              size="md"
              onClick={() => onNavigate(`/customer/bookings/${activeBooking.id}`)}
              rightIcon={<ArrowRight className="w-4 h-4" />}
            >
              Open Boarding Pass
            </Button>
          </div>
        </div>
      )}

      {/* Nearby Stations Section Header */}
      <div className="space-y-4 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Nearby Partner Fuel Stations</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Reserved express dispenser bays with zero forecourt queue waiting</p>
          </div>
          <button
            onClick={() => onNavigate('/customer/pumps')}
            className="text-xs sm:text-sm font-semibold text-blue-700 hover:text-blue-900 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <span>View All Stations</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Quick Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
          {[
            { id: 'all', label: 'All Stations' },
            { id: 'open', label: '⚡ Open Now' },
            { id: 'petrol', label: 'Petrol (MS)' },
            { id: 'diesel', label: 'Diesel (HSD)' },
            { id: 'premium', label: 'XP95 / Speed' },
            { id: 'ev', label: 'EV Fast Charging' },
          ].map(filter => (
            <button
              key={filter.id}
              onClick={() => setSelectedFilter(filter.id as any)}
              className={`px-3 py-1.5 rounded-lg font-semibold border transition-all cursor-pointer whitespace-nowrap ${
                selectedFilter === filter.id
                  ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {filter.label}
            </button>
          ))}
          <span className="text-slate-400 font-mono-nums text-[11px] ml-auto shrink-0 pl-2">
            Showing {filteredPumps.length} stations
          </span>
        </div>
      </div>

      {/* Responsive Station Cards Grid (1 col mobile, 2 col tablet, 3 col desktop, 4 col wide desktop) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {filteredPumps.map((pump) => (
          <div
            key={pump.id}
            onClick={() => onSelectPump(pump.id)}
            className="surface-card surface-card-hover p-5 cursor-pointer flex flex-col justify-between group transition-all"
          >
            <div>
              {/* Card Header: Brand Monogram/Image + Station Name + Rating */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 relative flex items-center justify-center font-bold text-slate-700 text-xs shadow-2xs">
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
                        {pump.rating}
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

              {/* Station Area text */}
              <p className="text-xs text-slate-500 mt-3 flex items-center gap-1 line-clamp-1">
                <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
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

            {/* Bottom Fuel Prices and CTA */}
            <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between">
              <div className="text-xs text-slate-600 font-mono-nums">
                <span className="text-slate-400">Petrol: </span>
                <strong className="text-slate-900 font-bold">₹{pump.prices.petrol}/L</strong>
              </div>
              <span className="text-xs font-bold text-blue-700 group-hover:translate-x-1 transition-transform flex items-center gap-1">
                View Slots <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Trust & Guarantee Section (Full Width 3-column) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 border-t border-slate-200">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-start gap-4">
          <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 shrink-0">
            <Zap className="w-6 h-6" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">Zero Queue Guarantee</h4>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Dedicated express dispenser bay reserved exclusively for your scheduled 15-minute arrival window.
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-start gap-4">
          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">Automated Dispensers & Refunds</h4>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Forecourt meters are digitally reconciled. Any unpumped fuel amount is refunded to your source account automatically.
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-start gap-4">
          <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600 shrink-0">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">6-Minute Fast Turnaround</h4>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Scan your boarding pass QR code upon arrival, refuel immediately, and drive away without forecourt bottlenecks.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
