import React from 'react';
import { Fuel, MapPin, Bell, User, ChevronDown } from 'lucide-react';
import { UserRole } from '../../types';

interface TopBarProps {
  currentRole: UserRole;
  currentRoute?: string;
  onRoleChange: (role: UserRole) => void;
  onNavigate: (route: string) => void;
  unreadCount: number;
  currentLocation?: string;
  onChangeLocation?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  currentRole,
  currentRoute = '',
  onRoleChange,
  onNavigate,
  unreadCount,
  currentLocation = 'Anna Nagar, Chennai',
  onChangeLocation,
}) => {
  return (
    <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-xs">
      <div className="flex items-center justify-between gap-6 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-3.5">
        {/* Left: Brand Logo & Tag */}
        <div className="flex items-center gap-8 lg:gap-12">
          <button
            onClick={() => {
              if (currentRole === 'customer') onNavigate('/customer/home');
              else if (currentRole === 'attendant') onNavigate('/attendant');
              else if (currentRole === 'owner') onNavigate('/owner');
              else onNavigate('/admin');
            }}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-lg bg-blue-600 group-hover:bg-blue-700 flex items-center justify-center text-white shadow-xs transition-colors">
              <Fuel className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 leading-none">
                <span className="font-extrabold text-lg text-slate-900 tracking-tight">FuelSlot</span>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 px-2 py-0.5 rounded border border-blue-200">
                  Express
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-normal hidden sm:block mt-0.5">Petrol Pump Booking & Queue Management</p>
            </div>
          </button>

          {/* Desktop Navigation Links (Spacious, prominent) */}
          {currentRole === 'customer' && (
            <nav className="hidden md:flex items-center gap-8 text-sm font-semibold">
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
                onClick={() => onNavigate('/customer/pumps')}
                className={`transition-colors cursor-pointer py-1 border-b-2 ${
                  currentRoute.startsWith('/customer/pumps')
                    ? 'text-blue-700 border-blue-700 font-bold'
                    : 'text-slate-600 hover:text-slate-900 border-transparent'
                }`}
              >
                Stations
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
        </div>

        {/* Right: Location, Role Selector, Notifications, Profile */}
        <div className="flex items-center gap-3 sm:gap-4">
          {/* Location Selector Pill */}
          {currentRole === 'customer' && (
            <button
              onClick={onChangeLocation}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700 max-w-[200px] sm:max-w-xs truncate transition-colors cursor-pointer"
              title="Change your station area"
            >
              <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate">{currentLocation}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          )}

          {/* Portal Switcher Segmented Control */}
          <div className="hidden sm:flex items-center gap-1 bg-slate-100 rounded-lg p-1 border border-slate-200">
            <span className="text-[11px] font-medium text-slate-500 px-2 hidden xl:inline">Portal:</span>
            {(['customer', 'attendant', 'owner', 'admin'] as UserRole[]).map((r) => {
              const isActive = currentRole === r;
              const labels: Record<UserRole, string> = {
                customer: 'Customer',
                attendant: 'Attendant',
                owner: 'Pump Owner',
                admin: 'Admin',
              };
              return (
                <button
                  key={r}
                  onClick={() => onRoleChange(r)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                    isActive
                      ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                  }`}
                >
                  {labels[r]}
                </button>
              );
            })}
          </div>

          {/* Notifications Button */}
          {currentRole === 'customer' && (
            <button
              onClick={() => onNavigate('/customer/notifications')}
              className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer border border-slate-200"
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

          {/* Profile Quick Link with name on desktop */}
          {currentRole === 'customer' && (
            <button
              onClick={() => onNavigate('/customer/profile')}
              className="flex items-center gap-2 p-1 sm:px-2.5 sm:py-1 rounded-lg hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
              aria-label="Profile"
            >
              <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center text-xs font-bold shrink-0">
                MK
              </div>
              <span className="text-xs font-semibold text-slate-700 hidden md:inline">Mohan</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
