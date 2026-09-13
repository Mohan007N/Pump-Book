import React from 'react';
import { Ticket, Clock, Fuel, MapPin, ArrowRight, ChevronRight } from 'lucide-react';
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
    <div className="space-y-4 pb-28 max-w-3xl mx-auto px-4 pt-3">
      <div>
        <h1 className="text-xl font-extrabold text-white tracking-tight">My Fuel Bookings</h1>
        <p className="text-xs text-slate-400">Track your reserved time slots and digital receipts</p>
      </div>

      {/* Tabs */}
      <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1">
        {[
          { id: 'upcoming', label: 'Upcoming', count: bookings.filter(b => b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'ARRIVING' || b.bookingStatus === 'FUELING').length },
          { id: 'completed', label: 'Completed', count: bookings.filter(b => b.bookingStatus === 'COMPLETED').length },
          { id: 'cancelled', label: 'Cancelled', count: bookings.filter(b => b.bookingStatus === 'CANCELLED' || b.bookingStatus === 'EXPIRED').length },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              activeTab === tab.id
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <span>{tab.label}</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
              activeTab === tab.id ? 'bg-sky-800 text-white' : 'bg-slate-800 text-slate-400'
            }`}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="surface-card p-10 rounded-2xl text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-800 text-slate-500 flex items-center justify-center mx-auto">
              <Ticket className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">No {activeTab} bookings</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {activeTab === 'upcoming'
                  ? 'Reserve your next fuel time slot and skip the forecourt queue.'
                  : `You do not have any ${activeTab} fuel reservations.`}
              </p>
            </div>
            {activeTab === 'upcoming' && (
              <Button size="sm" onClick={onNavigateHome}>
                Reserve a Slot Now
              </Button>
            )}
          </div>
        ) : (
          filtered.map(booking => (
            <div
              key={booking.id}
              onClick={() => onSelectBooking(booking.id)}
              className="surface-card surface-card-hover p-4 rounded-2xl cursor-pointer border-slate-800 space-y-3 transition-all group"
            >
              {/* Card Header */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono-nums font-bold text-sky-400">{booking.id}</span>
                    <span className="text-slate-600 text-xs">·</span>
                    <span className="text-xs text-slate-400 uppercase font-mono-nums">{booking.vehicleNumber}</span>
                  </div>
                  <h3 className="text-sm font-bold text-white mt-1 group-hover:text-sky-400 transition-colors">
                    {booking.pumpName}
                  </h3>
                </div>
                <StatusBadge status={booking.bookingStatus} size="sm" />
              </div>

              {/* Slot & Fuel Details */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80 text-xs">
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-semibold">Slot Window</span>
                  <div className="font-semibold text-amber-400 font-mono-nums mt-0.5">{booking.timeSlot}</div>
                  <div className="text-[10px] text-slate-400">{booking.date}</div>
                </div>

                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-semibold">Fuel Product</span>
                  <div className="font-semibold text-white capitalize mt-0.5">{booking.fuelType}</div>
                  <div className="text-[10px] text-slate-400 font-mono-nums">~{booking.estimatedLitres} L</div>
                </div>

                <div className="col-span-2 sm:col-span-1 border-t sm:border-t-0 border-slate-800 pt-1.5 sm:pt-0">
                  <span className="text-[10px] text-slate-500 uppercase font-semibold">
                    {booking.actualAmount ? 'Final Amount' : 'Prepaid Value'}
                  </span>
                  <div className="font-bold text-white font-mono-nums mt-0.5">
                    ₹{booking.actualAmount || booking.estimatedAmount}
                  </div>
                  {booking.refundAmount && booking.refundAmount > 0 ? (
                    <span className="text-[10px] text-emerald-400 font-semibold block">
                      ₹{booking.refundAmount} refunded
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500">Includes express bay fee</span>
                  )}
                </div>
              </div>

              {/* Card Action Link */}
              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-400 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Booked {booking.createdAt}</span>
                </span>
                <span className="text-sky-400 font-semibold flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                  View Pass & Status <ChevronRight className="w-4 h-4" />
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
