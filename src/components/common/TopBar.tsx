import React from 'react';
import { Fuel, MapPin, Bell, User, ChevronDown } from 'lucide-react';
import { UserRole } from '../../types';

interface TopBarProps {
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  onNavigate: (route: string) => void;
  unreadCount: number;
  currentLocation?: string;
  onChangeLocation?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  currentRole,
  onRoleChange,
  onNavigate,
  unreadCount,
  currentLocation = 'Anna Nagar, Chennai',
  onChangeLocation,
}) => {
  return (
    <header className="sticky top-0 z-40 bg-white border-b border-slate-200 px-4 py-3 shadow-xs">
      <div className="flex items-center justify-between gap-4 max-w-6xl mx-auto">
        {/* Left: Brand Logo & Tag */}
        <div className="flex items-center gap-6">
          <button
            onClick={() => {
              if (currentRole === 'customer') onNavigate('/customer/home');
              else if (currentRole === 'attendant') onNavigate('/attendant');
              else if (currentRole === 'owner') onNavigate('/owner');
              else onNavigate('/admin');
            }}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-xs">
              <Fuel className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 leading-none">
                <span className="font-extrabold text-base text-slate-900 tracking-tight">FuelSlot</span>
                <span className="text-[10px] font-semibold uppercase tracking-wider bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-200">
                  Express
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-normal hidden sm:block mt-0.5">Petrol Pump Booking & Queues</p>
            </div>
          </button>

          {/* Desktop Navigation Links */}
          {currentRole === 'customer' && (
            <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-600">
              <button
                onClick={() => onNavigate('/customer/home')}
                className="hover:text-blue-600 transition-colors"
              >
                Find Fuel
              </button>
              <button
                onClick={() => onNavigate('/customer/pumps')}
                className="hover:text-blue-600 transition-colors"
              >
                Stations
              </button>
              <button
                onClick={() => onNavigate('/customer/bookings')}
                className="hover:text-blue-600 transition-colors"
              >
                My Bookings
              </button>
            </nav>
          )}
        </div>

        {/* Middle / Right: Location, Role Dropdown, and Actions */}
        <div className="flex items-center gap-3">
          {/* Location Pill */}
          {currentRole === 'customer' && (
            <button
              onClick={onChangeLocation}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 max-w-[170px] sm:max-w-xs truncate transition-colors cursor-pointer"
              title="Change your location"
            >
              <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate">{currentLocation}</span>
              <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
            </button>
          )}

          {/* Clean Portal / Role Selector Dropdown (desktop/tablet) */}
          <div className="hidden sm:flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200">
            <span className="text-[11px] font-medium text-slate-500 px-2 hidden lg:inline">Portal:</span>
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
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                    isActive
                      ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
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
              className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-blue-600 ring-2 ring-white" />
              )}
            </button>
          )}

          {/* Profile Quick Link */}
          {currentRole === 'customer' && (
            <button
              onClick={() => onNavigate('/customer/profile')}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-300 flex items-center justify-center text-slate-700 transition-colors cursor-pointer text-xs font-bold"
              aria-label="Profile"
            >
              MK
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
