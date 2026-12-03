import React from 'react';
import {
  Bell,
  AlertTriangle,
  ShieldCheck,
  Ticket,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { NotificationItem } from '../../types';
import { api } from '../../services/api';
import { Button } from '../common/Button';

interface NotificationsScreenProps {
  onNavigateBooking?: (bookingId: string) => void;
}

export const NotificationsScreen: React.FC<NotificationsScreenProps> = ({
  onNavigateBooking,
}) => {
  const [notifications, setNotifications] = React.useState<NotificationItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [fetchError, setFetchError] = React.useState<string | null>(null);
  const [filterType, setFilterType] = React.useState<'all' | 'booking' | 'payment' | 'alert'>('all');

  const loadNotifications = React.useCallback(async () => {
    try {
      const data = await api.getNotifications();
      setNotifications(Array.isArray(data) ? data : []);
      setFetchError(null);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Failed to mark notifications as read.');
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'booking':
        return <Ticket className="w-5 h-5 text-blue-600" />;
      case 'payment':
        return <ShieldCheck className="w-5 h-5 text-emerald-600" />;
      case 'alert':
        return <AlertTriangle className="w-5 h-5 text-amber-500" />;
      default:
        return <Bell className="w-5 h-5 text-slate-500" />;
    }
  };

  const filtered = notifications.filter(n => {
    if (filterType === 'all') return true;
    return n.type === filterType;
  });

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-20 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Forecourt Alerts & Activity</h1>
          <p className="text-xs text-slate-500 mt-0.5">Real-time status updates regarding your fuel reservations and automated refunds</p>
        </div>

        <div className="flex items-center gap-3">
          {notifications.some(n => !n.read) && (
            <Button size="sm" variant="secondary" onClick={handleMarkAllRead}>
              Mark All as Read
            </Button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
        {[
          { id: 'all', label: 'All Notifications', count: notifications.length },
          { id: 'booking', label: 'Slot Bookings', count: notifications.filter(n => n.type === 'booking').length },
          { id: 'payment', label: 'Refunds & Payments', count: notifications.filter(n => n.type === 'payment').length },
          { id: 'alert', label: 'Forecourt Alerts', count: notifications.filter(n => n.type === 'alert').length },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setFilterType(tab.id as any)}
            className={`px-3.5 py-2 rounded-xl font-semibold border transition-all cursor-pointer flex items-center gap-2 whitespace-nowrap ${
              filterType === tab.id
                ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span>{tab.label}</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono-nums ${
              filterType === tab.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
            }`}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Notification Items List */}
      {fetchError && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-xs">
          <span>{fetchError}</span>
          <Button size="sm" variant="secondary" onClick={loadNotifications}>Retry</Button>
        </div>
      )}

      <div className="space-y-3">
        {isLoading ? (
          <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-3 shadow-xs max-w-xl mx-auto">
            <RefreshCw className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
            <p className="text-xs text-slate-500 font-semibold">Loading notifications...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-3 shadow-xs max-w-xl mx-auto">
            <Bell className="w-10 h-10 text-slate-300 mx-auto" />
            <h3 className="text-base font-bold text-slate-800">No Notifications</h3>
            <p className="text-xs text-slate-400">You are all caught up with your forecourt slot activity.</p>
          </div>
        ) : (
          filtered.map(notif => (
            <div
              key={notif.id}
              className={`p-5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs ${
                notif.read
                  ? 'bg-white border-slate-200 text-slate-700'
                  : 'bg-blue-50/40 border-blue-200 text-slate-900 shadow-sm'
              }`}
            >
              <div className="flex items-start gap-4">
                <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs shrink-0 mt-0.5">
                  {getIcon(notif.type)}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <h4 className="text-sm font-bold text-slate-900">{notif.title}</h4>
                    {!notif.read && (
                      <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                    )}
                    <span className="text-[11px] text-slate-400 font-mono-nums">{notif.timestamp}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">{notif.message}</p>
                </div>
              </div>

              {notif.bookingId && onNavigateBooking && (
                <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onNavigateBooking(notif.bookingId!)}
                    rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                  >
                    View Pass
                  </Button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
