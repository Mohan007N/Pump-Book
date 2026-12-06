import React from 'react';
import { UserRole, PumpStation, Booking, FuelType, VehicleCategory } from './types';
import { storageService } from './services/storage';
import { Coordinates, fetchLiveLocation, getSavedLocation } from './services/geolocation';
import { api } from './services/api';
import { RefreshCw, AlertCircle, Clock } from 'lucide-react';

// Common Components
import { TopBar } from './components/common/TopBar';
import { BottomNav } from './components/common/BottomNav';
import { LocationModal } from './components/common/LocationModal';

// Dedicated Auth Pages
import { CustomerLoginPage } from './components/auth/CustomerLoginPage';
import { AttendantLoginPage } from './components/auth/AttendantLoginPage';
import { OwnerLoginPage } from './components/auth/OwnerLoginPage';
import { PortalSelectPage } from './components/auth/PortalSelectPage';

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

// Owner Screens
import { OwnerDashboard } from './components/owner/OwnerDashboard';
import { PumpRegistrationModal } from './components/owner/PumpRegistrationModal';

// Internal Super Admin Screens (no public navigation link)
import { SuperAdminLoginPage } from './components/admin/SuperAdminLoginPage';
import { StationVerificationDashboard } from './components/admin/StationVerificationDashboard';

// Helper to determine initial path from browser URL
const getInitialRoute = (): string => {
  if (typeof window !== 'undefined' && window.location.pathname) {
    const path = window.location.pathname;
    if (path.length > 0) return path;
  }
  return '/';
};

// Helper to deduce role from URL or stored auth session
const getInitialRole = (route: string): UserRole => {
  const user = api.getStoredUser();
  if (user?.role === 'attendant' || user?.role === 'owner' || user?.role === 'customer') {
    return user.role;
  }
  if (route.startsWith('/attendant') || route.includes('attendant')) return 'attendant';
  if (route.startsWith('/owner') || route.includes('owner')) return 'owner';
  return 'customer';
};

export const App: React.FC = () => {
  // Navigation route & active role
  const [currentRoute, setCurrentRouteState] = React.useState<string>(getInitialRoute);
  const [currentRole, setCurrentRole] = React.useState<UserRole>(() => getInitialRole(currentRoute));
  const [_currentUser, setCurrentUser] = React.useState<any>(() => api.getStoredUser());

  // URL pushState helper for real browser address bar navigation
  const navigate = React.useCallback((route: string, replace = false) => {
    if (typeof window !== 'undefined') {
      if (replace) {
        window.history.replaceState({}, '', route);
      } else {
        window.history.pushState({}, '', route);
      }
    }
    setCurrentRouteState(route);
  }, []);

  // Listen for browser Back / Forward buttons (popstate)
  React.useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname || '/';
      setCurrentRouteState(path);
      if (path.startsWith('/attendant') || path.includes('/attendant')) {
        setCurrentRole('attendant');
      } else if (path.startsWith('/owner') || path.includes('/owner')) {
        setCurrentRole('owner');
      } else if (path.startsWith('/customer') || path.includes('/customer')) {
        setCurrentRole('customer');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Synchronize stored user state on storage / session termination events
  React.useEffect(() => {
    const handleStorage = () => {
      setCurrentUser(api.getStoredUser());
    };
    const handleSessionTerminated = () => {
      setCurrentUser(null);
      navigate('/login', true);
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('fuelslot:session_terminated', handleSessionTerminated);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('fuelslot:session_terminated', handleSessionTerminated);
    };
  }, [navigate]);

  // Real-time Route Guards for Customer, Attendant and Owner Portals
  React.useEffect(() => {
    const isCustomerRoute = currentRoute === '/customer' || currentRoute.startsWith('/customer/');
    const isAttendantRoute = currentRoute === '/attendant' || currentRoute.startsWith('/attendant/');
    const isOwnerRoute = currentRoute === '/owner' || currentRoute.startsWith('/owner/');

    if (isCustomerRoute) {
      const stored = api.getStoredUser();
      const isAuth = api.isAuthenticated();
      if (!isAuth || !stored || stored.role !== 'customer') {
        navigate('/login/customer', true);
      }
    } else if (isAttendantRoute) {
      const stored = api.getStoredUser();
      const isAuth = api.isAuthenticated();
      if (!isAuth || !stored || stored.role !== 'attendant') {
        navigate('/login/attendant', true);
      }
    } else if (
      currentRoute === '/internal/station-verification' ||
      currentRoute === '/internal/super-admin' ||
      currentRoute === '/super-admin'
    ) {
      const stored = api.getStoredUser();
      const isAuth = api.isAuthenticated();
      const isAdminRole = !!stored && ['super_admin', 'platform_operator', 'admin'].includes(stored.role);
      if (!isAuth || !isAdminRole) {
        navigate('/internal/super-admin/login', true);
      }
    } else if (isOwnerRoute) {
      const stored = api.getStoredUser();
      const isAuth = api.isAuthenticated();
      if (!isAuth || !stored || stored.role !== 'owner') {
        navigate('/login/owner', true);
      }
    }
  }, [currentRoute, navigate]);

  // Location state (initialized from persistent cache; never silently defaults to Chennai)
  const initialCached = React.useMemo(() => getSavedLocation(), []);
  const [currentLocation, setCurrentLocation] = React.useState<string>(
    initialCached?.areaName || 'Set Location'
  );
  const [userCoords, setUserCoords] = React.useState<Coordinates | undefined>(
    initialCached?.coords
  );
  const [_locationSource, setLocationSource] = React.useState<string>(
    initialCached?.source || 'unset'
  );
  const [_locationAccuracy, setLocationAccuracy] = React.useState<number | undefined>(
    initialCached?.accuracyMeters
  );
  const [isLocationModalOpen, setIsLocationModalOpen] = React.useState(false);

  // Auto-detect user live location on startup (browser GPS first)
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
        console.warn('[Geolocation] Startup location unavailable:', err?.message || err);
        setCurrentLocation((prev) => (prev === 'Set Location' ? 'Select Location Manually' : prev));
      });
  }, []);

  // Modals
  const [isRegisterModalOpen, setIsRegisterModalOpen] = React.useState(false);

  // Customer booking flow temporary states
  const [selectedPumpId, setSelectedPumpId] = React.useState<string | null>(null);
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
  const [viewBookingId, setViewBookingId] = React.useState<string>('');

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

    const syncRemoteNotifications = async () => {
      if (!api.isAuthenticated()) return;
      try {
        const list = await api.getNotifications();
        if (Array.isArray(list)) {
          setUnreadCount(list.filter(n => !n.read).length);
        }
      } catch {
        // Keep local badge count on transient failures
      }
    };

    updateBadges();
    void syncRemoteNotifications();
    const timer = window.setInterval(() => {
      void syncRemoteNotifications();
    }, 30000);
    const unsub = storageService.subscribe(updateBadges);
    return () => {
      window.clearInterval(timer);
      unsub();
    };
  }, [currentRoute]);

  const handleRoleChange = (newRole: UserRole) => {
    setCurrentRole(newRole);
    if (newRole === 'customer') {
      navigate('/customer/home');
    } else if (newRole === 'attendant') {
      const stored = api.getStoredUser();
      if (!api.isAuthenticated() || stored?.role !== 'attendant') {
        navigate('/login/attendant');
      } else {
        navigate('/attendant');
      }
    } else if (newRole === 'owner') {
      const stored = api.getStoredUser();
      if (!api.isAuthenticated() || stored?.role !== 'owner') {
        navigate('/login/owner');
      } else {
        navigate('/owner');
      }
    } else {
      navigate('/customer/home');
    }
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

  // Check if current view is an auth page or landing page (where TopBar/BottomNav/RoleSwitcher are hidden)
  const isAuthRoute =
    currentRoute === '/login' ||
    currentRoute === '/login/customer' ||
    currentRoute === '/customer/login' ||
    currentRoute === '/login/attendant' ||
    currentRoute === '/attendant/login' ||
    currentRoute === '/login/owner' ||
    currentRoute === '/owner/login';

  const isSuperAdminLoginRoute =
    currentRoute === '/internal/super-admin/login' ||
    currentRoute === '/super-admin/login';

  const isSuperAdminConsoleRoute =
    currentRoute === '/internal/station-verification' ||
    currentRoute === '/internal/super-admin' ||
    currentRoute === '/super-admin';

  const isLandingRoute = currentRoute === '/';
  const hideChrome = isLandingRoute || isAuthRoute || isSuperAdminLoginRoute || isSuperAdminConsoleRoute;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col selection:bg-blue-600 selection:text-white">
      {/* Top Bar (Visible only inside authenticated portal pages) */}
      {!hideChrome && (
        <TopBar
          currentRole={currentRole}
          currentRoute={currentRoute}
          onRoleChange={handleRoleChange}
          onNavigate={(route) => navigate(route)}
          unreadCount={unreadCount}
          currentLocation={currentLocation}
          onChangeLocation={() => setIsLocationModalOpen(true)}
          onOpenAuth={() => navigate('/login')}
        />
      )}

      {/* Main Content View Switcher */}
      <div className="flex-1">
        {/* 1. PUBLIC LANDING PAGE */}
        {currentRoute === '/' && (
          <LandingScreen
            onEnterCustomer={() => {
              const stored = api.getStoredUser();
              if (api.isAuthenticated() && stored?.role === 'customer') {
                setCurrentRole('customer');
                navigate('/customer/home');
              } else {
                navigate('/login/customer');
              }
            }}
            onEnterAttendant={() => {
              const stored = api.getStoredUser();
              if (api.isAuthenticated() && stored?.role === 'attendant') {
                setCurrentRole('attendant');
                navigate('/attendant');
              } else {
                navigate('/login/attendant');
              }
            }}
            onEnterOwner={() => {
              const stored = api.getStoredUser();
              if (api.isAuthenticated() && stored?.role === 'owner') {
                setCurrentRole('owner');
                navigate('/owner');
              } else {
                navigate('/login/owner');
              }
            }}
            onOpenLogin={() => navigate('/login')}
            onRegisterPump={() => setIsRegisterModalOpen(true)}
          />
        )}

        {/* 2. PORTAL SELECTION GATEWAY (/login) */}
        {currentRoute === '/login' && (
          <PortalSelectPage onNavigate={navigate} />
        )}

        {/* 3. DEDICATED CUSTOMER LOGIN (/login/customer, /customer/login) */}
        {(currentRoute === '/login/customer' || currentRoute === '/customer/login') && (
          <CustomerLoginPage
            onNavigate={navigate}
            onLoginSuccess={(user) => {
              setCurrentUser(user);
              setCurrentRole('customer');
              navigate('/customer/home');
            }}
          />
        )}

        {/* 4. DEDICATED FORECOURT ATTENDANT LOGIN (/login/attendant, /attendant/login) */}
        {(currentRoute === '/login/attendant' || currentRoute === '/attendant/login') && (
          <AttendantLoginPage
            onNavigate={navigate}
            onLoginSuccess={(user) => {
              setCurrentUser(user);
              setCurrentRole('attendant');
              navigate('/attendant');
            }}
          />
        )}

        {/* 5. DEDICATED STATION OWNER LOGIN (/login/owner, /owner/login) */}
        {(currentRoute === '/login/owner' || currentRoute === '/owner/login') && (
          <OwnerLoginPage
            onNavigate={navigate}
            onLoginSuccess={(user) => {
              setCurrentUser(user);
              setCurrentRole('owner');
              navigate('/owner');
            }}
            onRegisterPump={() => setIsRegisterModalOpen(true)}
          />
        )}

        {/* 6. AUTHENTICATED CUSTOMER WORKSPACE */}
        {currentRole === 'customer' && !hideChrome && (
          <div className="animate-in fade-in duration-200">
            {currentRoute === '/customer/home' && (
              <HomeScreen
                onNavigate={(route) => navigate(route)}
                onSelectPump={(id) => {
                  setSelectedPumpId(id);
                  navigate(`/customer/pumps/${id}`);
                }}
                currentLocation={currentLocation}
                userCoords={userCoords}
                onChangeLocation={() => setIsLocationModalOpen(true)}
              />
            )}

            {(currentRoute === '/customer/pumps' || currentRoute === '/customer/map') && (
              <PumpListScreen
                key={currentRoute}
                onBack={() => navigate('/customer/home')}
                initialViewMode={currentRoute === '/customer/map' ? 'radar' : 'list'}
                currentLocation={currentLocation}
                userCoords={userCoords}
                onLocationChange={(loc, coords) => {
                  setCurrentLocation(loc);
                  if (coords) setUserCoords(coords);
                }}
                onSelectPump={(id) => {
                  setSelectedPumpId(id);
                  navigate(`/customer/pumps/${id}`);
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
                  onBack={() => navigate('/customer/pumps')}
                  onProceedToBooking={(params) => {
                    setBookingSlotParams(params);
                    navigate('/customer/booking');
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
                    onClick={() => navigate('/customer/pumps')}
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
                  onBack={() => navigate(`/customer/pumps/${bookingSlotParams.pump.id}`)}
                  onBookingSuccess={(booking) => {
                    setLastCreatedBooking(booking);
                    setViewBookingId(booking.id);
                    navigate('/customer/booking/success');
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
                    onClick={() => navigate('/customer/pumps')}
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
                  navigate(`/customer/bookings/${id}`);
                }}
                onGoHome={() => navigate('/customer/home')}
                onSwitchToAttendant={() => {
                  setCurrentRole('attendant');
                  setAttendantActiveBooking(lastCreatedBooking);
                  navigate('/attendant');
                }}
              />
            )}

            {currentRoute === '/customer/bookings' && (
              <BookingsListScreen
                onSelectBooking={(id) => {
                  setViewBookingId(id);
                  navigate(`/customer/bookings/${id}`);
                }}
                onNavigateHome={() => navigate('/customer/pumps')}
              />
            )}

            {currentRoute.startsWith('/customer/bookings/') && (
              <BookingDetailScreen
                bookingId={viewBookingId}
                onBack={() => navigate('/customer/bookings')}
              />
            )}

            {currentRoute === '/customer/profile' && (
              <ProfileScreen
                onNavigateHome={() => navigate('/customer/home')}
                onViewBookings={() => navigate('/customer/bookings')}
              />
            )}

            {currentRoute === '/customer/notifications' && (
              <NotificationsScreen
                onNavigateBooking={(bookingId) => {
                  setViewBookingId(bookingId);
                  navigate(`/customer/bookings/${bookingId}`);
                }}
              />
            )}

            {/* Customer Mobile Bottom Navigation */}
            <BottomNav
              currentRoute={currentRoute}
              onNavigate={(route) => navigate(route)}
              activeBookingsCount={activeBookingsCount}
              unreadNotificationsCount={unreadCount}
            />
          </div>
        )}

        {/* 7. AUTHENTICATED ATTENDANT FORECOURT TERMINAL */}
        {currentRole === 'attendant' && !hideChrome && (
          <div className="animate-in fade-in duration-200">
            {isScannerOpen ? (
              <QRScannerScreen
                onBack={() => setIsScannerOpen(false)}
                onBookingVerified={(booking) => {
                  setIsScannerOpen(false);
                  setAttendantActiveBooking(booking);
                }}
                currentStationId={_currentUser?.pumpId || ''}
                currentStationName={selectedPump?.name || 'Assigned Station'}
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

        {/* 8. AUTHENTICATED PUMP OWNER CONSOLE */}
        {currentRole === 'owner' && !hideChrome && (
          <div className="animate-in fade-in duration-200">
            {currentRoute === '/owner/discover' ? (
              <PumpListScreen
                onBack={() => navigate('/owner')}
                initialViewMode="radar"
                currentLocation={currentLocation}
                userCoords={userCoords}
                onLocationChange={(loc, coords) => {
                  setCurrentLocation(loc);
                  if (coords) setUserCoords(coords);
                }}
                onSelectPump={() => navigate('/owner')}
              />
            ) : currentRoute === '/owner/notifications' ? (
              <NotificationsScreen />
            ) : (
              <OwnerDashboard />
            )}
          </div>
        )}

        {/* 9. INTERNAL SUPER ADMIN VERIFICATION PORTAL (NOT PUBLICLY LINKED) */}
        {isSuperAdminLoginRoute && (
          <SuperAdminLoginPage
            onSuccess={() => {
              const stored = api.getStoredUser();
              setCurrentUser(stored);
              if (stored) setCurrentRole(stored.role);
              navigate('/internal/station-verification');
            }}
            onBackPublic={() => navigate('/')}
          />
        )}

        {isSuperAdminConsoleRoute && (
          <StationVerificationDashboard
            onLogout={() => {
              setCurrentUser(null);
              navigate('/internal/super-admin/login', true);
            }}
          />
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
          handleRoleChange('owner');
        }}
      />
    </div>
  );
};

export default App;
