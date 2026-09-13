import React from 'react';
import { Check, ArrowRight, Navigation, Calendar, ExternalLink, Zap } from 'lucide-react';
import { Booking } from '../../types';
import { QRCodeTicket } from '../common/QRCodeTicket';
import { Button } from '../common/Button';

interface BookingSuccessScreenProps {
  booking: Booking;
  onViewBookingDetails: (bookingId: string) => void;
  onGoHome: () => void;
  onSwitchToAttendant?: () => void;
}

export const BookingSuccessScreen: React.FC<BookingSuccessScreenProps> = ({
  booking,
  onViewBookingDetails,
  onGoHome,
  onSwitchToAttendant,
}) => {
  return (
    <div className="space-y-6 pb-28 max-w-lg mx-auto px-4 pt-4">
      {/* Top Confirmation Header */}
      <div className="text-center space-y-2">
        <div className="w-14 h-14 rounded-full bg-emerald-500/20 border-2 border-emerald-500/50 flex items-center justify-center text-emerald-400 mx-auto shadow-lg shadow-emerald-500/20 animate-in zoom-in-75">
          <Check className="w-8 h-8" />
        </div>
        <span className="text-xs uppercase font-extrabold tracking-wider text-emerald-400 block">
          Booking Confirmed
        </span>
        <h1 className="text-2xl font-extrabold text-white tracking-tight">Your Fuel Slot is Reserved</h1>
        <p className="text-xs text-slate-400 max-w-xs mx-auto">
          Arrive at the express lane during your designated time window. Forecourt staff is notified.
        </p>
      </div>

      {/* Digital QR Boarding Pass */}
      <QRCodeTicket booking={booking} />

      {/* Action Buttons */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => {
              window.open(`https://maps.google.com/?q=${encodeURIComponent(booking.pumpAddress)}`, '_blank');
            }}
            className="touch-target p-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-semibold border border-slate-800 flex items-center justify-center gap-2 transition-colors"
          >
            <Navigation className="w-4 h-4 text-sky-400" />
            <span>Get Directions</span>
          </button>

          <button
            onClick={() => {
              alert(`Reminder set for ${booking.timeSlot} on ${booking.date}`);
            }}
            className="touch-target p-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-semibold border border-slate-800 flex items-center justify-center gap-2 transition-colors"
          >
            <Calendar className="w-4 h-4 text-amber-400" />
            <span>Add Reminder</span>
          </button>
        </div>

        <Button
          fullWidth
          size="lg"
          onClick={() => onViewBookingDetails(booking.id)}
          rightIcon={<ArrowRight className="w-4 h-4" />}
        >
          View Full Booking Status
        </Button>

        {/* Demo Fast-Track Button */}
        {onSwitchToAttendant && (
          <div className="pt-2">
            <button
              onClick={onSwitchToAttendant}
              className="w-full py-2.5 px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Zap className="w-4 h-4 text-amber-400" />
              <span>Attendant Mode: Scan & Verify this Pass Now</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
