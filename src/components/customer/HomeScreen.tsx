import React, { useState, useEffect } from 'react';
import { 
  Search, 
  MapPin, 
  Star, 
  Clock, 
  ArrowRight, 
  ShieldCheck, 
  Zap, 
  Ticket, 
  Sparkles,
  PhoneCall,
  QrCode,
  Compass,
  Fuel,
  CheckCircle2,
  X,
  Phone,
  HelpCircle,
  AlertCircle
} from 'lucide-react';
import { PumpStation, Booking, FuelPriceItem } from '../../types';
import { api } from '../../services/api';
import { useTranslation } from '../../services/i18n';
import { Button } from '../common/Button';
import { FuelPriceDisplay } from '../fuel-prices/FuelPriceDisplay';
import { calculateDistance, Coordinates } from '../../services/geolocation';

interface HomeScreenProps {
  onNavigate: (route: string) => void;
  onSelectPump: (pumpId: string) => void;
  currentLocation: string;
  userCoords?: Coordinates;
  onChangeLocation: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onNavigate,
  onSelectPump,
  currentLocation,
  userCoords,
  onChangeLocation,
}) => {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'within5km' | 'open' | 'petrol' | 'diesel' | 'premium' | 'ev'>('all');
  const [pumps, setPumps] = useState<PumpStation[]>([]);
  const [activeBooking, setActiveBooking] = useState<Booking | null>(null);
  const [storedUser, setStoredUser] = useState<{ name?: string } | null>(null);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);

  // Dynamic Fuel Price State
  const [selectedStationId, setSelectedStationId] = useState<string>('');
  const [stationPrices, setStationPrices] = useState<Record<string, FuelPriceItem[]>>({});
  const [isLoadingPrices, setIsLoadingPrices] = useState(false);
  const [stationsLoadError, setStationsLoadError] = useState<string | null>(null);

  const activeCoords = userCoords;

  useEffect(() => {
    let isMounted = true;
    const updateData = async () => {
      setStationsLoadError(null);
      // 1. Fetch approved partner stations & live surrounding discovery (no mock fallback)
      try {
        if (activeCoords) {
          const disc = await api.discoverNearbyPumps({
            lat: activeCoords.latitude,
            lng: activeCoords.longitude,
            radiusKm: 10,
          });
          const stations = Array.isArray(disc?.stations) ? disc.stations : [];
          if (isMounted) {
            setPumps(stations.filter(p => p.approvalStatus === 'APPROVED' || p.isPartner === false || p.approvalStatus === 'EXTERNAL'));
            const priceMap: Record<string, FuelPriceItem[]> = {};
            stations.forEach((p: any) => {
              if (Array.isArray(p.fuelPrices) && p.fuelPrices.length > 0) {
                priceMap[p.id] = p.fuelPrices;
              }
            });
            setStationPrices(prev => ({ ...prev, ...priceMap }));
          }
        } else {
          const fetched = await api.getPumps();
          if (isMounted && Array.isArray(fetched)) {
            setPumps(fetched.filter(p => p.approvalStatus === 'APPROVED'));
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setPumps([]);
          setStationsLoadError(err?.message || 'Unable to load nearby fuel stations right now.');
        }
      }

      // 2. Fetch real database bookings from backend API
      try {
        const realBookings = await api.getBookings();
        if (isMounted && Array.isArray(realBookings)) {
          const upcoming = realBookings.find(b => b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'ARRIVING' || b.bookingStatus === 'FUELING');
          setActiveBooking(upcoming || null);
        }
      } catch {
        if (isMounted) setActiveBooking(null);
      }

      setStoredUser(api.getStoredUser());
    };

    updateData();
    return () => {
      isMounted = false;
    };
  }, [activeCoords]);

  // Fetch prices when selectedStationId changes
  useEffect(() => {
    if (!selectedStationId) return;
    let isMounted = true;

    const fetchPrices = async () => {
      try {
        const res = await api.getPumpFuelPrices(selectedStationId);
        if (isMounted && res && Array.isArray(res.prices)) {
          setStationPrices(prev => ({ ...prev, [selectedStationId]: res.prices }));
        }
      } catch {
        // Handled as empty
      } finally {
        if (isMounted) setIsLoadingPrices(false);
      }
    };

    fetchPrices();

    return () => {
      isMounted = false;
    };
  }, [selectedStationId]);

  const selectedStation = pumps.find(p => p.id === selectedStationId) || null;
  const selectedStationPrices = selectedStationId ? (stationPrices[selectedStationId] || []) : [];

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return t('goodMorning');
    if (hour < 17) return t('goodAfternoon');
    return t('goodEvening');
  };

  const pumpsWithDistance = React.useMemo(() => {
    return pumps.map((p) => {
      if (p.latitude && p.longitude && activeCoords) {
        const dist = calculateDistance(activeCoords.latitude, activeCoords.longitude, p.latitude, p.longitude);
        return { ...p, distanceKm: dist };
      }
      return p;
    }).sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
  }, [pumps, activeCoords]);

  const stationsWithin5km = React.useMemo(() => {
    return pumpsWithDistance.filter(p => (p.distanceKm ?? 9999) <= 5.0);
  }, [pumpsWithDistance]);

  const filteredPumps = pumpsWithDistance.filter(p => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.area.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.brand.toLowerCase().includes(searchQuery.toLowerCase());
    
    if (!matchesSearch) return false;
    if (selectedFilter === 'within5km') return (p.distanceKm ?? 9999) <= 5.0;
    if (selectedFilter === 'open') return p.isOpen === true;
    if (selectedFilter === 'petrol') return (p.fuels || []).includes('petrol');
    if (selectedFilter === 'diesel') return (p.fuels || []).includes('diesel');
    if (selectedFilter === 'ev') return p.amenities?.some(a => a.toLowerCase().includes('ev'));
    return true;
  });

  const userName = storedUser?.name || 'Driver';

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-24 md:pb-12 space-y-8">
      {/* Top Hero Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7/12: Greeting, Subtitle & Large Search Bar */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs flex flex-col justify-between space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold mb-3">
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                <span>{t('expressReservation')}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-900 tracking-tight">
                {getGreeting()}, {userName}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 mt-2 max-w-xl">
                {t('dashboardSubtitle')}
              </p>
            </div>

            <button
              onClick={() => onNavigate('/customer/profile')}
              className="hidden sm:flex items-center gap-3 p-2 pr-3.5 rounded-2xl bg-slate-50 hover:bg-slate-100/90 border border-slate-200/90 transition-all cursor-pointer shadow-2xs group shrink-0 active:scale-95"
              title="View Account Profile"
            >
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 text-white flex items-center justify-center font-extrabold text-sm shadow-xs group-hover:scale-105 transition-transform ring-2 ring-white">
                {userName.slice(0, 2).toUpperCase()}
              </div>
              <div className="text-left">
                <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                  {userName}
                </div>
                <div className="text-[10px] text-emerald-600 font-bold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>VIP FastLane</span>
                </div>
              </div>
            </button>
          </div>

          {/* Search & Location Bar */}
          <div className="space-y-3 pt-2">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('searchPlaceholder')}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-12 pr-10 py-3.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition-all shadow-2xs"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 rounded-full"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Quick Action Strip below search */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <MapPin className="w-4 h-4 text-blue-600 shrink-0" />
                <span>{t('selectedArea')}:</span>
                <button
                  onClick={onChangeLocation}
                  className="text-blue-700 font-bold hover:underline cursor-pointer flex items-center gap-1"
                >
                  <span>{currentLocation}</span>
                  <span className="text-[10px] text-slate-400 font-normal">(Change)</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => onNavigate('/customer/map')}
                  className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs flex items-center gap-1.5 transition-all shadow-2xs border border-blue-200/80 cursor-pointer active:scale-95"
                >
                  <Compass className="w-3.5 h-3.5 text-blue-600" />
                  <span>Live Map</span>
                </button>

                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onNavigate('/customer/pumps')}
                  rightIcon={<ArrowRight className="w-4 h-4" />}
                >
                  {t('viewAll')}
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Right 5/12: Dynamic Station-Specific Fuel Prices */}
        <div className="lg:col-span-5 flex flex-col justify-between space-y-3">
          {/* Quick Station Switcher */}
          {pumps.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0">Station:</span>
              {pumps.slice(0, 4).map((p) => {
                const isSelected = selectedStationId === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => setSelectedStationId(p.id)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 text-white shadow-2xs'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {p.name.split('—')[1]?.trim() || p.area || p.name}
                  </button>
                );
              })}
            </div>
          )}

          <FuelPriceDisplay
            prices={selectedStationPrices}
            pumpName={selectedStation?.name}
            brand={selectedStation?.brand}
            isLoading={isLoadingPrices}
            onSelectStation={() => onNavigate('/customer/pumps')}
            variant="card"
          />
        </div>
      </div>

      {/* 4 Large 1-Tap Quick Action Cards (Easy for all users, commercial drivers, elderly) */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <Zap className="w-5 h-5 text-blue-600" />
            <span>{t('quickActions')}</span>
          </h2>
          <span className="text-xs text-slate-500 font-medium">1-Tap Direct Access</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Action 1: Book Express Slot */}
          <button
            onClick={() => onNavigate('/customer/pumps')}
            className="group text-left p-5 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-md hover:shadow-lg transition-all duration-200 transform hover:-translate-y-0.5 border border-blue-500/20 cursor-pointer flex flex-col justify-between min-h-[140px]"
          >
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center text-white">
                <Fuel className="w-6 h-6" />
              </div>
              <ArrowRight className="w-5 h-5 text-blue-200 group-hover:translate-x-1 transition-transform" />
            </div>
            <div className="mt-4">
              <h3 className="font-bold text-base text-white">{t('bookSlot')}</h3>
              <p className="text-xs text-blue-100 mt-1 leading-snug line-clamp-2">{t('bookSlotDesc')}</p>
            </div>
          </button>

          {/* Action 2: Nearby Stations Live Map */}
          <button
            onClick={() => onNavigate('/customer/map')}
            className="group text-left p-5 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-md hover:shadow-lg transition-all duration-200 transform hover:-translate-y-0.5 border border-emerald-500/20 cursor-pointer flex flex-col justify-between min-h-[140px]"
          >
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center text-white">
                <Compass className="w-6 h-6" />
              </div>
              <ArrowRight className="w-5 h-5 text-emerald-200 group-hover:translate-x-1 transition-transform" />
            </div>
            <div className="mt-4">
              <h3 className="font-bold text-base text-white">Live Forecourt Map</h3>
              <p className="text-xs text-emerald-100 mt-1 leading-snug line-clamp-2">Interactive GPS map & area pump search</p>
            </div>
          </button>

          {/* Action 3: My Digital Pass / QR */}
          <button
            onClick={() => {
              if (activeBooking) {
                onNavigate(`/customer/bookings/${activeBooking.id}`);
              } else {
                onNavigate('/customer/bookings');
              }
            }}
            className="group text-left p-5 rounded-2xl bg-gradient-to-br from-purple-600 to-violet-700 text-white shadow-md hover:shadow-lg transition-all duration-200 transform hover:-translate-y-0.5 border border-purple-500/20 cursor-pointer flex flex-col justify-between min-h-[140px] relative overflow-hidden"
          >
            {activeBooking && (
              <span className="absolute top-3 right-3 px-2 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-extrabold uppercase tracking-wider animate-pulse shadow-xs">
                Active
              </span>
            )}
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center text-white">
                <QrCode className="w-6 h-6" />
              </div>
              {!activeBooking && <ArrowRight className="w-5 h-5 text-purple-200 group-hover:translate-x-1 transition-transform" />}
            </div>
            <div className="mt-4">
              <h3 className="font-bold text-base text-white">{t('myPass')}</h3>
              <p className="text-xs text-purple-100 mt-1 leading-snug line-clamp-2">{t('myPassDesc')}</p>
            </div>
          </button>

          {/* Action 4: Forecourt Attendant Helpline */}
          <button
            onClick={() => setIsHelpModalOpen(true)}
            className="group text-left p-5 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md hover:shadow-lg transition-all duration-200 transform hover:-translate-y-0.5 border border-amber-400/20 cursor-pointer flex flex-col justify-between min-h-[140px]"
          >
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center text-white">
                <PhoneCall className="w-6 h-6" />
              </div>
              <ArrowRight className="w-5 h-5 text-amber-200 group-hover:translate-x-1 transition-transform" />
            </div>
            <div className="mt-4">
              <h3 className="font-bold text-base text-white">{t('helpline')}</h3>
              <p className="text-xs text-amber-100 mt-1 leading-snug line-clamp-2">{t('helplineDesc')}</p>
            </div>
          </button>
        </div>
      </div>

      {/* Active Upcoming Pass Banner (if active reservation exists) */}
      {activeBooking && (
        <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white rounded-2xl p-5 sm:p-6 shadow-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border border-blue-500/30">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-white text-blue-700 flex items-center justify-center shrink-0 shadow-md">
              <QrCode className="w-8 h-8" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wider bg-emerald-400 text-slate-950 px-2 py-0.5 rounded">
                  {t('activePassTitle')}
                </span>
                <span className="text-xs text-blue-200 font-mono-nums font-semibold">{activeBooking.id}</span>
              </div>
              <h3 className="text-lg font-bold text-white mt-1">{activeBooking.pumpName}</h3>
              <p className="text-xs text-blue-100 flex items-center gap-2 mt-0.5 font-mono-nums">
                <Clock className="w-3.5 h-3.5 text-blue-200" />
                <span>{activeBooking.date} · {activeBooking.timeSlot}</span>
                <span>·</span>
                <span className="font-bold text-white uppercase">{activeBooking.fuelType} (₹{activeBooking.actualAmount || activeBooking.estimatedAmount})</span>
                {activeBooking.slotBay && (
                  <>
                    <span>·</span>
                    <span className="bg-white/20 px-2 py-0.5 rounded text-[11px] font-bold">{t('bayAssigned')}: {activeBooking.slotBay}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <button
              onClick={() => onNavigate(`/customer/bookings/${activeBooking.id}`)}
              className="w-full sm:w-auto px-5 py-3 rounded-xl bg-white text-blue-700 font-bold text-sm shadow-sm hover:bg-blue-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Ticket className="w-4 h-4" />
              <span>{t('showQr')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Visual 3-Step Guide ("How it works in 3 Simple Steps") */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 shadow-xs">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-blue-600" />
              <span>{t('howItWorks')}</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Quick flow designed for smooth forecourt transit</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative">
          {/* Step 1 */}
          <div className="bg-slate-50 rounded-xl p-5 border border-slate-100 flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 font-extrabold flex items-center justify-center text-sm mb-3">
                1
              </div>
              <h3 className="text-sm font-bold text-slate-900">{t('step1Title')}</h3>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">{t('step1Desc')}</p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-200/60 flex items-center gap-2 text-blue-700 text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 text-blue-600" />
              <span>Instant Confirmation</span>
            </div>
          </div>

          {/* Step 2 */}
          <div className="bg-slate-50 rounded-xl p-5 border border-slate-100 flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 font-extrabold flex items-center justify-center text-sm mb-3">
                2
              </div>
              <h3 className="text-sm font-bold text-slate-900">{t('step2Title')}</h3>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">{t('step2Desc')}</p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-200/60 flex items-center gap-2 text-indigo-700 text-xs font-semibold">
              <Zap className="w-4 h-4 text-indigo-600" />
              <span>Dedicated Express Lane</span>
            </div>
          </div>

          {/* Step 3 */}
          <div className="bg-slate-50 rounded-xl p-5 border border-slate-100 flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 font-extrabold flex items-center justify-center text-sm mb-3">
                3
              </div>
              <h3 className="text-sm font-bold text-slate-900">{t('step3Title')}</h3>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">{t('step3Desc')}</p>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-200/60 flex items-center gap-2 text-emerald-700 text-xs font-semibold">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Automated Refund if Meter Stops</span>
            </div>
          </div>
        </div>
      </div>

      {/* Nearby Stations Section Header */}
      <div className="space-y-4 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{t('nearbyStations')}</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">Reserved express dispenser bays with zero forecourt queue waiting</p>
          </div>
          <button
            onClick={() => onNavigate('/customer/pumps')}
            className="text-xs sm:text-sm font-semibold text-blue-700 hover:text-blue-900 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <span>{t('viewAll')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Quick Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
          {[
            { id: 'all', label: 'All Forecourts' },
            { id: 'within5km', label: `📍 Near Me (≤ 5 km) · ${stationsWithin5km.length}` },
            { id: 'open', label: `⚡ ${t('open24Hours')}` },
            { id: 'petrol', label: t('petrol') },
            { id: 'diesel', label: t('diesel') },
            { id: 'premium', label: t('premium') },
            { id: 'ev', label: t('ev') },
          ].map(filter => (
            <button
              key={filter.id}
              onClick={() => setSelectedFilter(filter.id as any)}
              className={`px-3 py-1.5 rounded-lg font-semibold border transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                selectedFilter === filter.id
                  ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                  : filter.id === 'within5km'
                  ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100 font-bold'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {filter.id === 'within5km' && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              )}
              <span>{filter.label}</span>
            </button>
          ))}
          <span className="text-slate-400 font-mono-nums text-[11px] ml-auto shrink-0 pl-2">
            Showing {filteredPumps.length} stations
          </span>
        </div>

        {/* Live Error Notice if backend discovery failed */}
        {stationsLoadError && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{stationsLoadError}</span>
          </div>
        )}

        {/* 5km Radius Live Location Info Notice */}
        {selectedFilter === 'within5km' && stationsWithin5km.length === 0 && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                No partner pumps found within <strong>5 km</strong> of your current position (<em>{currentLocation}</em>). Nearest station is <strong>{pumpsWithDistance[0]?.name}</strong> ({pumpsWithDistance[0]?.distanceKm} km away).
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setSelectedFilter('all')}
                className="px-3 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold hover:bg-amber-100 cursor-pointer text-[11px]"
              >
                View All Stations
              </button>
              <button
                onClick={onChangeLocation}
                className="px-3 py-1 rounded-lg bg-amber-600 text-white font-bold hover:bg-amber-700 cursor-pointer text-[11px]"
              >
                Change Location
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Responsive Station Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {filteredPumps.map((pump) => {
          const isExternal = pump.isPartner === false || pump.bookingAvailable === false || pump.approvalStatus === 'EXTERNAL';
          return (
          <div
            key={pump.id}
            onClick={() => {
              if (!isExternal) onSelectPump(pump.id);
            }}
            className={`surface-card p-5 flex flex-col justify-between group transition-all ${
              isExternal ? 'border-slate-200 bg-slate-50/70' : 'surface-card-hover cursor-pointer'
            }`}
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
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        {pump.brand}
                      </span>
                      {isExternal ? (
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded-md bg-slate-200 text-slate-700">
                          External Station
                        </span>
                      ) : pump.distanceKm <= 5.0 ? (
                        <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Partner · ≤5km
                        </span>
                      ) : (
                        <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                          FuelSlot Partner
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                      {pump.name}
                    </h3>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 font-mono-nums">
                      {pump.rating != null && (
                        <>
                          <span className="flex items-center gap-1 text-amber-600 font-semibold">
                            <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                            {pump.rating}
                          </span>
                          <span>·</span>
                        </>
                      )}
                      <span className={pump.distanceKm <= 5.0 ? 'font-bold text-blue-700' : ''}>
                        {pump.distanceKm != null ? `${pump.distanceKm} ${t('distanceKm')}` : 'Distance unavailable'}
                      </span>
                    </div>
                  </div>
                </div>

                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                    pump.isOpen === true
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : pump.isOpen === false
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {pump.isOpen === true ? 'Open' : pump.isOpen === false ? 'Closed' : 'Hours N/A'}
                </span>
              </div>

              {/* Station Area text */}
              <p className="text-xs text-slate-500 mt-3 flex items-center gap-1 line-clamp-1">
                <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                <span>{pump.address || pump.area}</span>
              </p>

              {/* Slot Availability Row */}
              {isExternal ? (
                <div className="mt-3.5 bg-amber-50/80 px-3.5 py-2.5 rounded-xl border border-amber-200 text-[11px] text-amber-900 font-medium">
                  FuelSlot booking unavailable (External Station)
                </div>
              ) : (
                <div className="mt-3.5 flex items-center justify-between bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-100 text-xs">
                  <div className="flex items-center gap-2 text-slate-700">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="font-bold text-slate-900 font-mono-nums">{pump.availableSlotsCount} {t('slotsLeft')}</span>
                  </div>
                  <span className="text-slate-500 text-[11px]">~{pump.approxServiceTime}</span>
                </div>
              )}
            </div>

            {/* Bottom Fuel Prices and CTA */}
            <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between">
              {isExternal ? (
                <>
                  <span className="text-[11px] text-slate-500">Live prices unavailable</span>
                  <span className="text-xs font-semibold text-slate-400">Discovery Only</span>
                </>
              ) : (
                <>
                  <FuelPriceDisplay
                    prices={pump.fuelPrices || (stationPrices[pump.id] || [])}
                    variant="compact"
                  />
                  <span className="text-xs font-bold text-blue-700 group-hover:translate-x-1 transition-transform flex items-center gap-1">
                    {t('reserveNow')} <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </>
              )}
            </div>
          </div>
          );
        })}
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

      {/* Forecourt Attendant Helpline Modal */}
      {isHelpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-slate-100 space-y-6">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <PhoneCall className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">{t('helpline')}</h3>
                  <p className="text-xs text-slate-500">24/7 Forecourt Assistance</p>
                </div>
              </div>
              <button
                onClick={() => setIsHelpModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-amber-50 border border-amber-200/80 rounded-2xl p-4 text-xs text-amber-900 space-y-2">
              <div className="flex items-center gap-2 font-bold text-amber-950 text-sm">
                <AlertCircle className="w-4 h-4 text-amber-600" />
                <span>Station Support Toll-Free</span>
              </div>
              <p>
                If you encounter any bay congestion, QR scanner delays, or meter discrepancies, call our on-duty attendant directly.
              </p>
            </div>

            <div className="text-center space-y-3">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
                Toll-Free Helpline
              </span>
              <a
                href="tel:18004253835"
                className="text-2xl sm:text-3xl font-extrabold text-blue-700 font-mono tracking-tight hover:underline inline-block"
              >
                {t('helpdeskNumber')}
              </a>
              <p className="text-xs text-slate-500">Free call from any mobile or landline across India</p>
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <a
                href="tel:18004253835"
                className="w-full py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-center text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                <span>{t('callSupport')}</span>
              </a>
              <button
                type="button"
                onClick={() => setIsHelpModalOpen(false)}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-center text-sm transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
