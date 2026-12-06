import React from 'react';
import { Ticket, Clock, ChevronRight, RefreshCw, CheckCircle2, Ban, X, AlertTriangle, FileText } from 'lucide-react';
import { Booking } from '../../types';
import { api } from '../../services/api';
import { StatusBadge } from '../common/StatusBadge';
import { Button } from '../common/Button';

interface BookingsListScreenProps {
  onSelectBooking: (bookingId: string) => void;
  onNavigateHome: () => void;
}

export const BookingsListScreen: React.FC<BookingsListScreenProps> = ({
  onSelectBooking,
  onNavigateHome,
}) => {
  const [activeTab, setActiveTab] = React.useState<'all' | 'upcoming' | 'completed' | 'cancelled'>('upcoming');
  const [bookings, setBookings] = React.useState<Booking[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [fetchError, setFetchError] = React.useState<string | null>(null);
  const [cancellingId, setCancellingId] = React.useState<string | null>(null);
  const [cancelToast, setCancelToast] = React.useState<string | null>(null);

  // Fetch real database bookings from backend (no mock/seed fallback)
  const fetchRealBookings = React.useCallback(async (showRefreshing = false) => {
    if (showRefreshing) setIsRefreshing(true);
    try {
      const res = await api.getMyBookings();
      const realData = Array.isArray(res) ? res : (res?.bookings || []);
      setBookings(realData);
      setFetchError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load bookings from server.';
      setFetchError(msg);
    } finally {
      setIsLoading(false);
      if (showRefreshing) {
        setTimeout(() => setIsRefreshing(false), 400);
      }
    }
  }, []);

  React.useEffect(() => {
    fetchRealBookings();

    // Real-Time Auto Polling (every 5 seconds)
    const pollTimer = setInterval(() => {
      fetchRealBookings();
    }, 5000);

    return () => {
      clearInterval(pollTimer);
    };
  }, [fetchRealBookings]);

  // Handle Real-Time Booking Cancellation directly in Database
  const handleCancelBooking = async (e: React.MouseEvent, booking: Booking) => {
    e.stopPropagation();
    const isPaid = booking.paymentStatus === 'PAID';
    const confirmMsg = isPaid
      ? `Cancel booking ${booking.id}? A refund of ₹${booking.totalPaid} will be processed to your original payment method.`
      : `Cancel unpaid reservation hold ${booking.id}?`;
    if (!window.confirm(confirmMsg)) {
      return;
    }

    setCancellingId(booking.id);
    try {
      await api.cancelBooking(booking.id);
      setCancelToast(
        isPaid
          ? `Booking ${booking.id} cancelled. Refund initiated to original payment method.`
          : `Reservation hold ${booking.id} cancelled.`
      );
      setTimeout(() => setCancelToast(null), 4000);
      await fetchRealBookings();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to cancel booking.';
      setFetchError(msg);
    } finally {
      setCancellingId(null);
    }
  };

  const isUpcoming = (status: string) =>
    status === 'CONFIRMED' || status === 'ARRIVING' || status === 'ARRIVED' ||
    status === 'FUELING' || status === 'AWAITING_PAYMENT' || status === 'HOLDING' ||
    status === 'INITIATED' || status === 'QR_VALIDATED';

  const isCompleted = (status: string) => status === 'COMPLETED';

  const isCancelled = (status: string) =>
    status === 'CANCELLED' || status === 'EXPIRED' || status === 'NO_SHOW' ||
    status === 'REFUNDED' || status === 'REFUND_PENDING';

  const filtered = bookings.filter(b => {
    const st = b.bookingStatus as string;
    if (activeTab === 'all') return true;
    if (activeTab === 'upcoming') return isUpcoming(st);
    if (activeTab === 'completed') return isCompleted(st);
    return isCancelled(st);
  });

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-24 md:pb-12 space-y-6">
      {/* Toast Notification */}
      {cancelToast && (
        <div className="fixed top-20 right-6 z-50 bg-emerald-900 text-white text-xs font-semibold px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2 border border-emerald-700 animate-in fade-in slide-in-from-top-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{cancelToast}</span>
          <button onClick={() => setCancelToast(null)} className="ml-2 text-emerald-300 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Header & Tabs Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">My Fuel Bookings</h1>
            {/* Live Database Sync Badge */}
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>Live DB Connected</span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Real-time forecourt reservations, bay allocations, and instant receipts stored in authoritative database
          </p>
        </div>

        {/* Action Controls & Tabs */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => fetchRealBookings(true)}
            disabled={isRefreshing}
            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 shadow-2xs transition-all cursor-pointer flex items-center gap-1.5 text-xs font-bold"
            title="Refresh database bookings"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{isRefreshing ? 'Syncing...' : 'Sync Live'}</span>
          </button>

          {/* Tabs */}
          <div className="flex items-center bg-slate-100 border border-slate-200 rounded-xl p-1 self-start sm:self-auto">
            {[
              { id: 'all', label: 'All', count: bookings.length },
              { id: 'upcoming', label: 'Upcoming', count: bookings.filter(b => isUpcoming(b.bookingStatus as string)).length },
              { id: 'completed', label: 'Completed', count: bookings.filter(b => isCompleted(b.bookingStatus as string)).length },
              { id: 'cancelled', label: 'Cancelled', count: bookings.filter(b => isCancelled(b.bookingStatus as string)).length },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-white text-blue-700 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`text-[10px] px-2 py-0.2 rounded-full font-bold ${
                  activeTab === tab.id ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-600'
                }`}>
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {fetchError && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span className="font-medium">{fetchError}</span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => fetchRealBookings(true)}>
            Retry
          </Button>
        </div>
      )}

      {isLoading ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-3 shadow-xs">
          <RefreshCw className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-700">Connecting to live database & loading reservations...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-4 shadow-xs">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Ticket className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">No {activeTab} bookings</h3>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-sm mx-auto">
              {activeTab === 'upcoming'
                ? 'Reserve your next fuel slot in advance and skip the forecourt queue entirely.'
                : `You have no ${activeTab} fuel reservations recorded in the database.`}
            </p>
          </div>
          {(activeTab === 'upcoming' || activeTab === 'all') && (
            <Button size="md" onClick={onNavigateHome}>
              Find a Station & Reserve
            </Button>
          )}
        </div>
      ) : (
        <>
          {/* DESKTOP TABLE VIEW (Visible on >= 768px screens) */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-bold tracking-wider text-[11px]">
                  <th className="py-4 px-5">Booking ID</th>
                  <th className="py-4 px-5">Station & Bay</th>
                  <th className="py-4 px-5">Date & Slot Window</th>
                  <th className="py-4 px-5">Fuel & Volume</th>
                  <th className="py-4 px-5">Prepaid Amount</th>
                  <th className="py-4 px-5">Status</th>
                  <th className="py-4 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((booking) => (
                  <tr
                    key={booking.id}
                    onClick={() => onSelectBooking(booking.id)}
                    className="hover:bg-slate-50/80 cursor-pointer transition-colors group"
                  >
                    <td className="py-4 px-5 font-mono-nums">
                      <span className="font-bold text-blue-700 block">{booking.id}</span>
                      <span className="text-[11px] text-slate-400 uppercase">{booking.vehicleNumber}</span>
                    </td>
                    <td className="py-4 px-5">
                      <strong className="text-slate-900 text-sm block group-hover:text-blue-600 transition-colors">
                        {booking.pumpName}
                      </strong>
                      <span className="text-[11px] text-slate-500 font-semibold">{booking.slotBay || 'Express Lane'}</span>
                    </td>
                    <td className="py-4 px-5 font-mono-nums">
                      <strong className="text-slate-800 block">{booking.date}</strong>
                      <span className="text-blue-700 font-semibold">{booking.timeSlot}</span>
                    </td>
                    <td className="py-4 px-5">
                      <span className="font-bold text-slate-800 capitalize block">{booking.fuelType}</span>
                      <span className="text-slate-500 font-mono-nums">~{booking.estimatedLitres} Litres</span>
                    </td>
                    <td className="py-4 px-5 font-mono-nums">
                      <strong className="text-slate-900 text-sm font-bold block">
                        ₹{booking.actualAmount || booking.estimatedAmount}
                      </strong>
                      {booking.refundAmount && booking.refundAmount > 0 ? (
                        <span className="text-emerald-700 font-semibold text-[11px] block">
                          ₹{booking.refundAmount} refunded
                        </span>
                      ) : booking.invoiceNumber ? (
                        <span className="text-slate-500 text-[10px] inline-flex items-center gap-1">
                          <FileText className="w-3 h-3" /> {booking.invoiceNumber}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-[10px]">{booking.paymentStatus}</span>
                      )}
                    </td>
                    <td className="py-4 px-5">
                      <StatusBadge status={booking.bookingStatus} size="sm" />
                    </td>
                    <td className="py-4 px-5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {(['CONFIRMED', 'ARRIVING', 'ARRIVED', 'AWAITING_PAYMENT', 'HOLDING', 'INITIATED'].includes(booking.bookingStatus)) && (
                          <button
                            onClick={(e) => handleCancelBooking(e, booking)}
                            disabled={cancellingId === booking.id}
                            className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                            title="Cancel reservation"
                          >
                            <Ban className="w-3 h-3" />
                            <span>{cancellingId === booking.id ? 'Cancelling...' : 'Cancel'}</span>
                          </button>
                        )}
                        <Button size="sm" variant="secondary" rightIcon={<ChevronRight className="w-3.5 h-3.5" />}>
                          {booking.bookingStatus === 'AWAITING_PAYMENT' && booking.paymentStatus !== 'PAID' ? 'Pay Now' : 'View Pass'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* MOBILE CARDS VIEW (Visible on < 768px screens) */}
          <div className="md:hidden space-y-4">
            {filtered.map((booking) => (
              <div
                key={booking.id}
                onClick={() => onSelectBooking(booking.id)}
                className="surface-card surface-card-hover p-4 cursor-pointer space-y-3 group"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 font-mono-nums">
                      <span className="text-xs font-bold text-blue-700">{booking.id}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-xs font-semibold text-slate-600 uppercase">{booking.vehicleNumber}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 mt-0.5 group-hover:text-blue-600 transition-colors">
                      {booking.pumpName}
                    </h3>
                    <span className="text-[11px] text-slate-500 font-semibold">{booking.slotBay || 'Express Lane'}</span>
                  </div>
                  <StatusBadge status={booking.bookingStatus} size="sm" />
                </div>

                {/* Details Box */}
                <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">Slot Window</span>
                    <div className="font-semibold text-slate-900 font-mono-nums mt-0.5">{booking.timeSlot}</div>
                    <div className="text-[10px] text-slate-500">{booking.date}</div>
                  </div>

                  <div>
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">Fuel & Value</span>
                    <div className="font-semibold text-slate-900 capitalize mt-0.5">{booking.fuelType} (~{booking.estimatedLitres}L)</div>
                    <div className="text-[10px] font-bold text-slate-900 font-mono-nums mt-0.5">
                      ₹{booking.actualAmount || booking.estimatedAmount}
                    </div>
                  </div>
                </div>

                {/* Footer with Cancellation & View Pass */}
                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
                  {(['CONFIRMED', 'ARRIVING', 'ARRIVED', 'AWAITING_PAYMENT', 'HOLDING', 'INITIATED'].includes(booking.bookingStatus)) ? (
                    <button
                      onClick={(e) => handleCancelBooking(e, booking)}
                      disabled={cancellingId === booking.id}
                      className="text-red-600 hover:text-red-800 font-bold flex items-center gap-1 cursor-pointer py-1 text-xs"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{cancellingId === booking.id ? 'Cancelling...' : 'Cancel Booking'}</span>
                    </button>
                  ) : (
                    <span className="text-slate-400 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>{booking.createdAt}</span>
                    </span>
                  )}

                  <span className="text-blue-700 font-bold flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                    {booking.bookingStatus === 'AWAITING_PAYMENT' && booking.paymentStatus !== 'PAID' ? 'Pay Now' : 'View Pass'} <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
