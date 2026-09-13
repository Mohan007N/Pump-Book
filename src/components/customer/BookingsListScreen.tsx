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
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-24 md:pb-12 space-y-6">
      {/* Header & Tabs Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">My Fuel Bookings</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">View your active express reservations, forecourt status, and digital receipts</p>
        </div>

        {/* Tabs */}
        <div className="flex items-center bg-slate-100 border border-slate-200 rounded-xl p-1 self-start sm:self-auto">
          {[
            { id: 'upcoming', label: 'Upcoming', count: bookings.filter(b => b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'ARRIVING' || b.bookingStatus === 'FUELING').length },
            { id: 'completed', label: 'Completed', count: bookings.filter(b => b.bookingStatus === 'COMPLETED').length },
            { id: 'cancelled', label: 'Cancelled', count: bookings.filter(b => b.bookingStatus === 'CANCELLED' || b.bookingStatus === 'EXPIRED').length },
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

      {filtered.length === 0 ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-4 shadow-xs">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Ticket className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">No {activeTab} bookings</h3>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-sm mx-auto">
              {activeTab === 'upcoming'
                ? 'Reserve your next fuel slot in advance and skip the forecourt queue entirely.'
                : `You have no ${activeTab} fuel reservations recorded.`}
            </p>
          </div>
          {activeTab === 'upcoming' && (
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
                  <th className="py-4 px-5">Station & Area</th>
                  <th className="py-4 px-5">Date & Slot Window</th>
                  <th className="py-4 px-5">Fuel & Volume</th>
                  <th className="py-4 px-5">Prepaid Amount</th>
                  <th className="py-4 px-5">Status</th>
                  <th className="py-4 px-5 text-right">Action</th>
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
                      <span className="text-[11px] text-slate-500">Bay 1 (Express Lane)</span>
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
                      ) : (
                        <span className="text-slate-400 text-[10px]">Prepaid Online</span>
                      )}
                    </td>
                    <td className="py-4 px-5">
                      <StatusBadge status={booking.bookingStatus} size="sm" />
                    </td>
                    <td className="py-4 px-5 text-right">
                      <Button size="sm" variant="secondary" rightIcon={<ChevronRight className="w-3.5 h-3.5" />}>
                        View Pass
                      </Button>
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

                {/* Footer */}
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>Booked {booking.createdAt}</span>
                  </span>
                  <span className="text-blue-700 font-bold flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                    View Pass <ChevronRight className="w-3.5 h-3.5" />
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
