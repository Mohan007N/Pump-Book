import React from 'react';
import { ArrowLeft, Flashlight, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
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

      const bookings = storageService.getBookings();
      const match = bookings.find(b => b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'ARRIVING') || bookings[0];
      setScannedBooking(match);
      setScanStatus('valid');
    }, 800);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900 flex flex-col justify-between max-w-lg mx-auto text-white">
      {/* Top Header */}
      <div className="p-4 flex items-center justify-between z-20 bg-slate-900/90 border-b border-slate-800">
        <button
          onClick={onBack}
          className="p-2 rounded-lg bg-slate-800 text-white hover:bg-slate-700 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="text-center">
          <h2 className="text-sm font-bold text-white">Forecourt Pass Scanner</h2>
          <p className="text-[11px] text-slate-400">Bay 1 Dispenser Camera</p>
        </div>

        <button
          onClick={() => setTorchOn(!torchOn)}
          className={`p-2 rounded-lg border transition-colors cursor-pointer ${
            torchOn ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-slate-800 text-white border-slate-700'
          }`}
          title="Toggle Torch"
        >
          <Flashlight className="w-5 h-5" />
        </button>
      </div>

      {/* Camera Viewport */}
      <div className="relative flex-1 flex items-center justify-center p-6 bg-slate-950">
        {scanStatus === 'scanning' || scanStatus === 'verifying' ? (
          <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center">
            {/* White Target Corners */}
            <div className="scanner-corner scanner-tl" />
            <div className="scanner-corner scanner-tr" />
            <div className="scanner-corner scanner-bl" />
            <div className="scanner-corner scanner-br" />

            {/* Subtle blue scanning line */}
            {scanStatus === 'scanning' && <div className="scanner-laser" />}

            {scanStatus === 'verifying' && (
              <div className="bg-white/95 text-slate-900 p-4 rounded-xl shadow-lg flex flex-col items-center gap-2">
                <Loader2 className="w-7 h-7 text-blue-600 animate-spin" />
                <span className="text-xs font-bold">Verifying Booking Pass...</span>
              </div>
            )}

            <div className="absolute -bottom-10 text-center w-full">
              <span className="text-xs text-slate-300 bg-slate-800/90 px-3 py-1 rounded-full border border-slate-700">
                Align QR pass within the frame
              </span>
            </div>
          </div>
        ) : scanStatus === 'valid' && scannedBooking ? (
          /* Valid State */
          <div className="w-full bg-white text-slate-900 rounded-2xl p-5 shadow-2xl space-y-4 animate-in zoom-in-95 z-20">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <span className="text-[11px] uppercase font-bold text-emerald-700 tracking-wider block">
                  ✓ Booking Verified
                </span>
                <h3 className="text-base font-bold text-slate-900">{scannedBooking.pumpName}</h3>
                <p className="text-xs text-slate-500 font-mono-nums">ID: {scannedBooking.id}</p>
              </div>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Customer:</span>
                <strong className="text-slate-900">{scannedBooking.customerName} ({scannedBooking.vehicleNumber})</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Time Slot:</span>
                <strong className="text-blue-700 font-mono-nums">{scannedBooking.timeSlot}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Fuel & Rate:</span>
                <strong className="text-slate-900 capitalize">{scannedBooking.fuelType} (₹{scannedBooking.fuelRate}/L)</strong>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 font-bold">
                <span className="text-slate-700">Prepaid Amount:</span>
                <strong className="text-slate-900 text-sm font-mono-nums">₹{scannedBooking.estimatedAmount}</strong>
              </div>
            </div>

            <Button
              size="lg"
              fullWidth
              variant="primary"
              onClick={() => onBookingVerified(scannedBooking)}
            >
              Start Fueling (Bay 1 Dispenser)
            </Button>
          </div>
        ) : (
          /* Invalid State */
          <div className="w-full bg-white text-slate-900 rounded-2xl p-5 shadow-2xl space-y-4 animate-in zoom-in-95 z-20 text-center">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto border border-red-200">
              <XCircle className="w-7 h-7" />
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900">
                {scanStatus === 'wrong_pump' ? 'Wrong Station Pass' : 'Pass Already Used / Expired'}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {scanStatus === 'wrong_pump'
                  ? 'This booking was reserved for Bharat Petroleum — Adyar, not HP Anna Nagar.'
                  : 'This booking pass has already been dispensed or has expired.'}
              </p>
            </div>

            <Button
              size="sm"
              variant="outline"
              fullWidth
              onClick={() => setScanStatus('scanning')}
            >
              Scan Another Pass
            </Button>
          </div>
        )}
      </div>

      {/* Simulator Buttons */}
      <div className="p-4 bg-slate-900 border-t border-slate-800 space-y-2 z-20 text-center">
        <span className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider block">
          Simulation Triggers
        </span>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <button
            onClick={() => simulateScan('valid')}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium cursor-pointer"
          >
            Simulate Valid
          </button>
          <button
            onClick={() => simulateScan('wrong_pump')}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium cursor-pointer"
          >
            Wrong Station
          </button>
          <button
            onClick={() => simulateScan('already_used')}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium cursor-pointer"
          >
            Already Used
          </button>
        </div>
      </div>
    </div>
  );
};
