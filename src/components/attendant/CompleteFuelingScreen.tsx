import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Fuel,
  ShieldCheck,
} from 'lucide-react';
import { Booking } from '../../types';
import { api } from '../../services/api';
import { Button } from '../common/Button';

interface CompleteFuelingScreenProps {
  booking: Booking;
  onBack: () => void;
  onDone: () => void;
}

export const CompleteFuelingScreen: React.FC<CompleteFuelingScreenProps> = ({
  booking,
  onBack,
  onDone,
}) => {
  const initialAmt = booking.actualAmount || booking.estimatedAmount;
  const [actualAmount, setActualAmount] = React.useState<number>(initialAmt);
  const [amountInputStr, setAmountInputStr] = React.useState<string>(initialAmt.toString());
  const [isDispensing, setIsDispensing] = React.useState(false);
  const [isCompleted, setIsCompleted] = React.useState(booking.bookingStatus === 'COMPLETED');
  const [invoiceNumber, setInvoiceNumber] = React.useState<string>((booking as any).invoiceNumber || `INV-${booking.id}`);
  const [apiError, setApiError] = React.useState<string | null>(null);

  const fuelRate = booking.fuelRate || (booking.estimatedLitres ? Number((booking.estimatedAmount / booking.estimatedLitres).toFixed(2)) : 0);
  const actualLitres = fuelRate > 0 ? Number((actualAmount / fuelRate).toFixed(2)) : 0;
  const refundAmount = Math.max(0, booking.estimatedAmount - actualAmount);

  const handleAmountChange = (val: string) => {
    setAmountInputStr(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num >= 0) {
      setActualAmount(num);
    }
  };

  const handleCompleteFueling = async () => {
    if (actualAmount <= 0) {
      setApiError('Actual fueled amount must be greater than zero.');
      return;
    }
    setIsDispensing(true);
    setApiError(null);
    const attendantName = api.getStoredUser()?.name || 'Forecourt Attendant';
    try {
      const updated = await api.completeFueling(booking.id, actualAmount, attendantName);
      if (updated?.invoiceNumber) {
        setInvoiceNumber(updated.invoiceNumber);
      }
      setIsCompleted(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to complete fueling transaction on server.';
      setApiError(msg);
    } finally {
      setIsDispensing(false);
    }
  };

  return (
    <div className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-20 space-y-6">
      {/* Top Bar */}
      {apiError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
          {apiError}
        </div>
      )}
      <div className="flex items-center justify-between bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
        <button
          onClick={onBack}
          className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 hover:text-slate-900 shadow-xs cursor-pointer flex items-center gap-2 text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Forecourt Queue</span>
        </button>

        <div className="text-center font-mono-nums">
          <span className="text-xs text-slate-400 block">Forecourt POS Terminal</span>
          <span className="text-sm font-bold text-slate-900">{booking.id}</span>
        </div>

        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
          Bay 1 Online
        </span>
      </div>

      {!isCompleted ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column (5/12): Customer & Vehicle Context */}
          <div className="lg:col-span-5 space-y-5">
            {/* Customer & Vehicle Header Card */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Vehicle in Bay 1</span>
                  <h2 className="text-2xl font-bold text-slate-900 font-mono-nums uppercase tracking-wide mt-0.5">
                    {booking.vehicleNumber}
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">{booking.customerName} · {booking.customerPhone}</p>
                </div>
                <span className="px-3 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 text-xs font-bold capitalize">
                  {booking.fuelType} (₹{fuelRate}/L)
                </span>
              </div>

              <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-semibold">Prepaid Limit</span>
                  <div className="text-xl font-extrabold text-slate-900 font-mono-nums mt-0.5">₹{booking.estimatedAmount}</div>
                  <span className="text-[10px] text-slate-400">Escrow hold</span>
                </div>
                <div className="text-right">
                  <span className="text-slate-400 text-[10px] uppercase font-semibold">Authorized Vol</span>
                  <div className="text-xl font-extrabold text-blue-700 font-mono-nums mt-0.5">~{booking.estimatedLitres} L</div>
                  <span className="text-[10px] text-slate-400">Nozzle cutoff</span>
                </div>
              </div>

              <div className="p-3 bg-blue-50/50 rounded-xl border border-blue-100 flex items-center gap-3 text-xs text-blue-900">
                <Fuel className="w-5 h-5 text-blue-600 shrink-0" />
                <div>
                  <span className="font-bold block">Nozzle Flow Synchronization</span>
                  <span className="text-[11px] text-blue-700">Digital pulse counter connected to Express Bay 1.</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column (7/12): Meter Reading & Reconciliation */}
          <div className="lg:col-span-7 space-y-5">
            {/* Actual Dispenser Reading Input */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                    Dispenser Meter Final Reading
                  </h3>
                  <p className="text-xs text-slate-500">Enter or verify total billed rupees from fuel dispenser</p>
                </div>
                <span className="text-xs font-mono-nums text-slate-400">Nozzle #04</span>
              </div>

              <div className="space-y-3">
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-3xl font-extrabold text-slate-400">₹</span>
                  <input
                    type="number"
                    value={amountInputStr}
                    onChange={(e) => handleAmountChange(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-11 pr-4 py-3.5 text-3xl font-extrabold text-slate-900 font-mono-nums focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
                  />
                </div>

                {/* Quick adjust chips */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs text-slate-500 font-medium">Quick presets:</span>
                  {[booking.estimatedAmount, booking.estimatedAmount - 50, booking.estimatedAmount - 100, 500].map(amt => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => {
                        setAmountInputStr(amt.toString());
                        setActualAmount(amt);
                      }}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-mono-nums font-semibold transition-all cursor-pointer ${
                        actualAmount === amt
                          ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      ₹{amt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Calculations */}
              <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 space-y-3 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Actual Fuel Dispensed:</span>
                  <strong className="text-slate-900 font-mono-nums text-sm">{actualLitres} Litres</strong>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Customer Prepaid Escrow:</span>
                  <span className="font-mono-nums font-semibold">₹{booking.estimatedAmount}.00</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Net Pump Charge:</span>
                  <span className="font-mono-nums font-bold text-slate-900 text-sm">₹{actualAmount}.00</span>
                </div>

                {/* Automatic Refund Callout */}
                <div className="border-t border-slate-200 pt-3 flex justify-between items-center">
                  <div>
                    <span className="text-emerald-700 font-bold block text-sm flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" />
                      Automated Customer Refund:
                    </span>
                    <span className="text-[11px] text-slate-500">Credited back immediately to customer UPI/Card</span>
                  </div>
                  <span className="text-lg font-extrabold text-emerald-700 font-mono-nums">
                    ₹{refundAmount}.00
                  </span>
                </div>
              </div>

              <Button
                size="lg"
                fullWidth
                variant="success"
                isLoading={isDispensing}
                onClick={handleCompleteFueling}
              >
                Complete Fueling & Reconcile Payment
              </Button>
            </div>
          </div>
        </div>
      ) : (
        /* Confirmation State */
        <div className="bg-white p-8 sm:p-10 rounded-3xl border border-slate-200 shadow-sm space-y-6 text-center max-w-xl mx-auto animate-in zoom-in-95">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto shadow-xs">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <div>
            <span className="text-xs uppercase font-bold text-emerald-700 tracking-wider">
              Transaction Finalized
            </span>
            <h2 className="text-2xl font-bold text-slate-900 mt-1">Fueling Completed Successfully</h2>
            <p className="text-xs text-slate-500 mt-1">
              Dispensed {actualLitres} L of {booking.fuelType}. Digital invoice issued to customer.
            </p>
          </div>

          <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 text-xs space-y-2.5 text-left">
            <div className="flex justify-between">
              <span className="text-slate-500">Invoice Number:</span>
              <strong className="text-slate-900 font-mono-nums">{invoiceNumber}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Customer:</span>
              <strong className="text-slate-900">{booking.customerName}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Vehicle:</span>
              <strong className="text-slate-900 font-mono-nums uppercase">{booking.vehicleNumber}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Total Billed:</span>
              <strong className="text-slate-900 font-mono-nums">₹{actualAmount}</strong>
            </div>
            {refundAmount > 0 && (
              <div className="flex justify-between text-emerald-700 font-bold border-t border-slate-200 pt-2">
                <span>Instant Auto-Refund:</span>
                <span className="font-mono-nums">₹{refundAmount}</span>
              </div>
            )}
          </div>

          <Button fullWidth size="lg" onClick={onDone}>
            Return to Forecourt Queue
          </Button>
        </div>
      )}
    </div>
  );
};
