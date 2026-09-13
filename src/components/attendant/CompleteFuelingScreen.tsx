import React from 'react';
import { ArrowLeft, Fuel, CheckCircle2, AlertCircle, RefreshCw, Printer, ArrowRight } from 'lucide-react';
import { Booking } from '../../types';
import { storageService } from '../../services/storage';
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
  const [actualAmount, setActualAmount] = React.useState<number>(booking.actualAmount || 920);
  const [amountInputStr, setAmountInputStr] = React.useState<string>((booking.actualAmount || 920).toString());
  const [isDispensing, setIsDispensing] = React.useState(false);
  const [isCompleted, setIsCompleted] = React.useState(booking.bookingStatus === 'COMPLETED');

  const fuelRate = booking.fuelRate || 100.75;
  const actualLitres = Number((actualAmount / fuelRate).toFixed(2));
  const refundAmount = Math.max(0, booking.estimatedAmount - actualAmount);

  const handleAmountChange = (val: string) => {
    setAmountInputStr(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num >= 0) {
      setActualAmount(num);
    }
  };

  const handleCompleteFueling = () => {
    setIsDispensing(true);
    setTimeout(() => {
      storageService.completeFueling(booking.id, actualAmount, 'Ramesh Babu (Bay 1)');
      setIsDispensing(false);
      setIsCompleted(true);
    }, 1000);
  };

  return (
    <div className="space-y-5 pb-28 max-w-lg mx-auto px-4 pt-3">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white touch-target"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="text-center">
          <span className="text-xs uppercase font-bold text-amber-400">Forecourt Dispenser</span>
          <div className="text-xs text-white font-mono-nums font-bold">{booking.id}</div>
        </div>
        <div className="w-8" />
      </div>

      {!isCompleted ? (
        <div className="space-y-4">
          {/* Customer & Vehicle Header Card */}
          <div className="surface-card p-4 rounded-2xl border-slate-800 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400">Vehicle in Bay</span>
                <h2 className="text-lg font-extrabold text-white font-mono-nums uppercase">
                  {booking.vehicleNumber}
                </h2>
                <p className="text-xs text-slate-300">{booking.customerName} · {booking.customerPhone}</p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/30 text-xs font-bold capitalize">
                {booking.fuelType} (₹{fuelRate}/L)
              </span>
            </div>

            <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold">Prepaid Value</span>
                <div className="text-base font-bold text-white font-mono-nums">₹{booking.estimatedAmount}</div>
              </div>
              <div className="text-right">
                <span className="text-slate-400 text-[10px] uppercase font-semibold">Estimated Litres</span>
                <div className="text-base font-bold text-sky-400 font-mono-nums">~{booking.estimatedLitres} L</div>
              </div>
            </div>
          </div>

          {/* Actual Dispenser Reading Input */}
          <div className="surface-card p-5 rounded-2xl border-slate-800 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <label className="text-xs uppercase font-bold tracking-wider text-slate-300">
                Actual Dispensed Amount
              </label>
              <span className="text-xs text-slate-400">Enter reading from nozzle meter</span>
            </div>

            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xl font-extrabold text-slate-400">₹</span>
              <input
                type="number"
                value={amountInputStr}
                onChange={(e) => handleAmountChange(e.target.value)}
                className="w-full bg-slate-950 border-2 border-sky-500/60 rounded-xl pl-9 pr-4 py-3.5 text-2xl font-black text-white font-mono-nums focus:outline-none focus:border-sky-400"
              />
            </div>

            {/* Quick adjust chips */}
            <div className="flex items-center gap-2">
              {[booking.estimatedAmount, 920, 850, 500].map(amt => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => {
                    setAmountInputStr(amt.toString());
                    setActualAmount(amt);
                  }}
                  className="px-3 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono-nums text-slate-300 hover:text-white"
                >
                  ₹{amt}
                </button>
              ))}
            </div>

            {/* Live Calculations: Dispensed Litres & Refund */}
            <div className="bg-slate-950/80 p-4 rounded-xl border border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Total Fuel Dispensed:</span>
                <span className="font-bold text-white font-mono-nums text-sm">{actualLitres} Litres</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Customer Prepaid:</span>
                <span className="font-mono-nums font-semibold">₹{booking.estimatedAmount}.00</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Actual Dispensed:</span>
                <span className="font-mono-nums font-semibold text-white">₹{actualAmount}.00</span>
              </div>

              {/* Automatic Refund Callout */}
              <div className="border-t border-slate-800 pt-2 flex justify-between items-center">
                <div>
                  <span className="text-emerald-400 font-bold block">Automated Customer Refund:</span>
                  <span className="text-[10px] text-slate-500">Credited back immediately to UPI/source</span>
                </div>
                <span className="text-base font-extrabold text-emerald-400 font-mono-nums">
                  ₹{refundAmount}.00
                </span>
              </div>
            </div>
          </div>

          {/* Complete Fueling Action */}
          <Button
            size="lg"
            fullWidth
            variant="success"
            isLoading={isDispensing}
            onClick={handleCompleteFueling}
          >
            Complete Fueling & Issue Invoice
          </Button>
        </div>
      ) : (
        /* SUCCESS CONFIRMATION STATE */
        <div className="surface-card p-6 rounded-2xl border-emerald-500/50 space-y-5 text-center animate-in zoom-in-95">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-500/60 flex items-center justify-center text-emerald-400 mx-auto shadow-xl shadow-emerald-500/20">
            <CheckCircle2 className="w-10 h-10" />
          </div>

          <div>
            <span className="text-xs uppercase font-extrabold text-emerald-400 tracking-wider">
              Transaction Finalized
            </span>
            <h2 className="text-xl font-extrabold text-white mt-1">Fueling Completed Successfully</h2>
            <p className="text-xs text-slate-400 mt-1">
              Dispensed {actualLitres}L of {booking.fuelType}. Digital invoice sent to customer.
            </p>
          </div>

          <div className="bg-slate-950/80 p-4 rounded-xl border border-slate-800 text-xs space-y-2 text-left">
            <div className="flex justify-between">
              <span className="text-slate-400">Customer:</span>
              <strong className="text-white">{booking.customerName}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Vehicle:</span>
              <strong className="text-white font-mono-nums uppercase">{booking.vehicleNumber}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Total Billed:</span>
              <strong className="text-white font-mono-nums">₹{actualAmount}</strong>
            </div>
            {refundAmount > 0 && (
              <div className="flex justify-between text-emerald-400 font-bold border-t border-slate-800 pt-1.5">
                <span>Instant Refund:</span>
                <span className="font-mono-nums">₹{refundAmount}</span>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Button fullWidth size="lg" onClick={onDone}>
              Back to Service Queue
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
