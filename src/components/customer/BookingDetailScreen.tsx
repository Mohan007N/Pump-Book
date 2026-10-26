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
} from 'lucide-react';
import { Booking } from '../../types';
import { storageService } from '../../services/storage';
import { api } from '../../services/api';
import { StatusBadge } from '../common/StatusBadge';
import { QRCodeTicket } from '../common/QRCodeTicket';
import { Button } from '../common/Button';

interface BookingDetailScreenProps {
  bookingId: string;
  onBack: () => void;
  onSwitchToAttendant?: () => void;
}

export const BookingDetailScreen: React.FC<BookingDetailScreenProps> = ({
  bookingId,
  onBack,
  onSwitchToAttendant,
}) => {
  const [booking, setBooking] = React.useState<Booking | undefined>(undefined);
  const [isCancelling, setIsCancelling] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [walletToast, setWalletToast] = React.useState(false);
  const [simulatedArrival, setSimulatedArrival] = React.useState(false);

  const fetchLiveBooking = React.useCallback(async () => {
    try {
      const realBooking = await api.getBookingById(bookingId);
      if (realBooking) {
        setBooking(realBooking);
        if (realBooking.bookingStatus === 'ARRIVING' || realBooking.bookingStatus === 'COMPLETED') {
          setSimulatedArrival(true);
        }
        return;
      }
    } catch {}
    // Fallback to local storage
    const b = storageService.getBookingById(bookingId);
    setBooking(b);
    if (b?.bookingStatus === 'ARRIVING' || b?.bookingStatus === 'COMPLETED') {
      setSimulatedArrival(true);
    }
  }, [bookingId]);

  React.useEffect(() => {
    fetchLiveBooking();
    const unsub = storageService.subscribe(fetchLiveBooking);

    // Live multi-user polling every 3 seconds for active booking transitions
    const timer = setInterval(() => {
      fetchLiveBooking();
    }, 3000);

    return () => {
      unsub();
      clearInterval(timer);
    };
  }, [fetchLiveBooking]);

  if (!booking) {
    return (
      <div className="max-w-[1440px] mx-auto px-6 py-12 text-center space-y-4">
        <p className="text-slate-500 font-semibold">Booking {bookingId} not found or has expired.</p>
        <Button size="sm" onClick={onBack}>Back to Bookings</Button>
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

  const handleSimulateArrival = async () => {
    try {
      await api.updateBookingStatus(booking.id, 'ARRIVING');
    } catch {}
    storageService.updateBookingStatus(booking.id, 'ARRIVING');
    setSimulatedArrival(true);
    fetchLiveBooking();
  };

  const handleCancel = async () => {
    if (confirm(`Are you sure you want to cancel booking ${booking.id}? A 100% refund of ₹${booking.totalPaid} will be processed immediately to your original payment method.`)) {
      setIsCancelling(true);
      try {
        await api.cancelBooking(booking.id);
        storageService.cancelBooking(booking.id);
        await fetchLiveBooking();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to cancel booking.';
        alert(msg);
      } finally {
        setIsCancelling(false);
      }
    }
  };

  const isCompleted = booking.bookingStatus === 'COMPLETED';
  const isCancelled = booking.bookingStatus === 'CANCELLED';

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

                <button
                  onClick={() => alert(`Directions to ${booking.pumpName}:\n\nNavigate via Anna Nagar 2nd Avenue.\nDedicated FuelSlot Express entry is marked with blue LED overhead signage at Bay 1.`)}
                  className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 shadow-xs text-xs font-semibold text-slate-700 flex flex-col items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Navigation className="w-4 h-4 text-emerald-600" />
                  <span>Get Directions</span>
                </button>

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
                    <p className="text-[11px] text-slate-500">Forecourt Desk: +91 98401 23456</p>
                  </div>
                </div>

                <a
                  href="tel:+919840123456"
                  className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 font-semibold text-slate-700 flex items-center gap-1.5 text-xs transition-colors"
                >
                  <Phone className="w-3.5 h-3.5 text-slate-500" />
                  <span>Call Forecourt</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="bg-white p-8 rounded-2xl border border-red-200 shadow-xs text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
                <XCircle className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900">This Reservation Was Cancelled</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                A full refund of ₹{booking.totalPaid} was credited back to your {booking.paymentMethod} account.
              </p>
              <Button size="sm" onClick={onBack}>Book New Slot</Button>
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
                Bay 1 Live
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

            {/* Quick Simulation Actions */}
            {!isCompleted && !isCancelled && (
              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                {!simulatedArrival && (
                  <Button
                    size="sm"
                    fullWidth
                    onClick={handleSimulateArrival}
                    leftIcon={<Navigation className="w-3.5 h-3.5" />}
                  >
                    Simulate: I've Arrived at Bay 1
                  </Button>
                )}

                {onSwitchToAttendant && (
                  <button
                    onClick={onSwitchToAttendant}
                    className="w-full py-2 px-3 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold border border-blue-200 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>Test Forecourt Attendant Scanner (Fulfill Order)</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Financial Escrow & Auto-Refund Ledger */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 className="text-xs uppercase font-bold tracking-wider text-slate-900">Escrow & Billing Audit</h4>
              <span className="text-[11px] text-slate-400 font-mono-nums">Inv: FS-INV-{booking.id.slice(-4)}</span>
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
