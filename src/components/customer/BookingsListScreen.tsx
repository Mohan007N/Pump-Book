import React from 'react';
import { Ticket, Clock, ChevronRight } from 'lucide-react';
import { Booking } from '../../types';
import { storageService } from '../../services/storage';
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
  const [activeTab, setActiveTab] = React.useState<'upcoming' | 'completed' | 'cancelled'>('upcoming');
  const [bookings, setBookings] = React.useState<Booking[]>([]);

  React.useEffect(() => {
    const load = () => {
      setBookings(storageService.getBookings());
    };
    load();
    return storageService.subscribe(load);
  }, []);

  const filtered = bookings.filter(b => {
    if (activeTab === 'upcoming') {
      return b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'ARRIVING' || b.bookingStatus === 'FUELING';
    }
    if (activeTab === 'completed') {
      return b.bookingStatus === 'COMPLETED';
    }
    return b.bookingStatus === 'CANCELLED' || b.bookingStatus === 'EXPIRED';
  });

  return (
    <div className="space-y-5 pb-28 max-w-4xl mx-auto px-4 pt-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">My Fuel Bookings</h1>
        <p className="text-xs text-slate-500">View your active reservations and past fuel receipts</p>
      </div>

      {/* Tabs */}
      <div className="flex items-center bg-slate-100 border border-slate-200 rounded-lg p-1">
        {[
          { id: 'upcoming', label: 'Upcoming', count: bookings.filter(b => b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'ARRIVING' || b.bookingStatus === 'FUELING').length },
          { id: 'completed', label: 'Completed', count: bookings.filter(b => b.bookingStatus === 'COMPLETED').length },
          { id: 'cancelled', label: 'Cancelled', count: bookings.filter(b => b.bookingStatus === 'CANCELLED' || b.bookingStatus === 'EXPIRED').length },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>{tab.label}</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
              activeTab === tab.id ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-600'
            }`}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Bookings List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white p-10 rounded-xl border border-slate-200 text-center space-y-3 shadow-xs">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Ticket className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">No {activeTab} bookings</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeTab === 'upcoming'
                  ? 'Reserve your next fuel slot and skip the forecourt queue.'
                  : `You have no ${activeTab} fuel reservations.`}
              </p>
            </div>
            {activeTab === 'upcoming' && (
              <Button size="sm" onClick={onNavigateHome}>
                Find a Station
              </Button>
            )}
          </div>
        ) : (
          filtered.map(booking => (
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
                </div>
                <StatusBadge status={booking.bookingStatus} size="sm" />
              </div>

              {/* Details Box */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-100 text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-semibold">Slot Window</span>
                  <div className="font-semibold text-slate-900 font-mono-nums mt-0.5">{booking.timeSlot}</div>
                  <div className="text-[10px] text-slate-500">{booking.date}</div>
                </div>

                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-semibold">Fuel Product</span>
                  <div className="font-semibold text-slate-900 capitalize mt-0.5">{booking.fuelType}</div>
                  <div className="text-[10px] text-slate-500 font-mono-nums">~{booking.estimatedLitres} L</div>
                </div>

                <div className="col-span-2 sm:col-span-1 border-t sm:border-t-0 border-slate-200 pt-2 sm:pt-0 font-mono-nums">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold">
                    {booking.actualAmount ? 'Billed Amount' : 'Prepaid Value'}
                  </span>
                  <div className="font-bold text-slate-900 text-sm mt-0.5">
                    ₹{booking.actualAmount || booking.estimatedAmount}
                  </div>
                  {booking.refundAmount && booking.refundAmount > 0 && (
                    <span className="text-[10px] text-emerald-700 font-semibold block">
                      ₹{booking.refundAmount} refunded
                    </span>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-400 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>Booked {booking.createdAt}</span>
                </span>
                <span className="text-blue-700 font-semibold flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                  View Pass & Status <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
