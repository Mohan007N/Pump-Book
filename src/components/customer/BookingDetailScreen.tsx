import React from 'react';
import { ArrowLeft, CheckCircle2, Circle, XCircle } from 'lucide-react';
import { Booking } from '../../types';
import { storageService } from '../../services/storage';
import { StatusBadge } from '../common/StatusBadge';
import { QRCodeTicket } from '../common/QRCodeTicket';
import { Button } from '../common/Button';

interface BookingDetailScreenProps {
  bookingId: string;
  onBack: () => void;
  onSwitchToAttendant?: () => void;
}

export const BookingDetailScreen: React.FC<BookingDetailScreenProps> = ({
  bookingId,
  onBack,
  onSwitchToAttendant,
}) => {
  const [booking, setBooking] = React.useState<Booking | undefined>(undefined);
  const [isCancelling, setIsCancelling] = React.useState(false);

  React.useEffect(() => {
    const load = () => {
      const b = storageService.getBookingById(bookingId);
      setBooking(b);
    };
    load();
    return storageService.subscribe(load);
  }, [bookingId]);

  if (!booking) {
    return (
      <div className="p-8 text-center space-y-3">
        <p className="text-slate-500">Booking {bookingId} not found.</p>
        <Button size="sm" onClick={onBack}>Back to Bookings</Button>
      </div>
    );
  }

  const handleCancel = () => {
    if (confirm(`Are you sure you want to cancel booking ${booking.id}? A 100% refund of ₹${booking.totalPaid} will be processed immediately.`)) {
      setIsCancelling(true);
      setTimeout(() => {
        storageService.cancelBooking(booking.id);
        setIsCancelling(false);
      }, 400);
    }
  };

  const isCompleted = booking.bookingStatus === 'COMPLETED';
  const isCancelled = booking.bookingStatus === 'CANCELLED';

  return (
    <div className="space-y-6 pb-28 max-w-xl mx-auto px-4 pt-5">
      {/* Top Header */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 shadow-xs cursor-pointer flex items-center gap-1.5 text-xs font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Bookings</span>
        </button>
        <div className="text-center font-mono-nums">
          <span className="text-xs font-bold text-slate-900">{booking.id}</span>
        </div>
        <StatusBadge status={booking.bookingStatus} size="sm" />
      </div>

      {/* Boarding Pass Ticket */}
      {!isCancelled && (
        <QRCodeTicket booking={booking} />
      )}

      {/* Live Forecourt Timeline */}
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="text-sm font-bold text-slate-900">Forecourt Service Timeline</h3>
          <span className="text-[11px] text-slate-500">Live Status Tracking</span>
        </div>

        <div className="space-y-4 relative pl-1">
          {booking.timeline.map((step, index) => {
            const isLast = index === booking.timeline.length - 1;
            return (
              <div key={step.status} className="relative flex items-start gap-3">
                {/* Connecting Line */}
                {!isLast && (
                  <div
                    className={`absolute left-3 top-6 bottom-0 w-0.5 -ml-[1px] ${
                      step.completed ? 'bg-blue-600' : 'bg-slate-200'
                    }`}
                  />
                )}

                {/* Circle Icon */}
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 z-10 ${
                    step.completed
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-slate-300 text-slate-400'
                  }`}
                >
                  {step.completed ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <Circle className="w-2 h-2" />
                  )}
                </div>

                {/* Details */}
                <div className="flex-1 pb-2">
                  <div className="flex items-center justify-between">
                    <h4 className={`text-xs font-bold ${step.completed ? 'text-slate-900' : 'text-slate-500'}`}>
                      {step.status}
                    </h4>
                    <span className="text-[10px] text-slate-400 font-mono-nums">{step.time}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">{step.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Financial Details */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2 text-xs">
        <h4 className="text-xs uppercase font-bold tracking-wider text-slate-500 mb-2">Payment Breakdown</h4>
        <div className="flex items-center justify-between text-slate-600">
          <span>Prepaid Amount</span>
          <span className="font-mono-nums font-semibold text-slate-900">₹{booking.totalPaid}.00 ({booking.paymentMethod})</span>
        </div>

        {booking.actualAmount && (
          <div className="flex items-center justify-between text-slate-600">
            <span>Actual Fuel Dispensed</span>
            <span className="font-mono-nums font-bold text-slate-900">₹{booking.actualAmount}.00</span>
          </div>
        )}

        {booking.refundAmount && booking.refundAmount > 0 && (
          <div className="flex items-center justify-between text-emerald-700 font-semibold pt-1 border-t border-slate-100">
            <span>Automated Refund Processed</span>
            <span className="font-mono-nums">+ ₹{booking.refundAmount}.00</span>
          </div>
        )}
      </div>

      {/* Cancellation Option */}
      {!isCompleted && !isCancelled && (
        <div className="space-y-2 pt-2">
          {onSwitchToAttendant && (
            <button
              onClick={onSwitchToAttendant}
              className="w-full py-2.5 px-3 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold border border-blue-200 transition-colors cursor-pointer"
            >
              Test Attendant Scanner with this pass
            </button>
          )}

          <button
            onClick={handleCancel}
            disabled={isCancelling}
            className="w-full py-2.5 px-3 rounded-lg bg-white hover:bg-red-50 text-red-600 border border-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <XCircle className="w-4 h-4" />
            <span>Cancel Reservation & Process Refund</span>
          </button>
        </div>
      )}
    </div>
  );
};
