import React from 'react';
import { UserRole, PumpStation, Booking, FuelType, VehicleCategory } from './types';
import { storageService } from './services/storage';
import { Coordinates, DEFAULT_COORDS, fetchLiveLocation, getSavedLocation, saveLocation, GeolocationResult } from './services/geolocation';
import { api } from './services/api';
import { RefreshCw, AlertCircle, Clock } from 'lucide-react';

// Common Components
import { TopBar } from './components/common/TopBar';
import { BottomNav } from './components/common/BottomNav';
import { RoleSwitcher } from './components/common/RoleSwitcher';
import { LocationModal } from './components/common/LocationModal';
import { AuthModal } from './components/common/AuthModal';
import { GuidedJourneyModal } from './components/common/GuidedJourneyModal';

// Landing Screen
import { LandingScreen } from './components/landing/LandingScreen';

// Customer Screens
import { HomeScreen } from './components/customer/HomeScreen';
import { PumpListScreen } from './components/customer/PumpListScreen';
import { PumpDetailsScreen } from './components/customer/PumpDetailsScreen';
import { BookingFlow } from './components/customer/BookingFlow';
import { BookingSuccessScreen } from './components/customer/BookingSuccessScreen';
import { BookingsListScreen } from './components/customer/BookingsListScreen';
import { BookingDetailScreen } from './components/customer/BookingDetailScreen';
import { ProfileScreen } from './components/customer/ProfileScreen';
import { NotificationsScreen } from './components/customer/NotificationsScreen';

// Attendant Screens
import { AttendantHomeScreen } from './components/attendant/AttendantHomeScreen';
import { QRScannerScreen } from './components/attendant/QRScannerScreen';
import { CompleteFuelingScreen } from './components/attendant/CompleteFuelingScreen';

// Owner & Admin Screens
import { OwnerDashboard } from './components/owner/OwnerDashboard';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { PumpRegistrationModal } from './components/owner/PumpRegistrationModal';

export const App: React.FC = () => {
  // Current active role
  const [currentRole, setCurrentRole] = React.useState<UserRole>('customer');

  // Navigation route
  const [currentRoute, setCurrentRoute] = React.useState<string>('/customer/home');

  // Location state (initialized from persistent cache, then auto-updated via GPS / IP)
  const initialCached = React.useMemo(() => getSavedLocation(), []);
  const [currentLocation, setCurrentLocation] = React.useState<string>(
    initialCached?.areaName || 'Detecting Location...'
  );
  const [userCoords, setUserCoords] = React.useState<Coordinates>(
    initialCached?.coords || DEFAULT_COORDS
  );
  const [locationSource, setLocationSource] = React.useState<string>(
    initialCached?.source || 'detecting'
  );
  const [locationAccuracy, setLocationAccuracy] = React.useState<number | undefined>(
    initialCached?.accuracyMeters
  );
  const [isLocationModalOpen, setIsLocationModalOpen] = React.useState(false);

  // Auto-detect user live location on startup (GPS with resilient IP fallback)
  React.useEffect(() => {
    fetchLiveLocation()
      .then((res) => {
        setUserCoords(res.coords);
        if (res.areaName) {
          setCurrentLocation(res.areaName);
        }
        setLocationSource(res.source);
        setLocationAccuracy(res.accuracyMeters);
      })
      .catch((err) => {
        console.warn('[Geolocation] Startup location detection note:', err?.message || err);
      });
  }, []);

  // Modals
  const [isRegisterModalOpen, setIsRegisterModalOpen] = React.useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = React.useState(false);
  const [isGuidedJourneyOpen, setIsGuidedJourneyOpen] = React.useState(false);

  // Customer booking flow temporary states
  const [selectedPumpId, setSelectedPumpId] = React.useState<string | null>('pump-hp-annanagar');
  const [bookingSlotParams, setBookingSlotParams] = React.useState<{
    pump: PumpStation;
    selectedDate: string;
    selectedSlot: string;
    selectedFuel: FuelType;
    vehicleType?: VehicleCategory;
    fuelAmount?: number;
    fuelLitres?: number;
    allocatedBay?: string;
  } | null>(null);
  const [lastCreatedBooking, setLastCreatedBooking] = React.useState<Booking | null>(null);
  const [viewBookingId, setViewBookingId] = React.useState<string>('FS-20260913-4821');

  // Attendant temporary states
  const [isScannerOpen, setIsScannerOpen] = React.useState(false);
  const [attendantActiveBooking, setAttendantActiveBooking] = React.useState<Booking | null>(null);

  // Unread notifications & active bookings
  const [unreadCount, setUnreadCount] = React.useState(1);
  const [activeBookingsCount, setActiveBookingsCount] = React.useState(1);

  React.useEffect(() => {
    const updateBadges = () => {
      const notifs = storageService.getNotifications();
      setUnreadCount(notifs.filter(n => !n.read).length);

      const bookings = storageService.getBookings();
      const active = bookings.filter(b => b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'ARRIVING' || b.bookingStatus === 'FUELING');
      setActiveBookingsCount(active.length);
    };

    updateBadges();
    return storageService.subscribe(updateBadges);
  }, []);

  const handleRoleChange = (newRole: UserRole) => {
    setCurrentRole(newRole);
    if (newRole === 'customer') {
      setCurrentRoute('/customer/home');
    } else if (newRole === 'attendant') {
      setCurrentRoute('/attendant');
    } else if (newRole === 'owner') {
      setCurrentRoute('/owner');
    } else if (newRole === 'admin') {
      setCurrentRoute('/admin');
    }
    // Synchronize JWT token in background so API requests have matching role
    api.demoLogin(newRole).catch((err) => {
      console.warn('[Auth] Role demo login notice:', err);
    });
  };

  // Interactive Guided Flow Demonstration for Evaluator
  const handleRunDemoJourney = () => {
    setIsGuidedJourneyOpen(true);
  };

  // Pump resolution state for direct URL / deep link navigation
  const [asyncPump, setAsyncPump] = React.useState<PumpStation | null>(null);
  const [isPumpLoading, setIsPumpLoading] = React.useState(false);
  const [pumpLoadError, setPumpLoadError] = React.useState<string | null>(null);

  // Extract pump ID from route if applicable
  const routePumpId = currentRoute.startsWith('/customer/pumps/')
    ? currentRoute.replace('/customer/pumps/', '').trim()
    : null;

  const targetPumpId = routePumpId || selectedPumpId;

  // Resolve current selected pump object (storageService cache first, then asyncPump)
  const selectedPump = React.useMemo(() => {
    if (!targetPumpId) return null;
    const local = storageService.getPumpById(targetPumpId);
    if (local) return local;
    if (asyncPump && asyncPump.id === targetPumpId) return asyncPump;
    return null;
  }, [targetPumpId, asyncPump]);

  // If pump is in URL route but not in local storage, fetch from backend API
  React.useEffect(() => {
    if (!routePumpId) return;
    const local = storageService.getPumpById(routePumpId);
    if (local) return; // already available in local storage

    let isMounted = true;
    setIsPumpLoading(true);
    setPumpLoadError(null);

    api.getPumpById(routePumpId)
      .then((data) => {
        if (!isMounted) return;
        setAsyncPump(data);
        try {
          const current = storageService.getPumps();
          if (!current.some(p => p.id === data.id)) {
            storageService.savePumps([...current, data]);
          }
        } catch {}
      })
      .catch((err) => {
        if (!isMounted) return;
        setPumpLoadError(err?.message || 'Forecourt station not found');
      })
      .finally(() => {
        if (isMounted) setIsPumpLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [routePumpId]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col selection:bg-blue-600 selection:text-white">
      {/* Top Bar (Hidden on landing page) */}
      {currentRoute !== '/' && (
        <TopBar
          currentRole={currentRole}
          currentRoute={currentRoute}
          onRoleChange={handleRoleChange}
          onNavigate={(route) => setCurrentRoute(route)}
          unreadCount={unreadCount}
          currentLocation={currentLocation}
          onChangeLocation={() => setIsLocationModalOpen(true)}
          onOpenAuth={() => setIsAuthModalOpen(true)}
          onOpenGuidedJourney={() => setIsGuidedJourneyOpen(true)}
        />
      )}

      {/* Floating Demo Role Switcher */}
      <RoleSwitcher
        currentRole={currentRole}
        onRoleChange={handleRoleChange}
        onRunDemoFlow={handleRunDemoJourney}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        onOpenGuidedJourney={() => setIsGuidedJourneyOpen(true)}
      />

      {/* Main Content View Switcher */}
      <div className="flex-1">
        {/* LANDING PAGE ROUTE */}
        {currentRoute === '/' && (
          <LandingScreen
            onEnterCustomer={() => {
              setCurrentRole('customer');
              setCurrentRoute('/customer/home');
            }}
            onEnterAttendant={() => {
              setCurrentRole('attendant');
              setCurrentRoute('/attendant');
            }}
            onEnterOwner={() => {
              setCurrentRole('owner');
              setCurrentRoute('/owner');
            }}
            onEnterAdmin={() => {
              setCurrentRole('admin');
              setCurrentRoute('/admin');
            }}
            onRegisterPump={() => setIsRegisterModalOpen(true)}
          />
        )}

        {/* CUSTOMER ROUTES */}
        {currentRole === 'customer' && currentRoute !== '/' && (
          <div className="animate-in fade-in duration-200">
            {currentRoute === '/customer/home' && (
              <HomeScreen
                onNavigate={(route) => setCurrentRoute(route)}
                onSelectPump={(id) => {
                  setSelectedPumpId(id);
                  setCurrentRoute(`/customer/pumps/${id}`);
                }}
                currentLocation={currentLocation}
                userCoords={userCoords}
                onChangeLocation={() => setIsLocationModalOpen(true)}
              />
            )}

            {(currentRoute === '/customer/pumps' || currentRoute === '/customer/map') && (
              <PumpListScreen
                key={currentRoute}
                onBack={() => setCurrentRoute('/customer/home')}
                initialViewMode={currentRoute === '/customer/map' ? 'radar' : 'list'}
                currentLocation={currentLocation}
                userCoords={userCoords}
                onLocationChange={(loc, coords) => {
                  setCurrentLocation(loc);
                  if (coords) setUserCoords(coords);
                }}
                onSelectPump={(id) => {
                  setSelectedPumpId(id);
                  setCurrentRoute(`/customer/pumps/${id}`);
                }}
              />
            )}

            {currentRoute.startsWith('/customer/pumps/') && (
              isPumpLoading ? (
                <div className="max-w-4xl mx-auto p-16 text-center space-y-3">
                  <RefreshCw className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">Connecting to live database & loading station details...</p>
                </div>
              ) : selectedPump ? (
                <PumpDetailsScreen
                  pump={selectedPump}
                  onBack={() => setCurrentRoute('/customer/pumps')}
                  onProceedToBooking={(params) => {
                    setBookingSlotParams(params);
                    setCurrentRoute('/customer/booking');
                  }}
                />
              ) : (
                <div className="max-w-md mx-auto my-12 p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-4 shadow-xs">
                  <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-800">Station Not Found</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {pumpLoadError || `The requested forecourt station "${routePumpId}" could not be retrieved from the database.`}
                    </p>
                  </div>
                  <button
                    onClick={() => setCurrentRoute('/customer/pumps')}
                    className="px-4 py-2 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 text-xs shadow-xs cursor-pointer"
                  >
                    Back to Forecourts
                  </button>
                </div>
              )
            )}

            {currentRoute === '/customer/booking' && (
              bookingSlotParams ? (
                <BookingFlow
                  pump={bookingSlotParams.pump}
                  initialDate={bookingSlotParams.selectedDate}
                  initialSlot={bookingSlotParams.selectedSlot}
                  initialFuel={bookingSlotParams.selectedFuel}
                  initialVehicleType={bookingSlotParams.vehicleType}
                  initialAmount={bookingSlotParams.fuelAmount}
                  initialLitres={bookingSlotParams.fuelLitres}
                  initialBay={bookingSlotParams.allocatedBay}
                  onBack={() => setCurrentRoute(`/customer/pumps/${bookingSlotParams.pump.id}`)}
                  onBookingSuccess={(booking) => {
                    setLastCreatedBooking(booking);
                    setViewBookingId(booking.id);
                    setCurrentRoute('/customer/booking/success');
                  }}
                />
              ) : (
                <div className="max-w-md mx-auto my-12 p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-4 shadow-xs">
                  <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                    <Clock className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-800">No Active Booking Session</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Please select an authorized petrol station and reserve an express fuel bay first.
                    </p>
                  </div>
                  <button
                    onClick={() => setCurrentRoute('/customer/pumps')}
                    className="px-5 py-2.5 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 text-xs shadow-xs cursor-pointer"
                  >
                    Browse Forecourt Stations
                  </button>
                </div>
              )
            )}

            {currentRoute === '/customer/booking/success' && lastCreatedBooking && (
              <BookingSuccessScreen
                booking={lastCreatedBooking}
                onViewBookingDetails={(id) => {
                  setViewBookingId(id);
                  setCurrentRoute(`/customer/bookings/${id}`);
                }}
                onGoHome={() => setCurrentRoute('/customer/home')}
                onSwitchToAttendant={() => {
                  setCurrentRole('attendant');
                  setAttendantActiveBooking(lastCreatedBooking);
                  setCurrentRoute('/attendant');
                }}
              />
            )}

            {currentRoute === '/customer/bookings' && (
              <BookingsListScreen
                onSelectBooking={(id) => {
                  setViewBookingId(id);
                  setCurrentRoute(`/customer/bookings/${id}`);
                }}
                onNavigateHome={() => setCurrentRoute('/customer/pumps')}
              />
            )}

            {currentRoute.startsWith('/customer/bookings/') && (
              <BookingDetailScreen
                bookingId={viewBookingId}
                onBack={() => setCurrentRoute('/customer/bookings')}
                onSwitchToAttendant={() => {
                  const b = storageService.getBookingById(viewBookingId);
                  if (b) setAttendantActiveBooking(b);
                  setCurrentRole('attendant');
                  setCurrentRoute('/attendant');
                }}
              />
            )}

            {currentRoute === '/customer/profile' && (
              <ProfileScreen
                onNavigateHome={() => setCurrentRoute('/customer/home')}
                onViewBookings={() => setCurrentRoute('/customer/bookings')}
              />
            )}

            {currentRoute === '/customer/notifications' && (
              <NotificationsScreen
                onNavigateBooking={(bookingId) => {
                  setViewBookingId(bookingId);
                  setCurrentRoute(`/customer/bookings/${bookingId}`);
                }}
              />
            )}

            {/* Customer Mobile Bottom Navigation */}
            <BottomNav
              currentRoute={currentRoute}
              onNavigate={(route) => setCurrentRoute(route)}
              activeBookingsCount={activeBookingsCount}
              unreadNotificationsCount={unreadCount}
            />
          </div>
        )}

        {/* ATTENDANT FORECOURT VIEW */}
        {currentRole === 'attendant' && (
          <div className="animate-in fade-in duration-200">
            {isScannerOpen ? (
              <QRScannerScreen
                onBack={() => setIsScannerOpen(false)}
                onBookingVerified={(booking) => {
                  setIsScannerOpen(false);
                  setAttendantActiveBooking(booking);
                }}
                currentStationId={selectedPump?.id || 'pump-hp-annanagar'}
                currentStationName={selectedPump?.name || 'HP Fuel Station — Anna Nagar'}
              />
            ) : attendantActiveBooking ? (
              <CompleteFuelingScreen
                booking={attendantActiveBooking}
                onBack={() => setAttendantActiveBooking(null)}
                onDone={() => setAttendantActiveBooking(null)}
              />
            ) : (
              <AttendantHomeScreen
                onOpenScanner={() => setIsScannerOpen(true)}
                onOpenFueling={(booking) => setAttendantActiveBooking(booking)}
              />
            )}
          </div>
        )}

        {/* PUMP OWNER PORTAL */}
        {currentRole === 'owner' && (
          <div className="animate-in fade-in duration-200">
            <OwnerDashboard />
          </div>
        )}

        {/* PLATFORM ADMIN PORTAL */}
        {currentRole === 'admin' && (
          <div className="animate-in fade-in duration-200">
            <AdminDashboard />
          </div>
        )}
      </div>

      {/* Global Modals */}
      <LocationModal
        isOpen={isLocationModalOpen}
        onClose={() => setIsLocationModalOpen(false)}
        currentLocation={currentLocation}
        currentCoords={userCoords}
        onSelectLocation={(loc, coords, source) => {
          setCurrentLocation(loc);
          if (coords) setUserCoords(coords);
          if (source) setLocationSource(source);
        }}
      />

      <PumpRegistrationModal
        isOpen={isRegisterModalOpen}
        onClose={() => setIsRegisterModalOpen(false)}
        onSuccess={() => {
          handleRoleChange('admin');
        }}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentRole={currentRole}
        onRoleSelect={(role) => handleRoleChange(role)}
      />

      <GuidedJourneyModal
        isOpen={isGuidedJourneyOpen}
        onClose={() => setIsGuidedJourneyOpen(false)}
        onNavigateToBooking={(bookingId) => {
          setViewBookingId(bookingId);
          setCurrentRole('customer');
          setCurrentRoute(`/customer/bookings/${bookingId}`);
        }}
        onNavigateToAttendant={(booking) => {
          setAttendantActiveBooking(booking);
          setCurrentRole('attendant');
          setCurrentRoute('/attendant');
        }}
      />
    </div>
  );
};

export default App;
