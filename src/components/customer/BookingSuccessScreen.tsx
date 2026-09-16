import React from 'react';
import { Check, ArrowRight, Navigation, Calendar, Zap } from 'lucide-react';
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
    <div className="space-y-6 pb-28 max-w-2xl w-full mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
      {/* Top Confirmation */}
      <div className="text-center space-y-2">
        <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto shadow-xs">
          <Check className="w-7 h-7" />
        </div>
        <span className="text-xs uppercase font-bold tracking-wider text-emerald-700 block">
          Reservation Confirmed
        </span>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Express Bay 1 Reserved
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
          Your priority forecourt slot is confirmed. Present your boarding pass QR code upon arrival at the pump dispenser bay.
        </p>
      </div>

      {/* Digital Boarding Pass */}
      <QRCodeTicket booking={booking} />

      {/* Action Buttons */}
      <div className="space-y-3 pt-2">
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => {
              window.open(`https://maps.google.com/?q=${encodeURIComponent(booking.pumpAddress)}`, '_blank');
            }}
            className="p-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
          >
            <Navigation className="w-4 h-4 text-blue-600" />
            <span>Get Directions</span>
          </button>

          <button
            onClick={() => {
              alert(`Calendar reminder set for ${booking.timeSlot} on ${booking.date}`);
            }}
            className="p-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 shadow-xs cursor-pointer transition-colors"
          >
            <Calendar className="w-4 h-4 text-slate-500" />
            <span>Add to Calendar</span>
          </button>
        </div>

        <Button
          fullWidth
          size="lg"
          onClick={() => onViewBookingDetails(booking.id)}
          rightIcon={<ArrowRight className="w-4 h-4" />}
          className="font-bold py-3.5 shadow-sm"
        >
          View Booking Details & Digital Receipt
        </Button>

        {onSwitchToAttendant && (
          <div className="pt-2 text-center">
            <button
              onClick={onSwitchToAttendant}
              className="text-xs text-blue-700 hover:underline font-semibold cursor-pointer"
            >
              → Test Forecourt Attendant QR Scanner with this pass
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
