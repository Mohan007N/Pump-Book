import React from 'react';
import { ArrowLeft, MapPin, Clock, ShieldCheck, CheckCircle2, Circle, AlertCircle, Navigation, RefreshCw, XCircle } from 'lucide-react';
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
        <p className="text-slate-400">Booking {bookingId} not found.</p>
        <Button size="sm" onClick={onBack}>Return</Button>
      </div>
    );
  }

  const handleCancel = () => {
    if (confirm(`Are you sure you want to cancel booking ${booking.id}? A 100% refund of ₹${booking.totalPaid} will be processed immediately.`)) {
      setIsCancelling(true);
      setTimeout(() => {
        storageService.cancelBooking(booking.id);
        setIsCancelling(false);
      }, 500);
    }
  };

  const isCompleted = booking.bookingStatus === 'COMPLETED';
  const isCancelled = booking.bookingStatus === 'CANCELLED';

  return (
    <div className="space-y-6 pb-28 max-w-xl mx-auto px-4 pt-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white transition-colors touch-target"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="text-center">
          <span className="text-xs uppercase font-bold tracking-wider text-slate-400">Booking Pass & Timeline</span>
          <div className="text-xs text-sky-400 font-mono-nums font-bold">{booking.id}</div>
        </div>
        <StatusBadge status={booking.bookingStatus} size="sm" />
      </div>

      {/* Digital QR Ticket */}
      {!isCancelled && (
        <QRCodeTicket booking={booking} />
      )}

      {/* Real-Time Journey Timeline */}
      <div className="surface-card p-5 rounded-2xl border-slate-800 space-y-4 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <h3 className="text-sm font-bold text-white">Forecourt Service Timeline</h3>
          <span className="text-[11px] text-slate-400">Live Status</span>
        </div>

        <div className="space-y-4 relative pl-2">
          {booking.timeline.map((step, index) => {
            const isLast = index === booking.timeline.length - 1;
            return (
              <div key={step.status} className="relative flex items-start gap-3">
                {/* Connecting Line */}
                {!isLast && (
                  <div
                    className={`absolute left-3 top-6 bottom-0 w-0.5 -ml-[1px] ${
                      step.completed ? 'bg-sky-500' : 'bg-slate-800'
                    }`}
                  />
                )}

                {/* Step Circle */}
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 z-10 ${
                    step.completed
                      ? 'bg-sky-500 text-white'
                      : 'bg-slate-900 border border-slate-700 text-slate-500'
                  }`}
                >
                  {step.completed ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <Circle className="w-2 h-2" />
                  )}
                </div>

                {/* Step Content */}
                <div className="flex-1 pb-2">
                  <div className="flex items-center justify-between">
                    <h4
                      className={`text-xs font-bold ${
                        step.completed ? 'text-white' : 'text-slate-400'
                      }`}
                    >
                      {step.status}
                    </h4>
                    <span className="text-[10px] text-slate-500 font-mono-nums">{step.time}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">{step.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Attendant & Bay Info if available */}
      {booking.attendantName && (
        <div className="bg-slate-900/90 border border-slate-800 p-4 rounded-xl flex items-center justify-between text-xs">
          <div>
            <span className="text-[10px] uppercase font-bold text-slate-500">Service Attendant</span>
            <div className="font-bold text-white mt-0.5">{booking.attendantName}</div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold">
            Verified Service
          </span>
        </div>
      )}

      {/* Financial Summary */}
      <div className="surface-card p-4 rounded-2xl border-slate-800 space-y-2 text-xs">
        <h4 className="text-xs uppercase font-bold tracking-wider text-slate-400 mb-2">Payment Details</h4>
        <div className="flex items-center justify-between text-slate-300">
          <span>Prepaid Amount</span>
          <span className="font-mono-nums font-semibold">₹{booking.totalPaid}.00 ({booking.paymentMethod})</span>
        </div>

        {booking.actualAmount && (
          <div className="flex items-center justify-between text-slate-300">
            <span>Actual Fuel Dispensed</span>
            <span className="font-mono-nums font-semibold text-white">₹{booking.actualAmount}.00</span>
          </div>
        )}

        {booking.refundAmount && booking.refundAmount > 0 && (
          <div className="flex items-center justify-between text-emerald-400 font-semibold pt-1 border-t border-slate-800">
            <span>Auto Refund Processed</span>
            <span className="font-mono-nums">+ ₹{booking.refundAmount}.00</span>
          </div>
        )}
      </div>

      {/* Cancellation or Demo Testing Actions */}
      {!isCompleted && !isCancelled && (
        <div className="space-y-2 pt-2">
          {onSwitchToAttendant && (
            <button
              onClick={onSwitchToAttendant}
              className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg"
            >
              <span>Test Attendant Scanner for this Pass</span>
            </button>
          )}

          <button
            onClick={handleCancel}
            disabled={isCancelling}
            className="w-full py-2.5 px-3 rounded-xl bg-red-950/30 hover:bg-red-950/60 text-red-400 border border-red-900/40 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <XCircle className="w-4 h-4" />
            <span>Cancel Booking & Instant Refund</span>
          </button>
        </div>
      )}
    </div>
  );
};
