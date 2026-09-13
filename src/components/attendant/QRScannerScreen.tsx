import React from 'react';
import { ArrowLeft, Flashlight, SwitchCamera, CheckCircle2, XCircle, AlertTriangle, ShieldAlert, Fuel, Loader2 } from 'lucide-react';
import { Booking } from '../../types';
import { storageService } from '../../services/storage';
import { Button } from '../common/Button';

interface QRScannerScreenProps {
  onBack: () => void;
  onBookingVerified: (booking: Booking) => void;
}

type ScanStatus = 'scanning' | 'verifying' | 'valid' | 'wrong_pump' | 'already_used' | 'expired';

export const QRScannerScreen: React.FC<QRScannerScreenProps> = ({
  onBack,
  onBookingVerified,
}) => {
  const [torchOn, setTorchOn] = React.useState(false);
  const [scanStatus, setScanStatus] = React.useState<ScanStatus>('scanning');
  const [scannedBooking, setScannedBooking] = React.useState<Booking | null>(null);

  const simulateScan = (type: 'valid' | 'wrong_pump' | 'already_used') => {
    setScanStatus('verifying');

    setTimeout(() => {
      if (type === 'wrong_pump') {
        setScanStatus('wrong_pump');
        return;
      }

      if (type === 'already_used') {
        setScanStatus('already_used');
        return;
      }

      // Valid: Pick an upcoming or first booking
      const bookings = storageService.getBookings();
      const match = bookings.find(b => b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'ARRIVING') || bookings[0];
      setScannedBooking(match);
      setScanStatus('valid');
    }, 900);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col justify-between max-w-lg mx-auto">
      {/* Top Header */}
      <div className="p-4 flex items-center justify-between z-20 bg-gradient-to-b from-slate-950 to-transparent">
        <button
          onClick={onBack}
          className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-700 text-white touch-target"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="text-center">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider">Forecourt Scanner</h2>
          <p className="text-[11px] text-slate-400">Bay 1 & 2 Express Lane</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setTorchOn(!torchOn)}
            className={`p-2.5 rounded-xl border transition-colors touch-target ${
              torchOn ? 'bg-amber-500 text-slate-950 border-amber-400' : 'bg-slate-900/80 text-white border-slate-700'
            }`}
            title="Toggle Flashlight"
          >
            <Flashlight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Camera Viewport Area */}
      <div className="relative flex-1 flex items-center justify-center p-6 overflow-hidden">
        {/* Simulated Camera Grain Backdrop */}
        <div
          className={`absolute inset-0 bg-slate-900 transition-opacity duration-300 ${
            torchOn ? 'opacity-90 bg-slate-800' : 'opacity-70'
          }`}
          style={{
            backgroundImage: 'radial-gradient(#1E293B 1px, transparent 1px)',
            backgroundSize: '16px 16px',
          }}
        />

        {/* Viewfinder Target Frame */}
        {scanStatus === 'scanning' || scanStatus === 'verifying' ? (
          <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center">
            {/* Corner Brackets */}
            <div className="scanner-corner scanner-tl" />
            <div className="scanner-corner scanner-tr" />
            <div className="scanner-corner scanner-bl" />
            <div className="scanner-corner scanner-br" />

            {/* Laser Line */}
            {scanStatus === 'scanning' && <div className="scanner-laser" />}

            {/* Verifying Spinner */}
            {scanStatus === 'verifying' && (
              <div className="bg-slate-950/80 p-4 rounded-2xl border border-sky-500/40 flex flex-col items-center gap-2">
                <Loader2 className="w-8 h-8 text-sky-400 animate-spin" />
                <span className="text-xs font-bold text-white">Validating Pass Hash...</span>
              </div>
            )}

            <div className="absolute -bottom-8 text-center w-full">
              <span className="text-xs text-slate-300 bg-slate-900/80 px-3 py-1 rounded-full border border-slate-700">
                Align customer's QR pass inside box
              </span>
            </div>
          </div>
        ) : scanStatus === 'valid' && scannedBooking ? (
          /* VALID SCAN RESULT OVERLAY */
          <div className="w-full bg-slate-900 border-2 border-emerald-500 rounded-2xl p-5 shadow-2xl space-y-4 animate-in zoom-in-95 z-20">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider">
                  ✓ Booking Verified & Active
                </span>
                <h3 className="text-base font-bold text-white">{scannedBooking.pumpName}</h3>
                <p className="text-xs text-slate-400 font-mono-nums">Token: {scannedBooking.id}</p>
              </div>
            </div>

            <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Customer</span>
                <strong className="text-white">{scannedBooking.customerName} ({scannedBooking.vehicleNumber})</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Slot Window</span>
                <strong className="text-amber-400 font-mono-nums">{scannedBooking.timeSlot}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Fuel & Rate</span>
                <strong className="text-sky-400 capitalize">{scannedBooking.fuelType} (₹{scannedBooking.fuelRate}/L)</strong>
              </div>
              <div className="flex justify-between border-t border-slate-800 pt-1.5 font-bold">
                <span className="text-slate-300">Prepaid Amount</span>
                <strong className="text-emerald-400 text-sm font-mono-nums">₹{scannedBooking.estimatedAmount}</strong>
              </div>
            </div>

            <Button
              size="lg"
              fullWidth
              variant="success"
              onClick={() => onBookingVerified(scannedBooking)}
            >
              Start Fueling (Bay 1 Dispenser)
            </Button>
          </div>
        ) : (
          /* INVALID SCAN RESULT OVERLAY */
          <div className="w-full bg-slate-900 border-2 border-red-500/80 rounded-2xl p-5 shadow-2xl space-y-3 animate-in zoom-in-95 z-20 text-center">
            <div className="w-12 h-12 rounded-full bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-400 mx-auto">
              <XCircle className="w-7 h-7" />
            </div>

            <div>
              <h3 className="text-base font-bold text-white">
                {scanStatus === 'wrong_pump' ? 'Wrong Station Pass' : 'Pass Already Used / Expired'}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {scanStatus === 'wrong_pump'
                  ? 'This QR code was reserved for Bharat Petroleum — Adyar, not HP Anna Nagar.'
                  : 'This booking pass has already been fulfilled or expired.'}
              </p>
            </div>

            <Button
              size="sm"
              variant="outline"
              fullWidth
              onClick={() => setScanStatus('scanning')}
            >
              Scan Another QR Code
            </Button>
          </div>
        )}
      </div>

      {/* Bottom Testing Simulator Controls */}
      <div className="p-4 bg-slate-950/95 border-t border-slate-800 space-y-2 z-20">
        <div className="text-[11px] text-slate-400 font-bold uppercase tracking-wider text-center">
          Prototype Simulation Triggers
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={() => simulateScan('valid')}
            className="p-2 rounded-xl bg-emerald-950/40 hover:bg-emerald-950/70 border border-emerald-500/40 text-[11px] text-emerald-300 font-bold"
          >
            Simulate Valid
          </button>
          <button
            onClick={() => simulateScan('wrong_pump')}
            className="p-2 rounded-xl bg-amber-950/40 hover:bg-amber-950/70 border border-amber-500/40 text-[11px] text-amber-300 font-bold"
          >
            Simulate Wrong Pump
          </button>
          <button
            onClick={() => simulateScan('already_used')}
            className="p-2 rounded-xl bg-red-950/40 hover:bg-red-950/70 border border-red-500/40 text-[11px] text-red-300 font-bold"
          >
            Simulate Expired
          </button>
        </div>
      </div>
    </div>
  );
};
