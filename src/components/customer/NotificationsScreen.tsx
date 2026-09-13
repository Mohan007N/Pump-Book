import React from 'react';
import { Bell, Check, Clock, AlertTriangle, ShieldCheck, Ticket } from 'lucide-react';
import { NotificationItem } from '../../types';
import { storageService } from '../../services/storage';
import { Button } from '../common/Button';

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
        return <Ticket className="w-4 h-4 text-sky-400" />;
      case 'payment':
        return <ShieldCheck className="w-4 h-4 text-emerald-400" />;
      case 'alert':
        return <AlertTriangle className="w-4 h-4 text-amber-400" />;
      default:
        return <Bell className="w-4 h-4 text-slate-400" />;
    }
  };

  return (
    <div className="space-y-4 pb-28 max-w-xl mx-auto px-4 pt-3">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-white tracking-tight">Notifications</h1>
          <p className="text-xs text-slate-400">Updates regarding your fuel bookings & slot alerts</p>
        </div>

        {notifications.some(n => !n.read) && (
          <button
            onClick={handleMarkAllRead}
            className="text-xs font-semibold text-sky-400 hover:text-sky-300"
          >
            Mark all read
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {notifications.length === 0 ? (
          <div className="surface-card p-10 rounded-2xl text-center space-y-2">
            <Bell className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-white">No notifications</p>
            <p className="text-xs text-slate-400">You're all caught up with your fuel slots.</p>
          </div>
        ) : (
          notifications.map(notif => (
            <div
              key={notif.id}
              className={`p-3.5 rounded-2xl border transition-all flex items-start gap-3 ${
                notif.read
                  ? 'bg-slate-900/60 border-slate-800/80 text-slate-300'
                  : 'bg-slate-900 border-sky-500/40 text-white shadow-sm'
              }`}
            >
              <div className="p-2 rounded-xl bg-slate-800 border border-slate-700/60 shrink-0 mt-0.5">
                {getIcon(notif.type)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold truncate">{notif.title}</h4>
                  <span className="text-[10px] text-slate-500 shrink-0 font-mono-nums">{notif.timestamp}</span>
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">{notif.message}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
