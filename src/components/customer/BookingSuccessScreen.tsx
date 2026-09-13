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
    <div className="space-y-6 pb-28 max-w-lg mx-auto px-4 pt-6">
      {/* Top Confirmation */}
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto shadow-xs">
          <Check className="w-6 h-6" />
        </div>
        <span className="text-xs uppercase font-bold tracking-wider text-emerald-700 block">
          Booking Confirmed
        </span>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Your Fuel Slot is Reserved</h1>
        <p className="text-xs text-slate-500 max-w-xs mx-auto">
          Please arrive at the express lane during your scheduled slot window.
        </p>
      </div>

      {/* Digital Boarding Pass */}
      <QRCodeTicket booking={booking} />

      {/* Action Buttons */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={() => {
              window.open(`https://maps.google.com/?q=${encodeURIComponent(booking.pumpAddress)}`, '_blank');
            }}
            className="p-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 shadow-xs cursor-pointer"
          >
            <Navigation className="w-4 h-4 text-blue-600" />
            <span>Get Directions</span>
          </button>

          <button
            onClick={() => {
              alert(`Calendar reminder set for ${booking.timeSlot} on ${booking.date}`);
            }}
            className="p-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 shadow-xs cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-slate-500" />
            <span>Add Reminder</span>
          </button>
        </div>

        <Button
          fullWidth
          size="lg"
          onClick={() => onViewBookingDetails(booking.id)}
          rightIcon={<ArrowRight className="w-4 h-4" />}
        >
          View Booking Details & Receipt
        </Button>

        {onSwitchToAttendant && (
          <div className="pt-2 text-center">
            <button
              onClick={onSwitchToAttendant}
              className="text-xs text-blue-700 hover:underline font-semibold cursor-pointer"
            >
              → Test Attendant Scanner with this pass
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
