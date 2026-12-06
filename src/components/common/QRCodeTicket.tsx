import React from 'react';
import QRCode from 'qrcode';
import { Fuel, MapPin, Clock, Calendar, ShieldCheck, Copy, Check } from 'lucide-react';
import { Booking } from '../../types';
import { StatusBadge } from './StatusBadge';

interface QRCodeTicketProps {
  booking: Booking;
  onPrint?: () => void;
}

export const QRCodeTicket: React.FC<QRCodeTicketProps> = ({ booking, onPrint: _onPrint }) => {
  const [copied, setCopied] = React.useState(false);
  const [qrDataUrl, setQrDataUrl] = React.useState<string>('');

  const isPaidAndIssued = booking.paymentStatus === 'PAID' && !!booking.qrPayload;

  React.useEffect(() => {
    if (!isPaidAndIssued) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(booking.qrPayload, {
      width: 240,
      margin: 1,
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error('Failed to generate real QR code', err));
  }, [booking.qrPayload, isPaidAndIssued]);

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
    <div className="ticket-pass w-full bg-white border border-slate-200 rounded-2xl shadow-md overflow-hidden text-slate-800">
      {/* Ticket Header */}
      <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-2xs">
            <Fuel className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900 leading-none flex items-center gap-1.5">
              <span>FuelSlot Express Pass</span>
              <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200 font-semibold">
                {booking.slotBay || 'Express Bay'}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Forecourt Priority Refueling Token</div>
          </div>
        </div>
        <StatusBadge status={booking.bookingStatus} size="sm" />
      </div>

      {/* Ticket Main Body: Responsive horizontal split on desktop, stacked on mobile */}
      <div className="flex flex-col md:flex-row items-stretch">
        {/* Left Portion: Station & Slot Details */}
        <div className="flex-1 p-6 space-y-4">
          {/* Designated Station */}
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
              Designated Station
            </span>
            <h3 className="text-lg font-bold text-slate-900 mt-0.5">{booking.pumpName}</h3>
            <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span className="truncate">{booking.pumpAddress}</span>
            </p>
          </div>

          {/* Slot Grid Details */}
          <div className="grid grid-cols-2 gap-3.5 bg-slate-50 p-4 rounded-xl border border-slate-100 text-xs">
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
              <span className={`text-[11px] font-bold mt-0.5 inline-block px-2.5 py-0.5 rounded ${fuelStyle.bg} ${fuelStyle.text} border ${fuelStyle.border}`}>
                {fuelStyle.label}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">Prepaid Escrow</span>
              <p className="font-bold text-slate-900 mt-0.5 font-mono-nums text-base">₹{booking.estimatedAmount}.00</p>
            </div>
          </div>

          {/* Vehicle & Customer row */}
          <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
            <div>
              <span className="text-slate-400">Driver: </span>
              <span className="text-slate-900 font-semibold">{booking.customerName}</span>
            </div>
            <div>
              <span className="text-slate-400">Vehicle: </span>
              <span className="text-slate-900 font-mono-nums font-bold uppercase">{booking.vehicleNumber}</span>
            </div>
          </div>
        </div>

        {/* Desktop Vertical Perforation / Mobile Horizontal Perforation */}
        <div className="hidden md:flex flex-col items-center justify-between py-3">
          <div className="w-5 h-5 rounded-full bg-slate-50 border border-slate-200 -mt-2 -ml-2.5" />
          <div className="w-0.5 h-full border-r-2 border-dashed border-slate-200" />
          <div className="w-5 h-5 rounded-full bg-slate-50 border border-slate-200 -mb-2 -ml-2.5" />
        </div>

        {/* Mobile Perforation Divider */}
        <div className="md:hidden relative py-1">
          <div className="ticket-divider" />
          <div className="ticket-notch-left" />
          <div className="ticket-notch-right" />
        </div>

        {/* Right Portion: QR Code & Security Pass ID */}
        <div className="md:w-72 p-6 flex flex-col items-center justify-center text-center space-y-3 bg-slate-50/40 md:bg-white shrink-0">
          {/* Dynamic Scannable QR Code (rendered ONLY after confirmed payment) */}
          <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-sm flex items-center justify-center">
            {!isPaidAndIssued ? (
              <div className="w-40 h-40 bg-amber-50 rounded-lg flex flex-col items-center justify-center p-3 text-center text-xs text-amber-800 border border-amber-200">
                <span className="font-bold">Payment Pending</span>
                <span className="text-[11px] mt-1">QR pass issues automatically upon payment capture.</span>
              </div>
            ) : qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Real QR Pass for ${booking.id}`}
                className="w-40 h-40 object-contain rounded-lg shadow-2xs"
              />
            ) : (
              <div className="w-40 h-40 bg-slate-100 animate-pulse rounded-lg flex items-center justify-center text-xs text-slate-400 font-mono">
                Generating QR...
              </div>
            )}
          </div>

          {/* Booking ID */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Pass ID:</span>
            <button
              onClick={copyBookingId}
              className="flex items-center gap-1.5 font-mono-nums font-bold text-xs text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-2.5 py-1 rounded transition-colors cursor-pointer"
            >
              <span>{booking.id}</span>
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
            </button>
          </div>

          <p className="text-[11px] text-slate-500 leading-tight">
            Present this QR pass to the attendant at {booking.slotBay || 'Assigned Express Bay'}.
          </p>

          <div className="flex items-center gap-1 text-[10px] text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Encrypted 256-bit single-use token</span>
          </div>
        </div>
      </div>
    </div>
  );
};
