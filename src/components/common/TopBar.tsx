import React from 'react';
import { Fuel, MapPin, Bell, ChevronDown, Sparkles, Globe, Check, LogOut, User as UserIcon } from 'lucide-react';
import { UserRole } from '../../types';
import { wsClient, WsConnectionState } from '../../services/websocket';
import { api } from '../../services/api';
import { useTranslation, LanguageCode } from '../../services/i18n';

interface TopBarProps {
  currentRole: UserRole;
  currentRoute?: string;
  onRoleChange: (role: UserRole) => void;
  onNavigate: (route: string) => void;
  unreadCount: number;
  currentLocation?: string;
  onChangeLocation?: () => void;
  onOpenAuth?: () => void;
  onOpenGuidedJourney?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  currentRole,
  currentRoute = '',
  onRoleChange,
  onNavigate,
  unreadCount,
  currentLocation = 'Anna Nagar, Chennai',
  onChangeLocation,
  onOpenAuth: _onOpenAuth,
  onOpenGuidedJourney,
}) => {
  const { currentLanguage, setLanguage, languages } = useTranslation();
  const [isLangOpen, setIsLangOpen] = React.useState(false);
  const [isProfileOpen, setIsProfileOpen] = React.useState(false);
  const [wsState, setWsState] = React.useState<WsConnectionState>(wsClient.getState());
  const [storedUser, setStoredUser] = React.useState<any>(() => api.getStoredUser());

  const handleLogout = async () => {
    await api.logout();
    setStoredUser(null);
    setIsProfileOpen(false);
    onNavigate(`/login/${currentRole}`);
  };

  React.useEffect(() => {
    const onSessionTerminated = () => {
      setStoredUser(null);
      setIsProfileOpen(false);
    };
    window.addEventListener('fuelslot:session_terminated', onSessionTerminated);
    return () => window.removeEventListener('fuelslot:session_terminated', onSessionTerminated);
  }, []);

  React.useEffect(() => {
    const unsub = wsClient.onStateChange(setWsState);
    const updateAuthUser = () => setStoredUser(api.getStoredUser());
    window.addEventListener('storage', updateAuthUser);
    return () => {
      unsub();
      window.removeEventListener('storage', updateAuthUser);
    };
  }, []);

  const getInitials = (name?: string) => {
    if (!name) return 'MK';
    const parts = name.trim().split(' ');
    return parts.length > 1 ? `${parts[0][0]}${parts[1][0]}`.toUpperCase() : name.slice(0, 2).toUpperCase();
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-2xs">
      <div className="flex items-center justify-between gap-4 lg:gap-8 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-3">
        {/* Left: Brand Logo & Tag */}
        <div className="flex items-center gap-6 lg:gap-10">
          <button
            onClick={() => {
              if (currentRole === 'customer') onNavigate('/customer/home');
              else if (currentRole === 'attendant') onNavigate('/attendant');
              else if (currentRole === 'owner') onNavigate('/owner');
              else onNavigate('/customer/home');
            }}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 group-hover:scale-105 flex items-center justify-center text-white shadow-sm shadow-blue-500/25 transition-all">
              <Fuel className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 leading-none">
                <span className="font-extrabold text-lg text-slate-900 tracking-tight font-heading">FuelSlot</span>
                <span className="text-[10px] font-extrabold uppercase tracking-wider bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md border border-blue-200/80">
                  Express
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium hidden sm:block mt-0.5">Petrol Pump Booking & Forecourt Queue</p>
            </div>
          </button>

          {/* Desktop Navigation Links */}
          {currentRole === 'customer' && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-semibold">
              <button
                onClick={() => onNavigate('/customer/home')}
                className={`transition-colors cursor-pointer py-1 border-b-2 ${
                  currentRoute === '/customer/home'
                    ? 'text-blue-700 border-blue-700 font-bold'
                    : 'text-slate-600 hover:text-slate-900 border-transparent'
                }`}
              >
                Find Fuel
              </button>
              <button
                onClick={() => onNavigate('/customer/map')}
                className={`transition-colors cursor-pointer py-1 border-b-2 flex items-center gap-1.5 ${
                  currentRoute.startsWith('/customer/pumps') || currentRoute === '/customer/map'
                    ? 'text-blue-700 border-blue-700 font-bold'
                    : 'text-slate-600 hover:text-slate-900 border-transparent'
                }`}
              >
                <span>Stations & Map</span>
              </button>
              <button
                onClick={() => onNavigate('/customer/bookings')}
                className={`transition-colors cursor-pointer py-1 border-b-2 ${
                  currentRoute.startsWith('/customer/bookings')
                    ? 'text-blue-700 border-blue-700 font-bold'
                    : 'text-slate-600 hover:text-slate-900 border-transparent'
                }`}
              >
                My Bookings
              </button>
            </nav>
          )}
          {currentRole === 'owner' && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-semibold">
              <button
                onClick={() => onNavigate('/owner')}
                className={`transition-colors cursor-pointer py-1 border-b-2 ${
                  currentRoute === '/owner'
                    ? 'text-blue-700 border-blue-700 font-bold'
                    : 'text-slate-600 hover:text-slate-900 border-transparent'
                }`}
              >
                Owner Console
              </button>
              <button
                onClick={() => onNavigate('/owner/discover')}
                className={`transition-colors cursor-pointer py-1 border-b-2 ${
                  currentRoute === '/owner/discover'
                    ? 'text-blue-700 border-blue-700 font-bold'
                    : 'text-slate-600 hover:text-slate-900 border-transparent'
                }`}
              >
                Discover &amp; Claim Map
              </button>
            </nav>
          )}
        </div>

        {/* Right: Realtime status, Location, Role Switcher, Notifications, Persona Profile */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          {/* Live WebSocket Sync Indicator */}
          <div
            className={`hidden lg:flex items-center gap-1.5 h-10 px-3 rounded-xl text-[11px] font-semibold border ${
              wsState === 'CONNECTED'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : wsState === 'RECONNECTING' || wsState === 'CONNECTING'
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : 'bg-slate-100 text-slate-500 border-slate-200'
            }`}
            title={`WebSocket Engine Status: ${wsState}`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                wsState === 'CONNECTED'
                  ? 'bg-emerald-500 animate-pulse'
                  : wsState === 'RECONNECTING'
                  ? 'bg-amber-500 animate-ping'
                  : 'bg-slate-400'
              }`}
            />
            <span>{wsState === 'CONNECTED' ? 'Live Forecourt Sync' : wsState === 'RECONNECTING' ? 'Reconnecting...' : 'Offline'}</span>
          </div>

          {/* Location Selector Pill */}
          {(currentRole === 'customer' || currentRole === 'owner') && (
            <button
              onClick={onChangeLocation}
              className="flex items-center gap-2 h-10 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/90 text-xs font-semibold text-slate-700 max-w-[170px] sm:max-w-xs truncate transition-all shadow-2xs cursor-pointer active:scale-95"
              title="Change your station area"
            >
              <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate">{currentLocation}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          )}

          {/* Language Selector Dropdown */}
          <div className="relative">
            <button
              onClick={() => setIsLangOpen(!isLangOpen)}
              className="flex items-center gap-1.5 h-10 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/90 text-xs font-semibold text-slate-700 transition-all shadow-2xs cursor-pointer active:scale-95"
              title="Change language / மொழியை மாற்றுக / ಭಾಷೆಯನ್ನು ಬದಲಾಯಿಸಿ / భాషను మార్చండి"
            >
              <Globe className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="font-bold text-slate-900">
                {languages.find(l => l.code === currentLanguage)?.nativeLabel || 'English'}
              </span>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {isLangOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsLangOpen(false)} />
                <div className="absolute right-0 mt-1.5 w-44 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-3 py-1 text-[10px] uppercase font-bold text-slate-400 border-b border-slate-100 mb-1">
                    Select Language / மொழி
                  </div>
                  {languages.map(lang => (
                    <button
                      key={lang.code}
                      onClick={() => {
                        setLanguage(lang.code as LanguageCode);
                        setIsLangOpen(false);
                      }}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between cursor-pointer transition-colors ${
                        currentLanguage === lang.code
                          ? 'bg-blue-50 text-blue-700 font-bold'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm">{lang.flagEmoji}</span>
                        <div>
                          <div className="font-semibold">{lang.nativeLabel}</div>
                          <div className="text-[10px] text-slate-400">{lang.label}</div>
                        </div>
                      </div>
                      {currentLanguage === lang.code && <Check className="w-3.5 h-3.5 text-blue-600" />}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Notifications Button */}
          {(currentRole === 'customer' || currentRole === 'owner') && (
            <button
              onClick={() => onNavigate(currentRole === 'owner' ? '/owner/notifications' : '/customer/notifications')}
              className="relative h-10 w-10 p-0 flex items-center justify-center rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-all cursor-pointer border border-slate-200/90 shadow-2xs active:scale-95"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white">
                  {unreadCount}
                </span>
              )}
            </button>
          )}

          {/* Auth / Identity Profile Button & Dropdown */}
          <div className="relative">
            <button
              onClick={() => setIsProfileOpen(!isProfileOpen)}
              className="flex items-center gap-2.5 h-10 px-2 sm:px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/90 transition-all cursor-pointer shadow-2xs active:scale-95 group"
              title="User Account & Workspaces"
            >
              <div className="relative shrink-0">
                <div className="w-7 h-7 sm:w-7.5 sm:h-7.5 rounded-lg bg-gradient-to-br from-blue-600 via-indigo-600 to-blue-700 text-white flex items-center justify-center text-xs font-bold shadow-xs ring-1 ring-white/60 group-hover:scale-105 transition-transform">
                  {getInitials(storedUser?.name)}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-1.5 ring-white" />
              </div>
              <div className="hidden md:flex flex-col text-left justify-center min-w-0">
                <span className="text-xs font-bold text-slate-800 group-hover:text-blue-700 transition-colors leading-tight truncate max-w-[100px]">
                  {storedUser?.name || 'Account'}
                </span>
                <span className="text-[10px] text-blue-600 font-bold uppercase tracking-wider leading-tight">
                  {currentRole}
                </span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 transition-colors shrink-0 hidden md:block" />
            </button>

            {isProfileOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsProfileOpen(false)} />
                <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-2xl p-3 z-50 animate-in fade-in zoom-in-95 duration-100 space-y-3">
                  <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
                      {getInitials(storedUser?.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900 truncate">{storedUser?.name || 'Signed-in User'}</div>
                      <div className="text-[11px] text-slate-500 font-mono-nums truncate">{storedUser?.phone || 'Phone verified'}</div>
                      <span className="inline-block mt-0.5 text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded bg-blue-100 text-blue-700 border border-blue-200">
                        {currentRole} Portal
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs">
                    {currentRole === 'customer' && (
                      <button
                        onClick={() => {
                          setIsProfileOpen(false);
                          onNavigate('/customer/profile');
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <UserIcon className="w-3.5 h-3.5 text-slate-500" />
                        <span>Driver Profile & Vehicles</span>
                      </button>
                    )}

                    <button
                      onClick={() => {
                        setIsProfileOpen(false);
                        onNavigate('/login');
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-slate-700 hover:bg-slate-100 font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      <span>Switch Portal Gateway</span>
                    </button>

                    <div className="border-t border-slate-100 pt-1">
                      <button
                        onClick={handleLogout}
                        className="w-full text-left px-3 py-2 rounded-xl text-red-600 hover:bg-red-50 font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5 text-red-500" />
                        <span>Sign Out of {currentRole}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
