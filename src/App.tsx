import React from 'react';
import { UserRole, PumpStation, Booking, FuelType, VehicleCategory } from './types';
import { storageService } from './services/storage';
import { Coordinates, DEFAULT_COORDS, fetchLiveLocation, getSavedLocation, saveLocation, GeolocationResult } from './services/geolocation';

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
  };

  // Interactive Guided Flow Demonstration for Evaluator
  const handleRunDemoJourney = () => {
    setIsGuidedJourneyOpen(true);
  };

  // Resolve current selected pump object
  const selectedPump = selectedPumpId ? storageService.getPumpById(selectedPumpId) : undefined;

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

            {currentRoute.startsWith('/customer/pumps/') && selectedPump && (
              <PumpDetailsScreen
                pump={selectedPump}
                onBack={() => setCurrentRoute('/customer/pumps')}
                onProceedToBooking={(params) => {
                  setBookingSlotParams(params);
                  setCurrentRoute('/customer/booking');
                }}
              />
            )}

            {currentRoute === '/customer/booking' && bookingSlotParams && (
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
