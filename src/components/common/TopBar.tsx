import React from 'react';
import { Fuel, MapPin, Bell, User, ChevronDown, Sparkles } from 'lucide-react';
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
    <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80 px-4 py-2.5 transition-all">
      <div className="flex items-center justify-between gap-2 max-w-7xl mx-auto">
        {/* Brand Logo */}
        <button
          onClick={() => {
            if (currentRole === 'customer') onNavigate('/customer/home');
            else if (currentRole === 'attendant') onNavigate('/attendant');
            else if (currentRole === 'owner') onNavigate('/owner');
            else onNavigate('/admin');
          }}
          className="flex items-center gap-2 group text-left"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-sky-700 flex items-center justify-center text-white shadow-md shadow-sky-500/20 group-hover:scale-105 transition-transform">
            <Fuel className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1">
              <span className="font-extrabold text-base tracking-tight text-white font-mono-nums">Fuel</span>
              <span className="font-extrabold text-base tracking-tight text-sky-400 font-mono-nums">Slot</span>
              <span className="text-[9px] font-bold uppercase tracking-wider bg-sky-950 text-sky-400 border border-sky-800/60 px-1.5 py-0.2 rounded ml-1">
                Express
              </span>
            </div>
            <p className="text-[10px] text-slate-400 -mt-0.5 hidden sm:block">Book Fuel · Skip Queue</p>
          </div>
        </button>

        {/* Middle: Location Pill (Customer view) */}
        {currentRole === 'customer' && (
          <button
            onClick={onChangeLocation}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 hover:border-slate-700 text-xs text-slate-300 max-w-[180px] sm:max-w-xs truncate transition-colors touch-target"
            title="Click to change location"
          >
            <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate font-medium">{currentLocation}</span>
            <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />
          </button>
        )}

        {/* Right Section: Role Quick Selector & Notification Bell */}
        <div className="flex items-center gap-2">
          {/* Role Pill Selector (Visible on tablet/desktop, mobile uses floating switcher) */}
          <div className="relative hidden md:flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5">
            {(['customer', 'attendant', 'owner', 'admin'] as UserRole[]).map((r) => {
              const isActive = currentRole === r;
              return (
                <button
                  key={r}
                  onClick={() => onRoleChange(r)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-all capitalize ${
                    isActive
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
                  title={`Switch to ${r} mode`}
                >
                  {r === 'owner' ? 'Pump Owner' : r}
                </button>
              );
            })}
          </div>

          {/* Notifications Button */}
          {currentRole === 'customer' && (
            <button
              onClick={() => onNavigate('/customer/notifications')}
              className="relative p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition-colors touch-target"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-sky-400 ring-2 ring-slate-950 animate-pulse" />
              )}
            </button>
          )}

          {/* Profile Quick link */}
          {currentRole === 'customer' && (
            <button
              onClick={() => onNavigate('/customer/profile')}
              className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 hover:text-white hover:border-slate-600 transition-colors"
              aria-label="Profile"
            >
              <User className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
