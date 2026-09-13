import React from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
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
    }, 800);
  };

  return (
    <div className="space-y-5 pb-28 max-w-lg mx-auto px-4 pt-5">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 shadow-xs cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="text-center font-mono-nums">
          <span className="text-xs font-bold text-slate-900">{booking.id}</span>
        </div>
        <div className="w-8" />
      </div>

      {!isCompleted ? (
        <div className="space-y-4">
          {/* Customer & Vehicle Header Card */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400">Vehicle in Bay 1</span>
                <h2 className="text-lg font-bold text-slate-900 font-mono-nums uppercase">
                  {booking.vehicleNumber}
                </h2>
                <p className="text-xs text-slate-600">{booking.customerName} · {booking.customerPhone}</p>
              </div>
              <span className="px-2.5 py-1 rounded bg-blue-50 text-blue-800 border border-blue-200 text-xs font-bold capitalize">
                {booking.fuelType} (₹{fuelRate}/L)
              </span>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-100 flex items-center justify-between text-xs">
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold">Prepaid Value</span>
                <div className="text-base font-bold text-slate-900 font-mono-nums">₹{booking.estimatedAmount}</div>
              </div>
              <div className="text-right">
                <span className="text-slate-400 text-[10px] uppercase font-semibold">Estimated Volume</span>
                <div className="text-base font-bold text-blue-700 font-mono-nums">~{booking.estimatedLitres} L</div>
              </div>
            </div>
          </div>

          {/* Actual Dispenser Reading Input */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs uppercase font-bold tracking-wider text-slate-700">
                Actual Dispensed Amount
              </label>
              <span className="text-xs text-slate-400">Read from dispenser meter</span>
            </div>

            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-slate-400">₹</span>
              <input
                type="number"
                value={amountInputStr}
                onChange={(e) => handleAmountChange(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg pl-9 pr-4 py-3 text-2xl font-bold text-slate-900 font-mono-nums focus:outline-none focus:border-blue-600 focus:bg-white"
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
                  className="px-3 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-xs font-mono-nums text-slate-700 cursor-pointer shadow-2xs"
                >
                  ₹{amt}
                </button>
              ))}
            </div>

            {/* Live Calculations */}
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-100 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Fuel Volume Dispensed:</span>
                <strong className="text-slate-900 font-mono-nums">{actualLitres} Litres</strong>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Customer Prepaid:</span>
                <span className="font-mono-nums">₹{booking.estimatedAmount}.00</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Actual Dispensed:</span>
                <span className="font-mono-nums font-bold text-slate-900">₹{actualAmount}.00</span>
              </div>

              {/* Automatic Refund Callout */}
              <div className="border-t border-slate-200 pt-2 flex justify-between items-center">
                <div>
                  <span className="text-emerald-700 font-bold block">Automated Customer Refund:</span>
                  <span className="text-[11px] text-slate-500">Credited back immediately to customer</span>
                </div>
                <span className="text-base font-bold text-emerald-700 font-mono-nums">
                  ₹{refundAmount}.00
                </span>
              </div>
            </div>
          </div>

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
        /* Confirmation State */
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5 text-center animate-in zoom-in-95">
          <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto shadow-xs">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div>
            <span className="text-xs uppercase font-bold text-emerald-700 tracking-wider">
              Transaction Finalized
            </span>
            <h2 className="text-xl font-bold text-slate-900 mt-1">Fueling Completed Successfully</h2>
            <p className="text-xs text-slate-500 mt-1">
              Dispensed {actualLitres}L of {booking.fuelType}. Digital invoice sent to customer.
            </p>
          </div>

          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-2 text-left">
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
                <span>Instant Refund:</span>
                <span className="font-mono-nums">₹{refundAmount}</span>
              </div>
            )}
          </div>

          <Button fullWidth size="lg" onClick={onDone}>
            Return to Service Queue
          </Button>
        </div>
      )}
    </div>
  );
};
