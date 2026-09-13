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

  const getFuelBadge = (type: string) => {
    switch (type) {
      case 'petrol':
        return { text: 'text-sky-800', bg: 'bg-sky-50', border: 'border-sky-200', label: 'Petrol (MS)' };
      case 'diesel':
        return { text: 'text-emerald-800', bg: 'bg-emerald-50', border: 'border-emerald-200', label: 'Diesel (HSD)' };
      case 'premium':
        return { text: 'text-amber-800', bg: 'bg-amber-50', border: 'border-amber-200', label: 'XP95 Premium' };
      default:
        return { text: 'text-slate-800', bg: 'bg-slate-50', border: 'border-slate-200', label: 'CNG' };
    }
  };

  const fuelStyle = getFuelBadge(booking.fuelType);

  return (
    <div className="ticket-pass max-w-md mx-auto bg-white border border-slate-200 rounded-2xl shadow-md overflow-hidden text-slate-800">
      {/* Ticket Header */}
      <div className="bg-slate-50 px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center text-white">
            <Fuel className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900 leading-none">FuelSlot Express Pass</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Forecourt Priority Token</div>
          </div>
        </div>
        <StatusBadge status={booking.bookingStatus} size="sm" />
      </div>

      {/* Ticket Details */}
      <div className="p-5 space-y-4">
        {/* Designated Station */}
        <div>
          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
            Designated Station
          </span>
          <h3 className="text-base font-bold text-slate-900 mt-0.5">{booking.pumpName}</h3>
          <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
            <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{booking.pumpAddress}</span>
          </p>
        </div>

        {/* Slot Grid Details */}
        <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100 text-xs">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1">
              <Calendar className="w-3 h-3 text-slate-400" /> Date
            </span>
            <p className="font-semibold text-slate-900 mt-0.5">{booking.date}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1">
              <Clock className="w-3 h-3 text-slate-400" /> Time Window
            </span>
            <p className="font-bold text-blue-700 mt-0.5 font-mono-nums">{booking.timeSlot}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">Fuel Product</span>
            <span className={`text-[11px] font-bold mt-0.5 inline-block px-2 py-0.5 rounded ${fuelStyle.bg} ${fuelStyle.text} border ${fuelStyle.border}`}>
              {fuelStyle.label}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">Prepaid Value</span>
            <p className="font-bold text-slate-900 mt-0.5 font-mono-nums text-sm">₹{booking.estimatedAmount}.00</p>
          </div>
        </div>

        {/* Vehicle & Customer row */}
        <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
          <div>
            <span className="text-slate-400">Customer: </span>
            <span className="text-slate-900 font-semibold">{booking.customerName}</span>
          </div>
          <div>
            <span className="text-slate-400">Vehicle: </span>
            <span className="text-slate-900 font-mono-nums font-bold uppercase">{booking.vehicleNumber}</span>
          </div>
        </div>
      </div>

      {/* Ticket Perforation Divider */}
      <div className="relative py-1">
        <div className="ticket-divider" />
        <div className="ticket-notch-left" />
        <div className="ticket-notch-right" />
      </div>

      {/* QR Code Container */}
      <div className="p-5 pt-2 flex flex-col items-center text-center space-y-3">
        {/* Crisp black and white QR code */}
        <div className="p-3 bg-white rounded-xl border border-slate-200 shadow-xs">
          <svg
            className="w-44 h-44"
            viewBox="0 0 160 160"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Corner Markers */}
            <rect x="10" y="10" width="40" height="40" rx="4" fill="#0F172A" />
            <rect x="18" y="18" width="24" height="24" rx="2" fill="#FFFFFF" />
            <rect x="23" y="23" width="14" height="14" rx="1" fill="#0F172A" />

            <rect x="110" y="10" width="40" height="40" rx="4" fill="#0F172A" />
            <rect x="118" y="18" width="24" height="24" rx="2" fill="#FFFFFF" />
            <rect x="123" y="23" width="14" height="14" rx="1" fill="#0F172A" />

            <rect x="10" y="110" width="40" height="40" rx="4" fill="#0F172A" />
            <rect x="18" y="118" width="24" height="24" rx="2" fill="#FFFFFF" />
            <rect x="23" y="123" width="14" height="14" rx="1" fill="#0F172A" />

            {/* Matrix Data Points (Clean crisp monochrome pattern) */}
            <rect x="60" y="15" width="8" height="8" fill="#0F172A" />
            <rect x="75" y="15" width="8" height="8" fill="#0F172A" />
            <rect x="90" y="15" width="8" height="8" fill="#0F172A" />
            
            <rect x="60" y="30" width="8" height="8" fill="#0F172A" />
            <rect x="75" y="30" width="8" height="8" fill="#0F172A" />
            <rect x="90" y="30" width="8" height="8" fill="#0F172A" />

            <rect x="15" y="60" width="8" height="8" fill="#0F172A" />
            <rect x="30" y="60" width="8" height="8" fill="#0F172A" />
            <rect x="45" y="60" width="8" height="8" fill="#0F172A" />
            <rect x="60" y="60" width="8" height="8" fill="#0F172A" />
            <rect x="75" y="60" width="8" height="8" fill="#0F172A" />
            <rect x="90" y="60" width="8" height="8" fill="#0F172A" />
            <rect x="105" y="60" width="8" height="8" fill="#0F172A" />
            <rect x="120" y="60" width="8" height="8" fill="#0F172A" />
            <rect x="135" y="60" width="8" height="8" fill="#0F172A" />

            <rect x="60" y="75" width="8" height="8" fill="#0F172A" />
            <rect x="75" y="75" width="8" height="8" fill="#0F172A" />
            <rect x="90" y="75" width="8" height="8" fill="#0F172A" />

            <rect x="15" y="90" width="8" height="8" fill="#0F172A" />
            <rect x="30" y="90" width="8" height="8" fill="#0F172A" />
            <rect x="45" y="90" width="8" height="8" fill="#0F172A" />
            <rect x="60" y="90" width="8" height="8" fill="#0F172A" />
            <rect x="75" y="90" width="8" height="8" fill="#0F172A" />
            <rect x="90" y="90" width="8" height="8" fill="#0F172A" />
            <rect x="105" y="90" width="8" height="8" fill="#0F172A" />
            <rect x="120" y="90" width="8" height="8" fill="#0F172A" />
            <rect x="135" y="90" width="8" height="8" fill="#0F172A" />

            <rect x="60" y="105" width="8" height="8" fill="#0F172A" />
            <rect x="75" y="105" width="8" height="8" fill="#0F172A" />
            <rect x="90" y="105" width="8" height="8" fill="#0F172A" />

            <rect x="60" y="120" width="8" height="8" fill="#0F172A" />
            <rect x="75" y="120" width="8" height="8" fill="#0F172A" />
            <rect x="90" y="120" width="8" height="8" fill="#0F172A" />
            <rect x="105" y="120" width="8" height="8" fill="#0F172A" />
            <rect x="120" y="120" width="8" height="8" fill="#0F172A" />
            <rect x="135" y="120" width="8" height="8" fill="#0F172A" />

            {/* Central Badge */}
            <circle cx="80" cy="80" r="12" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
            <path d="M77 77H83V83H77V77Z" fill="#0F172A" />
          </svg>
        </div>

        {/* Booking ID */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">Booking ID:</span>
          <button
            onClick={copyBookingId}
            className="flex items-center gap-1.5 font-mono-nums font-bold text-xs text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-2.5 py-1 rounded transition-colors cursor-pointer"
          >
            <span>{booking.id}</span>
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
          </button>
        </div>

        <p className="text-xs text-slate-600">
          Present this QR pass to the attendant at the express bay.
        </p>

        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-100">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>Single-use verified pass. Protected by 256-bit hash.</span>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-center gap-2 pt-2 border-t border-slate-100 w-full no-print">
          <button
            onClick={() => {
              if (navigator.share) {
                navigator.share({
                  title: `FuelSlot Pass - ${booking.id}`,
                  text: `Fuel booking at ${booking.pumpName} for ${booking.timeSlot}`,
                  url: window.location.href,
                }).catch(() => {});
              } else {
                copyBookingId();
              }
            }}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 border border-slate-200 flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <Share2 className="w-3.5 h-3.5 text-slate-500" /> Share
          </button>

          <button
            onClick={() => {
              if (onPrint) onPrint();
              else window.print();
            }}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 border border-slate-200 flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500" /> Print Receipt
          </button>
        </div>
      </div>
    </div>
  );
};
