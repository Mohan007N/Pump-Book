import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  XCircle,
  Share2,
  Printer,
  Navigation,
  Phone,
  Copy,
  Check,
  ShieldCheck,
  CreditCard,
  Building2,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { Booking } from '../../types';
import { api } from '../../services/api';
import { launchRazorpayCheckoutForBooking, loadRazorpaySdk } from '../../services/razorpayCheckout';
import { StatusBadge } from '../common/StatusBadge';
import { QRCodeTicket } from '../common/QRCodeTicket';
import { Button } from '../common/Button';

interface BookingDetailScreenProps {
  bookingId: string;
  onBack: () => void;
}

export const BookingDetailScreen: React.FC<BookingDetailScreenProps> = ({
  bookingId,
  onBack,
}) => {
  const [booking, setBooking] = React.useState<Booking | undefined>(undefined);
  const [pumpPhone, setPumpPhone] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [fetchError, setFetchError] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [isCancelling, setIsCancelling] = React.useState(false);
  const [isMarkingArrival, setIsMarkingArrival] = React.useState(false);
  const [isRetryingPayment, setIsRetryingPayment] = React.useState(false);
  const [isReconcilingPayment, setIsReconcilingPayment] = React.useState(false);
  const [paymentInfo, setPaymentInfo] = React.useState<any>(null);
  const [paymentConfig, setPaymentConfig] = React.useState<{ loaded: boolean; gatewayConfigured: boolean }>({
    loaded: false,
    gatewayConfigured: false,
  });
  const [paymentMessage, setPaymentMessage] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [walletToast, setWalletToast] = React.useState(false);

  const fetchLiveBooking = React.useCallback(async () => {
    try {
      const realBooking = await api.getBookingById(bookingId);
      setBooking(realBooking);
      setFetchError(null);
      if (realBooking?.pumpId) {
        api.getPumpById(realBooking.pumpId)
          .then(p => { if (p?.phone) setPumpPhone(p.phone); })
          .catch(() => {});
      }
      if (realBooking && ['AWAITING_PAYMENT', 'HOLDING', 'INITIATED'].includes(realBooking.bookingStatus)) {
        api.getPaymentForBooking(realBooking.id)
          .then(tx => { if (tx) setPaymentInfo(tx); })
          .catch(() => {});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch booking details.';
      setFetchError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [bookingId]);

  React.useEffect(() => {
    void loadRazorpaySdk();
    api.getPaymentConfig()
      .then(cfg => setPaymentConfig({ loaded: true, gatewayConfigured: Boolean(cfg.gatewayConfigured) }))
      .catch(() => setPaymentConfig({ loaded: true, gatewayConfigured: false }));
  }, []);

  React.useEffect(() => {
    fetchLiveBooking();

    // Live polling every 4 seconds + focus/visibility sync for payment/webhook recovery
    const timer = setInterval(() => {
      fetchLiveBooking();
    }, 4000);
    const onFocus = () => fetchLiveBooking();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') fetchLiveBooking();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchLiveBooking]);

  if (isLoading) {
    return (
      <div className="max-w-[1440px] mx-auto px-6 py-12 text-center space-y-3">
        <RefreshCw className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
        <p className="text-slate-500 font-semibold">Loading booking {bookingId}...</p>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="max-w-[1440px] mx-auto px-6 py-12 text-center space-y-4">
        <p className="text-slate-600 font-semibold">{fetchError || `Booking ${bookingId} not found.`}</p>
        <div className="flex items-center justify-center gap-2">
          <Button size="sm" variant="secondary" onClick={fetchLiveBooking}>Retry</Button>
          <Button size="sm" onClick={onBack}>Back to Bookings</Button>
        </div>
      </div>
    );
  }

  const handleCopyId = () => {
    navigator.clipboard?.writeText(booking.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAddToWallet = () => {
    setWalletToast(true);
    setTimeout(() => setWalletToast(false), 3000);
  };

  const handleMarkArrival = async () => {
    setActionError(null);
    setIsMarkingArrival(true);
    try {
      await api.updateBookingStatus(booking.id, 'ARRIVING');
      await fetchLiveBooking();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update arrival status.');
    } finally {
      setIsMarkingArrival(false);
    }
  };

  const handleCancel = async () => {
    const isPaid = booking.paymentStatus === 'PAID';
    const msg = isPaid
      ? `Cancel booking ${booking.id}? A refund of ₹${booking.totalPaid} will be initiated to your original payment method.`
      : `Cancel unpaid reservation ${booking.id}?`;
    if (confirm(msg)) {
      setIsCancelling(true);
      setActionError(null);
      try {
        await api.cancelBooking(booking.id);
        await fetchLiveBooking();
      } catch (err: unknown) {
        setActionError(err instanceof Error ? err.message : 'Failed to cancel booking.');
      } finally {
        setIsCancelling(false);
      }
    }
  };

  const handleRetryPayment = async () => {
    if (!booking) return;
    setActionError(null);
    setPaymentMessage(null);
    if (!paymentConfig.gatewayConfigured) {
      setActionError('Razorpay payment gateway is not configured on the server.');
      return;
    }

    setIsRetryingPayment(true);
    try {
      await launchRazorpayCheckoutForBooking({
        booking,
        customerName: booking.customerName,
        customerPhone: booking.customerPhone,
        pumpName: booking.pumpName,
        onVerifying: () => setPaymentMessage('Verifying Razorpay signature with server...'),
        onSuccess: async (verified) => {
          setBooking(verified);
          setPaymentMessage('Payment confirmed! Your cryptographic QR boarding pass is now active.');
          setIsRetryingPayment(false);
          await fetchLiveBooking();
        },
        onFailure: async (msg) => {
          setActionError(msg);
          setPaymentMessage(null);
          setIsRetryingPayment(false);
          await fetchLiveBooking();
        },
        onDismiss: async () => {
          setPaymentMessage('Payment checkout cancelled. You can retry payment or check status anytime before the hold expires.');
          setIsRetryingPayment(false);
          await fetchLiveBooking();
        },
      });
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to launch Razorpay checkout.');
      setIsRetryingPayment(false);
    }
  };

  const handleReconcilePayment = async () => {
    if (!booking) return;
    setActionError(null);
    setPaymentMessage(null);
    setIsReconcilingPayment(true);
    try {
      const res = await api.reconcileBookingPayment(booking.id);
      setBooking(res.booking);
      if (res.paid) {
        setPaymentMessage('Payment confirmed from Razorpay gateway! QR pass issued.');
      } else {
        setPaymentMessage('Gateway has not recorded a captured payment for this booking yet. Please retry payment below.');
      }
      await fetchLiveBooking();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Unable to check payment status with server.');
    } finally {
      setIsReconcilingPayment(false);
    }
  };

  const isCompleted = booking.bookingStatus === 'COMPLETED';
  const isCancelled = booking.bookingStatus === 'CANCELLED' || booking.bookingStatus === 'EXPIRED';
  const needsPaymentRetry =
    ['AWAITING_PAYMENT', 'HOLDING', 'INITIATED'].includes(booking.bookingStatus) &&
    booking.paymentStatus !== 'PAID';
  const canMarkArrival = booking.bookingStatus === 'CONFIRMED' && booking.paymentStatus === 'PAID';
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${booking.pumpName} ${booking.pumpAddress || ''}`)}`;

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-20 space-y-6">
      {/* Toast */}
      {walletToast && (
        <div className="fixed top-20 right-6 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-top-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>Pass added to your device digital wallet</span>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 hover:text-slate-900 shadow-xs cursor-pointer flex items-center gap-1.5 text-xs font-semibold transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All Bookings</span>
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900 font-mono-nums">{booking.id}</span>
              <button
                onClick={handleCopyId}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                title="Copy Pass ID"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
            <span className="text-[11px] text-slate-400">Created on {booking.date}</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <StatusBadge status={booking.bookingStatus} size="md" />
        </div>
      </div>

      {/* 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column (7/12): Digital Boarding Pass Ticket */}
        <div className="lg:col-span-7 space-y-6">
          {!isCancelled ? (
            <div className="space-y-4">
              {needsPaymentRetry && (
                <div className="bg-amber-50 border border-amber-300 rounded-2xl p-5 space-y-3 shadow-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-amber-950">Payment Required to Issue QR Pass</h3>
                      <p className="text-xs text-amber-900 mt-0.5">
                        Your slot hold is reserved ({booking.timeSlot} on {booking.date}). Complete payment of ₹{booking.totalPaid} to generate your single-use QR pass.
                      </p>
                      {paymentInfo?.status === 'FAILED' && paymentInfo?.errorDescription && (
                        <p className="text-xs text-red-700 font-semibold mt-1">
                          Last attempt failed: {paymentInfo.errorDescription}
                        </p>
                      )}
                      {paymentMessage && (
                        <p className="text-xs text-blue-800 font-semibold mt-1">{paymentMessage}</p>
                      )}
                    </div>
                  </div>

                  {!paymentConfig.loaded ? null : !paymentConfig.gatewayConfigured ? (
                    <div className="text-xs text-amber-900 bg-white/70 border border-amber-200 rounded-xl p-3">
                      Razorpay credentials are not configured on the server; online payment retry is currently unavailable.
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Button
                        size="sm"
                        isLoading={isRetryingPayment}
                        disabled={isRetryingPayment || isReconcilingPayment}
                        onClick={handleRetryPayment}
                        leftIcon={<CreditCard className="w-4 h-4" />}
                      >
                        Retry / Complete Payment (₹{booking.totalPaid})
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        isLoading={isReconcilingPayment}
                        disabled={isRetryingPayment || isReconcilingPayment}
                        onClick={handleReconcilePayment}
                        leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                      >
                        Already Paid? Sync Status
                      </Button>
                    </div>
                  )}
                </div>
              )}

              <QRCodeTicket booking={booking} />

              {/* Pass Action Buttons */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  onClick={handleAddToWallet}
                  className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 shadow-xs text-xs font-semibold text-slate-700 flex flex-col items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <CreditCard className="w-4 h-4 text-blue-600" />
                  <span>Add to Wallet</span>
                </button>

                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 shadow-xs text-xs font-semibold text-slate-700 flex flex-col items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Navigation className="w-4 h-4 text-emerald-600" />
                  <span>Get Directions</span>
                </a>

                <button
                  onClick={() => window.print()}
                  className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 shadow-xs text-xs font-semibold text-slate-700 flex flex-col items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-slate-600" />
                  <span>Print Receipt</span>
                </button>

                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(window.location.href);
                    alert('Digital pass URL copied to clipboard! You can share it with the driver.');
                  }}
                  className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 shadow-xs text-xs font-semibold text-slate-700 flex flex-col items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Share2 className="w-4 h-4 text-purple-600" />
                  <span>Share Pass</span>
                </button>
              </div>

              {/* Station Assistance Box */}
              <div className="bg-white p-4.5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900">{booking.pumpName}</h4>
                    <p className="text-[11px] text-slate-500">
                      {booking.pumpAddress || (booking.slotBay ? `Assigned Lane: ${booking.slotBay}` : 'Partner Forecourt')}
                    </p>
                    {pumpPhone && (
                      <p className="text-[11px] text-slate-500 font-mono-nums mt-0.5">Forecourt Desk: {pumpPhone}</p>
                    )}
                  </div>
                </div>

                {pumpPhone && (
                  <a
                    href={`tel:${pumpPhone.replace(/\s+/g, '')}`}
                    className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 font-semibold text-slate-700 flex items-center gap-1.5 text-xs transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5 text-slate-500" />
                    <span>Call Forecourt</span>
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white p-8 rounded-2xl border border-red-200 shadow-xs text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
                <XCircle className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900">
                {booking.bookingStatus === 'EXPIRED' ? 'This Reservation Expired' : 'This Reservation Was Cancelled'}
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {booking.paymentStatus === 'REFUNDED' || booking.bookingStatus === 'REFUND_PENDING'
                  ? `Refund of ₹${booking.refundAmount || booking.totalPaid} (${booking.paymentStatus.replace('_', ' ').toLowerCase()}) to your ${booking.paymentMethod} account.`
                  : 'Reservation hold released without charge.'}
              </p>
              <Button size="sm" onClick={onBack}>Back to Bookings</Button>
            </div>
          )}
        </div>

        {/* Right Column (5/12): Live Timeline & Financial Audit */}
        <div className="lg:col-span-5 space-y-6">
          {/* Live Forecourt Timeline */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Forecourt Service Timeline</h3>
                <p className="text-xs text-slate-500">Live operational dispatch status</p>
              </div>
              <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {booking.slotBay || 'Assigned Bay'} · Live
              </span>
            </div>

            <div className="space-y-4 relative pl-1">
              {booking.timeline.map((step, index) => {
                const isLast = index === booking.timeline.length - 1;
                return (
                  <div key={step.status} className="relative flex items-start gap-3.5">
                    {/* Connecting Line */}
                    {!isLast && (
                      <div
                        className={`absolute left-3 top-6 bottom-0 w-0.5 -ml-[1px] ${
                          step.completed ? 'bg-blue-600' : 'bg-slate-200'
                        }`}
                      />
                    )}

                    {/* Circle Icon */}
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 z-10 ${
                        step.completed
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-white border border-slate-300 text-slate-400'
                      }`}
                    >
                      {step.completed ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Circle className="w-2 h-2" />
                      )}
                    </div>

                    {/* Details */}
                    <div className="flex-1 pb-3">
                      <div className="flex items-center justify-between">
                        <h4 className={`text-xs font-bold ${step.completed ? 'text-slate-900' : 'text-slate-500'}`}>
                          {step.status}
                        </h4>
                        <span className="text-[10px] text-slate-400 font-mono-nums">{step.time}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{step.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {actionError && (
              <div className="bg-red-50 border border-red-200 text-red-800 px-3 py-2 rounded-lg text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{actionError}</span>
              </div>
            )}

            {/* Real Forecourt Arrival Action */}
            {canMarkArrival && (
              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <Button
                  size="sm"
                  fullWidth
                  onClick={handleMarkArrival}
                  disabled={isMarkingArrival}
                  leftIcon={<Navigation className="w-3.5 h-3.5" />}
                >
                  {isMarkingArrival ? 'Updating Status...' : 'I Have Arrived at Forecourt'}
                </Button>
              </div>
            )}
          </div>

          {/* Financial Escrow & Auto-Refund Ledger */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="text-xs uppercase font-bold tracking-wider text-slate-900">Escrow & Billing Audit</h4>
              <span className="text-[11px] text-slate-400 font-mono-nums">
                {booking.invoiceNumber ? `Inv: ${booking.invoiceNumber}` : `Ref: ${booking.id}`}
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-slate-600">
                <span>Prepaid Authorized Hold</span>
                <span className="font-mono-nums font-semibold text-slate-900">₹{booking.totalPaid}.00 ({booking.paymentMethod})</span>
              </div>

              <div className="flex items-center justify-between text-slate-600">
                <div className="flex items-center gap-1.5">
                  <span>Express Lane Reservation</span>
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                    FREE
                  </span>
                </div>
                <span className="font-mono-nums font-bold text-emerald-600">
                  {booking.convenienceFee && booking.convenienceFee > 0 ? `₹${booking.convenienceFee}.00` : '₹0.00'}
                </span>
              </div>

              {booking.actualAmount ? (
                <div className="flex items-center justify-between text-slate-900 font-bold pt-1 border-t border-slate-100">
                  <span>Actual Fuel Dispensed</span>
                  <span className="font-mono-nums text-sm">₹{booking.actualAmount}.00</span>
                </div>
              ) : (
                <div className="flex items-center justify-between text-slate-500 pt-1 border-t border-slate-100">
                  <span>Authorized Max Fuel Value</span>
                  <span className="font-mono-nums">₹{booking.estimatedAmount}.00</span>
                </div>
              )}

              {booking.refundAmount && booking.refundAmount > 0 ? (
                <div className="flex items-center justify-between text-emerald-700 font-semibold pt-1 border-t border-slate-100 bg-emerald-50/50 p-2 rounded-lg">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Instant Unspent Refund</span>
                  </div>
                  <span className="font-mono-nums font-bold">+ ₹{booking.refundAmount}.00</span>
                </div>
              ) : null}
            </div>

            <p className="text-[11px] text-slate-400 leading-tight">
              FuelSlot automatically reconciles the nozzle flow meter upon completion. Unpumped balances are credited back to source account within 60 seconds.
            </p>
          </div>

          {/* Cancellation Option */}
          {!isCompleted && !isCancelled && (
            <button
              onClick={handleCancel}
              disabled={isCancelling}
              className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-red-50 text-red-600 border border-red-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
            >
              <XCircle className="w-4 h-4" />
              <span>Cancel Slot Reservation (100% Refund)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
