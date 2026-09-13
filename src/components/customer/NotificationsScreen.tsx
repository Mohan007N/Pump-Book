import React from 'react';
import { Bell, AlertTriangle, ShieldCheck, Ticket } from 'lucide-react';
import { NotificationItem } from '../../types';
import { storageService } from '../../services/storage';

interface NotificationsScreenProps {
  onNavigateBooking?: (bookingId: string) => void;
}

export const NotificationsScreen: React.FC<NotificationsScreenProps> = () => {
  const [notifications, setNotifications] = React.useState<NotificationItem[]>([]);

  React.useEffect(() => {
    const load = () => {
      setNotifications(storageService.getNotifications());
    };
    load();
    return storageService.subscribe(load);
  }, []);

  const handleMarkAllRead = () => {
    storageService.markAllNotificationsRead();
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'booking':
        return <Ticket className="w-4 h-4 text-blue-600" />;
      case 'payment':
        return <ShieldCheck className="w-4 h-4 text-emerald-600" />;
      case 'alert':
        return <AlertTriangle className="w-4 h-4 text-amber-500" />;
      default:
        return <Bell className="w-4 h-4 text-slate-500" />;
    }
  };

  return (
    <div className="space-y-4 pb-28 max-w-xl mx-auto px-4 pt-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Notifications</h1>
          <p className="text-xs text-slate-500">Updates regarding your fuel bookings & slot alerts</p>
        </div>

        {notifications.some(n => !n.read) && (
          <button
            onClick={handleMarkAllRead}
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
          >
            Mark all read
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {notifications.length === 0 ? (
          <div className="bg-white p-10 rounded-xl border border-slate-200 text-center space-y-2 shadow-xs">
            <Bell className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">No notifications</p>
            <p className="text-xs text-slate-400">You're all caught up with your fuel slots.</p>
          </div>
        ) : (
          notifications.map(notif => (
            <div
              key={notif.id}
              className={`p-3.5 rounded-xl border transition-all flex items-start gap-3 shadow-xs ${
                notif.read
                  ? 'bg-white border-slate-200 text-slate-700'
                  : 'bg-blue-50/50 border-blue-200 text-slate-900'
              }`}
            >
              <div className="p-2 rounded-lg bg-white border border-slate-200 shadow-2xs shrink-0 mt-0.5">
                {getIcon(notif.type)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-slate-900 truncate">{notif.title}</h4>
                  <span className="text-[10px] text-slate-400 shrink-0 font-mono-nums">{notif.timestamp}</span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{notif.message}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
