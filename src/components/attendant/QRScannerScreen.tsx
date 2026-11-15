import React from 'react';
import { ArrowLeft, Flashlight, CheckCircle2, XCircle, Loader2, Keyboard, ShieldCheck } from 'lucide-react';
import { Booking } from '../../types';
import { storageService } from '../../services/storage';
import { api } from '../../services/api';
import { Button } from '../common/Button';

interface QRScannerScreenProps {
  onBack: () => void;
  onBookingVerified: (booking: Booking) => void;
  currentStationId?: string;
  currentStationName?: string;
}

type ScanStatus = 'scanning' | 'verifying' | 'valid' | 'wrong_pump' | 'already_used' | 'expired' | 'not_found';

export const QRScannerScreen: React.FC<QRScannerScreenProps> = ({
  onBack,
  onBookingVerified,
  currentStationId = 'pump-hp-annanagar',
  currentStationName = 'HP Fuel Station — Anna Nagar',
}) => {
  const [torchOn, setTorchOn] = React.useState(false);
  const [scanStatus, setScanStatus] = React.useState<ScanStatus>('scanning');
  const [statusMessage, setStatusMessage] = React.useState<string>('');
  const [scannedBooking, setScannedBooking] = React.useState<Booking | null>(null);
  const [manualCode, setManualCode] = React.useState('');
  const [showManualInput, setShowManualInput] = React.useState(false);
  const [isStartingFueling, setIsStartingFueling] = React.useState(false);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  // Initialize camera stream and auto-detect QR barcodes
  React.useEffect(() => {
    let active = true;
    let detectionInterval: any = null;

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      })
        .then((stream) => {
          if (!active) {
            stream.getTracks().forEach(track => track.stop());
            return;
          }
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});

            // Auto-detect QR codes from live camera feed
            if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
              try {
                const detector = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
                detectionInterval = setInterval(async () => {
                  if (!active || !videoRef.current || videoRef.current.readyState < 2) return;
                  try {
                    const barcodes = await detector.detect(videoRef.current);
                    if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
                      handleVerifyCode(barcodes[0].rawValue);
                    }
                  } catch {
                    // Frame detection skip
                  }
                }, 400);
              } catch {
                // BarcodeDetector format not supported
              }
            }
          }
        })
        .catch(() => {
          // Camera permission denied or not available; fallback to manual entry
        });
    }

    return () => {
      active = false;
      if (detectionInterval) clearInterval(detectionInterval);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  const handleToggleTorch = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (track && 'applyConstraints' in track) {
      try {
        const nextState = !torchOn;
        await (track as any).applyConstraints({
          advanced: [{ torch: nextState }]
        });
        setTorchOn(nextState);
      } catch {
        setTorchOn(!torchOn);
      }
    } else {
      setTorchOn(!torchOn);
    }
  };

  // Authoritative QR Verification via Backend Endpoint
  const handleVerifyCode = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) return;

    setScanStatus('verifying');
    setStatusMessage('');

    try {
      // 1. Check against backend API (POST /api/bookings/verify)
      const res = await api.verifyQR(clean, currentStationId);
      if (res && res.verified && res.booking) {
        setScannedBooking(res.booking);
        setScanStatus('valid');
        setStatusMessage(res.message || 'Pass verified successfully.');
        return;
      }

      const reason = res?.reason || 'INVALID';
      if (reason === 'WRONG_STATION') {
        setScanStatus('wrong_pump');
        setStatusMessage(res?.message || `This pass was reserved for a different station.`);
        if (res?.booking) setScannedBooking(res.booking);
      } else if (reason === 'ALREADY_USED' || reason === 'ALREADY_SERVED') {
        setScanStatus('already_used');
        setStatusMessage(res?.message || 'Security Alert: This 1-time pass has already been fulfilled.');
      } else if (reason === 'EXPIRED_DAY' || reason === 'FUTURE_DATE' || reason === 'INACTIVE') {
        setScanStatus('expired');
        setStatusMessage(res?.message || 'This booking pass is not valid for today.');
      } else {
        setScanStatus('not_found');
        setStatusMessage(res?.message || 'No active booking found matching this code.');
      }
    } catch (err: unknown) {
      console.warn('[QRScanner] Backend verification note, using local cache fallback:', err);
      // Fallback: check local storage cache
      const bookings = storageService.getBookings();
      const match = bookings.find(b =>
        b.id.toLowerCase() === clean.toLowerCase() ||
        (b.qrPayload && b.qrPayload.includes(clean))
      );

      if (match) {
        if (currentStationId && match.pumpId !== currentStationId) {
          setScannedBooking(match);
          setScanStatus('wrong_pump');
          setStatusMessage(`Pass is reserved for ${match.pumpName}, not this station.`);
        } else if (match.bookingStatus === 'COMPLETED') {
          setScanStatus('already_used');
          setStatusMessage('This booking pass has already been dispensed.');
        } else if (match.bookingStatus === 'CANCELLED' || match.bookingStatus === 'EXPIRED') {
          setScanStatus('expired');
          setStatusMessage(`This booking is marked as ${match.bookingStatus}.`);
        } else {
          setScannedBooking(match);
          setScanStatus('valid');
          setStatusMessage('Pass verified successfully from local cache.');
        }
      } else {
        setScanStatus('not_found');
        setStatusMessage('No booking pass found with this reference.');
      }
    }
  };

  const handleStartFueling = async () => {
    if (!scannedBooking) return;
    setIsStartingFueling(true);
    try {
      // Transition booking to ARRIVING on backend
      await api.updateBookingStatus(scannedBooking.id, 'ARRIVING');
    } catch {}
    try {
      storageService.updateBookingStatus(scannedBooking.id, 'ARRIVING');
    } catch {}
    setIsStartingFueling(false);
    onBookingVerified(scannedBooking);
  };

  // Simulators for testing
  const simulateScan = async (type: 'valid' | 'wrong_pump' | 'already_used') => {
    setScanStatus('verifying');

    if (type === 'wrong_pump') {
      await handleVerifyCode(`FUELSLOT-PASS:FS-2026-DEMO:pump-bp-adyar:2026-10-31:10:00 - 10:15:TN 07 BZ 1234`);
      return;
    }

    if (type === 'already_used') {
      const completedList = storageService.getBookings().filter(b => b.bookingStatus === 'COMPLETED');
      if (completedList.length > 0) {
        await handleVerifyCode(completedList[0].id);
      } else {
        setScanStatus('already_used');
        setStatusMessage('This booking pass has already been dispensed.');
      }
      return;
    }

    // Valid: find confirmed/arriving booking
    const active = storageService.getBookings().find(b => b.bookingStatus === 'CONFIRMED' || b.bookingStatus === 'ARRIVING');
    if (active) {
      await handleVerifyCode(active.id);
    } else {
      // Fallback to sample booking ID
      await handleVerifyCode('FS-20260913-4821');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col justify-between max-w-lg mx-auto text-white selection:bg-blue-600 selection:text-white">
      {/* Top Header */}
      <div className="p-4 flex items-center justify-between z-20 bg-slate-900/95 border-b border-slate-800 backdrop-blur-md">
        <button
          onClick={onBack}
          className="p-2 rounded-xl bg-slate-800 text-white hover:bg-slate-700 cursor-pointer shadow-xs"
          aria-label="Back to Attendant Queue"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="text-center">
          <h2 className="text-sm font-bold text-white">Forecourt Pass Scanner</h2>
          <p className="text-[11px] text-slate-400 font-medium truncate max-w-[220px]">
            {currentStationName}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowManualInput(!showManualInput)}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              showManualInput ? 'bg-blue-600 text-white border-blue-500' : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
            }`}
            title="Manual Pass Code Entry"
          >
            <Keyboard className="w-4 h-4" />
          </button>
          <button
            onClick={handleToggleTorch}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              torchOn ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-slate-800 text-white border-slate-700'
            }`}
            title="Toggle Torch"
          >
            <Flashlight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Manual Input Drawer if activated */}
      {showManualInput && (
        <div className="bg-slate-900/95 border-b border-slate-800 p-3.5 z-30 space-y-2 animate-in slide-in-from-top-3">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleVerifyCode(manualCode);
              }}
              placeholder="Enter Booking ID (e.g. FS-20260913-4821) or paste QR text..."
              className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono-nums"
            />
            <button
              onClick={() => handleVerifyCode(manualCode)}
              className="px-3.5 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 cursor-pointer shadow-xs whitespace-nowrap"
            >
              Verify Pass
            </button>
          </div>
        </div>
      )}

      {/* Camera Viewport Area */}
      <div className="relative flex-1 flex items-center justify-center p-6 bg-slate-950 overflow-hidden">
        {/* Real Live Camera Video Background */}
        <video
          ref={videoRef}
          playsInline
          muted
          className="absolute inset-0 w-full h-full object-cover opacity-65 pointer-events-none"
        />

        {scanStatus === 'scanning' || scanStatus === 'verifying' ? (
          <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center z-10">
            {/* White Target Corners */}
            <div className="scanner-corner scanner-tl" />
            <div className="scanner-corner scanner-tr" />
            <div className="scanner-corner scanner-bl" />
            <div className="scanner-corner scanner-br" />

            {/* Subtle blue scanning laser */}
            {scanStatus === 'scanning' && <div className="scanner-laser" />}

            {scanStatus === 'verifying' && (
              <div className="bg-white/95 text-slate-900 p-4 rounded-2xl shadow-xl flex flex-col items-center gap-2.5 z-20">
                <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
                <span className="text-xs font-bold">Verifying Booking with Database...</span>
                <span className="text-[10px] text-slate-500">Authorizing forecourt bay allocation</span>
              </div>
            )}

            <div className="absolute -bottom-10 text-center w-full">
              <span className="text-[11px] text-slate-200 bg-slate-900/90 px-3.5 py-1.5 rounded-full border border-slate-700 shadow-md">
                Align QR pass inside the frame
              </span>
            </div>
          </div>
        ) : scanStatus === 'valid' && scannedBooking ? (
          /* Valid State Card */
          <div className="w-full bg-white text-slate-900 rounded-3xl p-5 shadow-2xl space-y-4 animate-in zoom-in-95 z-20 border border-slate-200">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div>
                <span className="text-[11px] uppercase font-bold text-emerald-700 tracking-wider block flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Pass Verified in Database
                </span>
                <h3 className="text-base font-bold text-slate-900">{scannedBooking.pumpName}</h3>
                <p className="text-xs text-slate-500 font-mono-nums">Booking Ref: {scannedBooking.id}</p>
              </div>
            </div>

            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Customer & Vehicle:</span>
                <strong className="text-slate-900">{scannedBooking.customerName} ({scannedBooking.vehicleNumber})</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Reserved Window:</span>
                <strong className="text-blue-700 font-mono-nums">{scannedBooking.timeSlot} ({scannedBooking.date})</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Fuel & Rate:</span>
                <strong className="text-slate-900 capitalize">{scannedBooking.fuelType} (₹{scannedBooking.fuelRate}/L)</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Allocated Lane:</span>
                <span className="text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  {scannedBooking.slotBay || 'Bay 1 (Express Lane)'}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 font-bold text-sm">
                <span className="text-slate-700">Prepaid Escrow:</span>
                <strong className="text-slate-900 font-mono-nums">₹{scannedBooking.estimatedAmount}</strong>
              </div>
            </div>

            <Button
              size="lg"
              fullWidth
              variant="primary"
              isLoading={isStartingFueling}
              onClick={handleStartFueling}
            >
              Start Fueling ({scannedBooking.slotBay || 'Bay 1 Dispenser'})
            </Button>
          </div>
        ) : (
          /* Invalid / Error State Card */
          <div className="w-full bg-white text-slate-900 rounded-3xl p-6 shadow-2xl space-y-4 animate-in zoom-in-95 z-20 text-center border border-slate-200">
            <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto border border-red-200">
              <XCircle className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900">
                {scanStatus === 'wrong_pump'
                  ? 'Wrong Forecourt Station'
                  : scanStatus === 'already_used'
                  ? 'Pass Already Dispensed'
                  : scanStatus === 'expired'
                  ? 'Booking Pass Expired'
                  : 'Pass Not Found in System'}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                {statusMessage || 'The scanned QR code is invalid or has already been fulfilled.'}
              </p>
            </div>

            <Button
              size="sm"
              variant="outline"
              fullWidth
              onClick={() => {
                setScanStatus('scanning');
                setStatusMessage('');
              }}
            >
              Scan Another Pass
            </Button>
          </div>
        )}
      </div>

      {/* Quick Testing & Simulator Bar */}
      <div className="p-4 bg-slate-900/95 border-t border-slate-800 space-y-2 z-20 text-center backdrop-blur-md">
        <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
          Quick Verification Simulation
        </span>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <button
            onClick={() => simulateScan('valid')}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold cursor-pointer border border-slate-700 transition-all text-[11px]"
          >
            ✓ Test Valid
          </button>
          <button
            onClick={() => simulateScan('wrong_pump')}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer border border-slate-700 transition-all text-[11px]"
          >
            Wrong Station
          </button>
          <button
            onClick={() => simulateScan('already_used')}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer border border-slate-700 transition-all text-[11px]"
          >
            Already Used
          </button>
        </div>
      </div>
    </div>
  );
};
