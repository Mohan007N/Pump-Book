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
      label: 'Stations',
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
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 px-2 py-1.5 pb-safe md:hidden shadow-md">
      <div className="flex items-center justify-around max-w-md mx-auto">
        {navItems.map((item) => {
          const isActive = currentRoute === item.route || currentRoute.startsWith(item.route + '/');
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.route)}
              className={`flex flex-col items-center justify-center py-1 px-3 rounded-lg transition-colors cursor-pointer ${
                isActive ? 'text-blue-600 font-semibold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <div className="relative">
                {item.icon}
                {item.badge !== undefined && (
                  <span className="absolute -top-1 -right-2 bg-blue-600 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full min-w-[16px] text-center border-2 border-white">
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-[11px] mt-1">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
