import React from 'react';
import { Fuel, MapPin, Clock, Calendar, ShieldCheck, Copy, Check, Share2, Printer } from 'lucide-react';
import { Booking } from '../../types';
import { StatusBadge } from './StatusBadge';

interface QRCodeTicketProps {
  booking: Booking;
  onPrint?: () => void;
}

export const QRCodeTicket: React.FC<QRCodeTicketProps> = ({ booking, onPrint }) => {
  const [copied, setCopied] = React.useState(false);

  const copyBookingId = () => {
    navigator.clipboard.writeText(booking.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getFuelColor = (type: string) => {
    switch (type) {
      case 'petrol':
        return { text: 'text-sky-400', bg: 'bg-sky-500/10', border: 'border-sky-500/30', label: 'Petrol (MS)' };
      case 'diesel':
        return { text: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/30', label: 'Diesel (HSD)' };
      case 'premium':
        return { text: 'text-amber-400', bg: 'bg-amber-500/10', border: 'border-amber-500/30', label: 'XP95 Premium' };
      default:
        return { text: 'text-purple-400', bg: 'bg-purple-500/10', border: 'border-purple-500/30', label: 'CNG' };
    }
  };

  const fuelStyle = getFuelColor(booking.fuelType);

  return (
    <div className="ticket-pass bg-slate-900 border border-slate-700/70 rounded-2xl overflow-hidden shadow-2xl transition-all max-w-md mx-auto">
      {/* Top Header Bar */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 p-4 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-500/40 flex items-center justify-center text-sky-400">
            <Fuel className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs tracking-wider font-bold text-sky-400 uppercase">FuelSlot Express Pass</div>
            <div className="text-[11px] text-slate-400">Digital Forecourt Token</div>
          </div>
        </div>
        <StatusBadge status={booking.bookingStatus} size="sm" />
      </div>

      {/* Main Body */}
      <div className="p-5 space-y-4">
        {/* Pump Details */}
        <div>
          <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Designated Station</span>
          <h3 className="text-lg font-bold text-white mt-0.5">{booking.pumpName}</h3>
          <p className="text-xs text-slate-400 flex items-center gap-1 mt-1">
            <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-500" />
            <span className="truncate">{booking.pumpAddress}</span>
          </p>
        </div>

        {/* Slot Grid Details */}
        <div className="grid grid-cols-2 gap-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 flex items-center gap-1 font-semibold">
              <Calendar className="w-3 h-3" /> Date
            </span>
            <p className="text-sm font-semibold text-slate-200 mt-0.5">{booking.date}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 flex items-center gap-1 font-semibold">
              <Clock className="w-3 h-3" /> Time Window
            </span>
            <p className="text-sm font-semibold text-amber-400 mt-0.5 font-mono-nums">{booking.timeSlot}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Fuel Product</span>
            <p className={`text-xs font-bold mt-0.5 inline-block px-2 py-0.5 rounded ${fuelStyle.bg} ${fuelStyle.text} border ${fuelStyle.border}`}>
              {fuelStyle.label}
            </p>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Prepaid Value</span>
            <p className="text-sm font-bold text-white mt-0.5 font-mono-nums">₹{booking.estimatedAmount}</p>
          </div>
        </div>

        {/* Customer & Vehicle info */}
        <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
          <div>
            <span className="text-slate-500">Customer: </span>
            <span className="text-slate-300 font-medium">{booking.customerName}</span>
          </div>
          <div>
            <span className="text-slate-500">Vehicle: </span>
            <span className="text-slate-200 font-mono-nums font-semibold uppercase">{booking.vehicleNumber}</span>
          </div>
        </div>
      </div>

      {/* Ticket Perforation Notch */}
      <div className="relative py-2">
        <div className="ticket-divider" />
        <div className="ticket-notch-left" />
        <div className="ticket-notch-right" />
      </div>

      {/* QR Section */}
      <div className="p-5 pt-2 flex flex-col items-center text-center">
        {/* QR Code Container */}
        <div className="p-3 bg-white rounded-xl shadow-lg border-2 border-slate-700/50 mb-3 relative group">
          <svg
            className="w-48 h-48"
            viewBox="0 0 160 160"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Corner Markers */}
            <rect x="10" y="10" width="40" height="40" rx="6" fill="#0F172A" />
            <rect x="18" y="18" width="24" height="24" rx="3" fill="#FFFFFF" />
            <rect x="23" y="23" width="14" height="14" rx="2" fill="#0F172A" />

            <rect x="110" y="10" width="40" height="40" rx="6" fill="#0F172A" />
            <rect x="118" y="18" width="24" height="24" rx="3" fill="#FFFFFF" />
            <rect x="123" y="23" width="14" height="14" rx="2" fill="#0F172A" />

            <rect x="10" y="110" width="40" height="40" rx="6" fill="#0F172A" />
            <rect x="18" y="118" width="24" height="24" rx="3" fill="#FFFFFF" />
            <rect x="23" y="123" width="14" height="14" rx="2" fill="#0F172A" />

            {/* Matrix Data Points (Crisp geometric pattern) */}
            <rect x="60" y="15" width="8" height="8" rx="1.5" fill="#0284C7" />
            <rect x="75" y="15" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="90" y="15" width="8" height="8" rx="1.5" fill="#0F172A" />
            
            <rect x="60" y="30" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="75" y="30" width="8" height="8" rx="1.5" fill="#0284C7" />
            <rect x="90" y="30" width="8" height="8" rx="1.5" fill="#0F172A" />

            <rect x="15" y="60" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="30" y="60" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="45" y="60" width="8" height="8" rx="1.5" fill="#0284C7" />
            <rect x="60" y="60" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="75" y="60" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="90" y="60" width="8" height="8" rx="1.5" fill="#0284C7" />
            <rect x="105" y="60" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="120" y="60" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="135" y="60" width="8" height="8" rx="1.5" fill="#0F172A" />

            <rect x="60" y="75" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="75" y="75" width="8" height="8" rx="1.5" fill="#0284C7" />
            <rect x="90" y="75" width="8" height="8" rx="1.5" fill="#0F172A" />

            <rect x="15" y="90" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="30" y="90" width="8" height="8" rx="1.5" fill="#0284C7" />
            <rect x="45" y="90" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="60" y="90" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="75" y="90" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="90" y="90" width="8" height="8" rx="1.5" fill="#0284C7" />
            <rect x="105" y="90" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="120" y="90" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="135" y="90" width="8" height="8" rx="1.5" fill="#0F172A" />

            <rect x="60" y="105" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="75" y="105" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="90" y="105" width="8" height="8" rx="1.5" fill="#0284C7" />

            <rect x="60" y="120" width="8" height="8" rx="1.5" fill="#0284C7" />
            <rect x="75" y="120" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="90" y="120" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="105" y="120" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="120" y="120" width="8" height="8" rx="1.5" fill="#0284C7" />
            <rect x="135" y="120" width="8" height="8" rx="1.5" fill="#0F172A" />

            <rect x="60" y="135" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="75" y="135" width="8" height="8" rx="1.5" fill="#0284C7" />
            <rect x="90" y="135" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="105" y="135" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="120" y="135" width="8" height="8" rx="1.5" fill="#0F172A" />
            <rect x="135" y="135" width="8" height="8" rx="1.5" fill="#0284C7" />

            {/* Central Brand Badge */}
            <circle cx="80" cy="80" r="14" fill="#0B1120" stroke="#0284C7" strokeWidth="2" />
            <path d="M76 76H84V84H76V76Z" fill="#38BDF8" />
          </svg>
        </div>

        {/* Booking ID with Copy */}
        <div className="flex items-center gap-2 mb-2">
          <span className="text-xs text-slate-400 font-medium">Booking ID:</span>
          <button
            onClick={copyBookingId}
            className="flex items-center gap-1.5 font-mono-nums font-bold text-sm text-sky-400 bg-sky-950/40 border border-sky-800/40 px-2.5 py-0.5 rounded hover:bg-sky-900/50 transition-colors"
          >
            {booking.id}
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-400" />}
          </button>
        </div>

        {/* Instructions & Security Note */}
        <p className="text-xs text-slate-300 font-medium">
          Show this QR code to the forecourt attendant when you arrive at the express lane.
        </p>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-2 bg-slate-950/40 px-3 py-1.5 rounded-lg border border-slate-800/50">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Security Token: Single-use verified digital booking pass.</span>
        </div>

        {/* Pass Action Buttons */}
        <div className="flex items-center justify-center gap-2 mt-4 pt-2 border-t border-slate-800 w-full no-print">
          <button
            onClick={() => {
              if (navigator.share) {
                navigator.share({
                  title: `FuelSlot Pass - ${booking.id}`,
                  text: `My fuel booking at ${booking.pumpName} for ${booking.timeSlot}`,
                  url: window.location.href,
                }).catch(() => {});
              } else {
                copyBookingId();
              }
            }}
            className="touch-target px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 flex items-center gap-1.5 border border-slate-700/60"
          >
            <Share2 className="w-3.5 h-3.5" /> Share Pass
          </button>

          <button
            onClick={() => {
              if (onPrint) {
                onPrint();
              } else {
                window.print();
              }
            }}
            className="touch-target px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 flex items-center gap-1.5 border border-slate-700/60"
          >
            <Printer className="w-3.5 h-3.5" /> Print / Save PDF
          </button>
        </div>
      </div>
    </div>
  );
};
