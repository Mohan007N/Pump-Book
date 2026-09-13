import React from 'react';
import { Home, Fuel, Ticket, Bell, User } from 'lucide-react';

interface BottomNavProps {
  currentRoute: string;
  onNavigate: (route: string) => void;
  activeBookingsCount?: number;
  unreadNotificationsCount?: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentRoute,
  onNavigate,
  activeBookingsCount = 0,
  unreadNotificationsCount = 0,
}) => {
  const navItems = [
    {
      id: 'home',
      label: 'Home',
      route: '/customer/home',
      icon: <Home className="w-5 h-5" />,
    },
    {
      id: 'pumps',
      label: 'Pumps',
      route: '/customer/pumps',
      icon: <Fuel className="w-5 h-5" />,
    },
    {
      id: 'bookings',
      label: 'Bookings',
      route: '/customer/bookings',
      icon: <Ticket className="w-5 h-5" />,
      badge: activeBookingsCount > 0 ? activeBookingsCount : undefined,
    },
    {
      id: 'notifications',
      label: 'Alerts',
      route: '/customer/notifications',
      icon: <Bell className="w-5 h-5" />,
      badge: unreadNotificationsCount > 0 ? unreadNotificationsCount : undefined,
    },
    {
      id: 'profile',
      label: 'Profile',
      route: '/customer/profile',
      icon: <User className="w-5 h-5" />,
    },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur-lg border-t border-slate-800/80 px-2 py-1 pb-safe md:max-w-md md:mx-auto md:bottom-2 md:rounded-2xl md:border shadow-2xl transition-all">
      <div className="flex items-center justify-around">
        {navItems.map((item) => {
          const isActive = currentRoute === item.route || currentRoute.startsWith(item.route + '/');
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.route)}
              className={`flex flex-col items-center justify-center py-1.5 px-3 rounded-xl transition-all relative touch-target ${
                isActive ? 'text-sky-400 font-semibold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <div className="relative">
                {item.icon}
                {item.badge !== undefined && (
                  <span className="absolute -top-1 -right-2 bg-sky-500 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full min-w-[16px] text-center border-2 border-slate-950">
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-[11px] mt-1 tracking-tight">{item.label}</span>
              {isActive && (
                <span className="absolute bottom-0 w-5 h-0.5 bg-sky-400 rounded-full" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
