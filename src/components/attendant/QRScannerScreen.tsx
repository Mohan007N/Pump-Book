import React from 'react';
import jsQR from 'jsqr';
import {
  ArrowLeft,
  Flashlight,
  CheckCircle2,
  XCircle,
  Loader2,
  Keyboard,
  ShieldCheck,
  CameraOff,
  RefreshCw,
} from 'lucide-react';
import { Booking } from '../../types';
import { api } from '../../services/api';
import { Button } from '../common/Button';

interface QRScannerScreenProps {
  onBack: () => void;
  onBookingVerified: (booking: Booking) => void;
  currentStationId?: string;
  currentStationName?: string;
}

type ScanStatus =
  | 'scanning'
  | 'verifying'
  | 'valid'
  | 'wrong_pump'
  | 'already_used'
  | 'expired'
  | 'not_found';

type CameraState = 'initializing' | 'ready' | 'permission_denied' | 'no_camera' | 'unsupported';

const DUPLICATE_SCAN_DEBOUNCE_MS = 3000;

export const QRScannerScreen: React.FC<QRScannerScreenProps> = ({
  onBack,
  onBookingVerified,
  currentStationId = '',
  currentStationName = 'Assigned Station',
}) => {
  const [torchOn, setTorchOn] = React.useState(false);
  const [scanStatus, setScanStatus] = React.useState<ScanStatus>('scanning');
  const [statusMessage, setStatusMessage] = React.useState<string>('');
  const [scannedBooking, setScannedBooking] = React.useState<Booking | null>(null);
  const [manualCode, setManualCode] = React.useState('');
  const [showManualInput, setShowManualInput] = React.useState(false);
  const [isStartingFueling, setIsStartingFueling] = React.useState(false);
  const [cameraState, setCameraState] = React.useState<CameraState>('initializing');
  const [cameraErrorMessage, setCameraErrorMessage] = React.useState<string>('');
  const [cameraRetryCounter, setCameraRetryCounter] = React.useState(0);

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  // Strict concurrency lock + duplicate debounce guards
  const inFlightRef = React.useRef<boolean>(false);
  const scanStatusRef = React.useRef<ScanStatus>('scanning');
  const lastScanRef = React.useRef<{ code: string; ts: number }>({ code: '', ts: 0 });

  React.useEffect(() => {
    scanStatusRef.current = scanStatus;
  }, [scanStatus]);

  const stopCameraStream = React.useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Authoritative QR verification via backend endpoint (with in-flight lock + debounce)
  const handleVerifyCode = React.useCallback(
    async (rawCode: string, fromManual: boolean = false) => {
      const clean = (rawCode || '').trim();
      if (!clean) return;

      if (inFlightRef.current) return;
      if (!fromManual && scanStatusRef.current !== 'scanning') return;

      const nowMs = Date.now();
      if (
        !fromManual &&
        lastScanRef.current.code === clean &&
        nowMs - lastScanRef.current.ts < DUPLICATE_SCAN_DEBOUNCE_MS
      ) {
        return;
      }

      inFlightRef.current = true;
      lastScanRef.current = { code: clean, ts: nowMs };
      setScanStatus('verifying');
      setStatusMessage('');

      try {
        const res = await api.verifyQR(clean, currentStationId || undefined);
        if (res && res.verified && res.booking) {
          setScannedBooking(res.booking);
          setScanStatus('valid');
          setStatusMessage(res.message || 'Pass verified successfully.');
          return;
        }

        const reason = res?.reason || 'INVALID';
        if (reason === 'WRONG_STATION' || reason === 'UNAUTHORIZED_ATTENDANT') {
          setScanStatus('wrong_pump');
          setStatusMessage(res?.message || 'You are not authorized to redeem passes for this petrol station.');
          if (res?.booking) setScannedBooking(res.booking);
        } else if (reason === 'ALREADY_USED' || reason === 'ALREADY_SERVED') {
          setScanStatus('already_used');
          setStatusMessage(res?.message || 'Security Alert: This 1-time pass has already been fulfilled.');
        } else if (
          reason === 'EXPIRED_DAY' ||
          reason === 'EXPIRED_WINDOW' ||
          reason === 'FUTURE_DATE' ||
          reason === 'INACTIVE' ||
          reason === 'PAYMENT_PENDING' ||
          reason === 'INVALID_STATE'
        ) {
          setScanStatus('expired');
          setStatusMessage(res?.message || 'This booking pass is not valid for redemption.');
        } else {
          setScanStatus('not_found');
          setStatusMessage(res?.message || 'No active booking found matching this code.');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to verify QR token with server.';
        setScanStatus(msg.toLowerCase().includes('another petrol station') || msg.toLowerCase().includes('not authorized') ? 'wrong_pump' : 'not_found');
        setStatusMessage(msg);
      } finally {
        inFlightRef.current = false;
      }
    },
    [currentStationId]
  );

  // Initialize camera stream & cross-browser QR decoding (BarcodeDetector + jsQR fallback)
  React.useEffect(() => {
    let active = true;
    let detectionTimer: number | null = null;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraState('unsupported');
      setCameraErrorMessage('Camera access requires HTTPS or a supported mobile/desktop browser. Use Manual Entry below.');
      setShowManualInput(true);
      return () => {
        stopCameraStream();
      };
    }

    setCameraState('initializing');
    setCameraErrorMessage('');

    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        setCameraState('ready');

        // Use native BarcodeDetector where available, falling back to jsQR on canvas frames
        let nativeDetector: any = null;
        if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
          try {
            nativeDetector = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
          } catch {
            nativeDetector = null;
          }
        }

        detectionTimer = window.setInterval(async () => {
          if (!active || inFlightRef.current || scanStatusRef.current !== 'scanning') return;
          const video = videoRef.current;
          if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return;

          if (nativeDetector) {
            try {
              const barcodes = await nativeDetector.detect(video);
              if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
                void handleVerifyCode(barcodes[0].rawValue, false);
                return;
              }
            } catch {
              // Fall through to canvas jsQR decode if native detector errors
              nativeDetector = null;
            }
          }

          try {
            if (!canvasRef.current) {
              canvasRef.current = document.createElement('canvas');
            }
            const canvas = canvasRef.current;
            const targetW = Math.min(640, video.videoWidth);
            const targetH = Math.max(1, Math.round((video.videoHeight / video.videoWidth) * targetW));
            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW;
              canvas.height = targetH;
            }
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx) return;
            ctx.drawImage(video, 0, 0, targetW, targetH);
            const imgData = ctx.getImageData(0, 0, targetW, targetH);
            const decoded = jsQR(imgData.data, targetW, targetH, { inversionAttempts: 'dontInvert' });
            if (decoded && decoded.data) {
              void handleVerifyCode(decoded.data, false);
            }
          } catch {
            // Skip unreadable video frame
          }
        }, 250);
      })
      .catch((err: any) => {
        if (!active) return;
        const name = String(err?.name || '');
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
          setCameraState('permission_denied');
          setCameraErrorMessage('Camera permission denied. Enable camera access in browser settings or use Manual Entry.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraState('no_camera');
          setCameraErrorMessage('No usable camera detected on this device. Enter the booking pass code manually.');
        } else {
          setCameraState('no_camera');
          setCameraErrorMessage(err?.message || 'Unable to start camera stream. Use Manual Entry.');
        }
        setShowManualInput(true);
      });

    return () => {
      active = false;
      if (detectionTimer !== null) {
        window.clearInterval(detectionTimer);
      }
      stopCameraStream();
    };
  }, [cameraRetryCounter, handleVerifyCode, stopCameraStream]);

  const handleExit = () => {
    stopCameraStream();
    onBack();
  };

  const handleToggleTorch = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (track && 'applyConstraints' in track) {
      try {
        const nextState = !torchOn;
        await (track as any).applyConstraints({
          advanced: [{ torch: nextState }],
        });
        setTorchOn(nextState);
      } catch {
        setTorchOn(false);
      }
    }
  };

  const handleStartFueling = async () => {
    if (!scannedBooking || isStartingFueling) return;
    setIsStartingFueling(true);
    try {
      const updated = await api.updateBookingStatus(scannedBooking.id, 'FUELING');
      stopCameraStream();
      onBookingVerified(updated || scannedBooking);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to start fueling on server.';
      setStatusMessage(msg);
      setScanStatus('expired');
    } finally {
      setIsStartingFueling(false);
    }
  };

  const assignedBayLabel = scannedBooking?.slotBay || 'Assigned Forecourt Bay';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col justify-between max-w-lg mx-auto text-white selection:bg-blue-600 selection:text-white">
      {/* Top Header */}
      <div className="p-4 flex items-center justify-between z-20 bg-slate-900/95 border-b border-slate-800 backdrop-blur-md">
        <button
          onClick={handleExit}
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
            disabled={cameraState !== 'ready'}
            className={`p-2 rounded-xl border transition-colors cursor-pointer disabled:opacity-40 ${
              torchOn ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-slate-800 text-white border-slate-700'
            }`}
            title="Toggle Torch"
          >
            <Flashlight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Manual Input Drawer */}
      {showManualInput && (
        <div className="bg-slate-900/95 border-b border-slate-800 p-3.5 z-30 space-y-2 animate-in slide-in-from-top-3">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleVerifyCode(manualCode, true);
              }}
              placeholder="Paste QR token (FSP_...) or Booking ID..."
              className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono-nums"
            />
            <button
              onClick={() => void handleVerifyCode(manualCode, true)}
              disabled={scanStatus === 'verifying' || !manualCode.trim()}
              className="px-3.5 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 cursor-pointer shadow-xs whitespace-nowrap disabled:opacity-50"
            >
              Verify Pass
            </button>
          </div>
        </div>
      )}

      {/* Camera Viewport Area */}
      <div className="relative flex-1 flex items-center justify-center p-6 bg-slate-950 overflow-hidden">
        <video
          ref={videoRef}
          playsInline
          muted
          className="absolute inset-0 w-full h-full object-cover opacity-70 pointer-events-none"
        />

        {(scanStatus === 'scanning' || scanStatus === 'verifying') ? (
          cameraState === 'permission_denied' || cameraState === 'no_camera' || cameraState === 'unsupported' ? (
            <div className="relative z-20 bg-slate-900/95 border border-slate-700 rounded-2xl p-6 max-w-xs text-center space-y-3 shadow-2xl">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center mx-auto">
                <CameraOff className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-white">Camera Unavailable</h3>
              <p className="text-xs text-slate-300 leading-relaxed">{cameraErrorMessage}</p>
              <div className="flex flex-col gap-2 pt-1">
                {cameraState === 'permission_denied' && (
                  <button
                    onClick={() => setCameraRetryCounter((c) => c + 1)}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry Camera Permission</span>
                  </button>
                )}
                <button
                  onClick={() => setShowManualInput(true)}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  Use Manual Token Entry Above
                </button>
              </div>
            </div>
          ) : (
            <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center z-10">
              <div className="scanner-corner scanner-tl" />
              <div className="scanner-corner scanner-tr" />
              <div className="scanner-corner scanner-bl" />
              <div className="scanner-corner scanner-br" />

              {scanStatus === 'scanning' && <div className="scanner-laser" />}

              {scanStatus === 'verifying' && (
                <div className="bg-white/95 text-slate-900 p-4 rounded-2xl shadow-xl flex flex-col items-center gap-2.5 z-20">
                  <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
                  <span className="text-xs font-bold">Verifying Booking with Database...</span>
                  <span className="text-[10px] text-slate-500">Authorizing station &amp; dispenser bay</span>
                </div>
              )}

              <div className="absolute -bottom-10 text-center w-full">
                <span className="text-[11px] text-slate-200 bg-slate-900/90 px-3.5 py-1.5 rounded-full border border-slate-700 shadow-md">
                  {cameraState === 'initializing' ? 'Starting camera...' : 'Align QR pass inside the frame'}
                </span>
              </div>
            </div>
          )
        ) : scanStatus === 'valid' && scannedBooking ? (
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
                <span className="text-slate-500">Customer &amp; Vehicle:</span>
                <strong className="text-slate-900">
                  {scannedBooking.customerName} ({scannedBooking.vehicleNumber})
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Reserved Window:</span>
                <strong className="text-blue-700 font-mono-nums">
                  {scannedBooking.timeSlot} ({scannedBooking.date})
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Fuel &amp; Rate:</span>
                <strong className="text-slate-900 capitalize">
                  {scannedBooking.fuelType} (₹{scannedBooking.fuelRate}/L)
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Allocated Lane:</span>
                <span className="text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  {assignedBayLabel}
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
              Start Fueling ({assignedBayLabel})
            </Button>
          </div>
        ) : (
          <div className="w-full bg-white text-slate-900 rounded-3xl p-6 shadow-2xl space-y-4 animate-in zoom-in-95 z-20 text-center border border-slate-200">
            <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto border border-red-200">
              <XCircle className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900">
                {scanStatus === 'wrong_pump'
                  ? 'Unauthorized or Wrong Station'
                  : scanStatus === 'already_used'
                  ? 'Pass Already Dispensed'
                  : scanStatus === 'expired'
                  ? 'Booking Pass Invalid / Expired'
                  : 'Pass Not Found in System'}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                {statusMessage || 'The scanned QR code is invalid or cannot be redeemed.'}
              </p>
            </div>

            <Button
              size="sm"
              variant="outline"
              fullWidth
              onClick={() => {
                setScannedBooking(null);
                setStatusMessage('');
                lastScanRef.current = { code: '', ts: 0 };
                setScanStatus('scanning');
              }}
            >
              Scan Another Pass
            </Button>
          </div>
        )}
      </div>

      {/* Attendant Terminal Status Bar */}
      <div className="p-4 bg-slate-900/95 border-t border-slate-800 z-20 text-center backdrop-blur-md">
        <span className="text-[11px] text-slate-400 font-medium">
          Scan the customer&apos;s cryptographic QR pass or use manual token input above.
        </span>
      </div>
    </div>
  );
};
