import React from 'react';
import { ArrowLeft, Check, ShieldCheck, Fuel, AlertCircle, CreditCard, QrCode, Wallet, ChevronRight, Lock, Sparkles } from 'lucide-react';
import { PumpStation, FuelType, Booking } from '../../types';
import { Button } from '../common/Button';
import { storageService } from '../../services/storage';
import confetti from 'canvas-confetti';

interface BookingFlowProps {
  pump: PumpStation;
  initialDate: string;
  initialSlot: string;
  initialFuel: FuelType;
  onBack: () => void;
  onBookingSuccess: (booking: Booking) => void;
}

export const BookingFlow: React.FC<BookingFlowProps> = ({
  pump,
  initialDate,
  initialSlot,
  initialFuel,
  onBack,
  onBookingSuccess,
}) => {
  const [step, setStep] = React.useState<'fuel' | 'review' | 'payment'>('fuel');
  const [selectedFuel, setSelectedFuel] = React.useState<FuelType>(initialFuel);
  const [estimatedAmount, setEstimatedAmount] = React.useState<number>(1000);
  const [customAmountStr, setCustomAmountStr] = React.useState<string>('1000');
  
  // Customer details
  const [customerName, setCustomerName] = React.useState('Mohan K.');
  const [customerPhone, setCustomerPhone] = React.useState('+91 98765 43210');
  const [vehicleNumber, setVehicleNumber] = React.useState('TN 09 BX 4589');

  // Payment method
  const [paymentMethod, setPaymentMethod] = React.useState<'UPI' | 'CARD' | 'WALLET'>('UPI');
  const [selectedUpiApp, setSelectedUpiApp] = React.useState<'gpay' | 'phonepe' | 'paytm'>('phonepe');
  
  // Payment processing state
  const [paymentState, setPaymentState] = React.useState<'idle' | 'processing' | 'failed' | 'success'>('idle');

  const fuelRate = pump.prices[selectedFuel];
  const estimatedLitres = Number((estimatedAmount / fuelRate).toFixed(2));
  const convenienceFee = 15;
  const totalAmount = estimatedAmount + convenienceFee;

  const handleQuickAmount = (amt: number) => {
    setEstimatedAmount(amt);
    setCustomAmountStr(amt.toString());
  };

  const handleCustomAmountChange = (val: string) => {
    setCustomAmountStr(val);
    const num = parseInt(val, 10);
    if (!isNaN(num) && num > 0) {
      setEstimatedAmount(num);
    }
  };

  const executePayment = (forceFail = false) => {
    setPaymentState('processing');

    setTimeout(() => {
      if (forceFail) {
        setPaymentState('failed');
        return;
      }

      // Success
      setPaymentState('success');
      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
        });
      } catch {
        // ignore
      }

      const booking = storageService.createBooking({
        pump,
        date: initialDate,
        timeSlot: initialSlot,
        fuelType: selectedFuel,
        estimatedAmount,
        customerName,
        customerPhone,
        vehicleNumber,
        paymentMethod,
      });

      setTimeout(() => {
        onBookingSuccess(booking);
      }, 1200);
    }, 1500);
  };

  return (
    <div className="space-y-5 pb-28 max-w-xl mx-auto px-4 pt-3">
      {/* Step Header Indicator */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => {
            if (step === 'payment') setStep('review');
            else if (step === 'review') setStep('fuel');
            else onBack();
          }}
          className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white transition-colors touch-target"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        {/* Stepper Dots */}
        <div className="flex items-center gap-2">
          <div className={`flex items-center gap-1 text-xs font-semibold ${step === 'fuel' ? 'text-sky-400' : 'text-slate-400'}`}>
            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${step === 'fuel' ? 'bg-sky-500 text-white' : 'bg-slate-800 text-slate-300'}`}>
              1
            </span>
            <span>Fuel</span>
          </div>
          <span className="text-slate-700">/</span>
          <div className={`flex items-center gap-1 text-xs font-semibold ${step === 'review' ? 'text-sky-400' : 'text-slate-400'}`}>
            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${step === 'review' ? 'bg-sky-500 text-white' : 'bg-slate-800 text-slate-300'}`}>
              2
            </span>
            <span>Review</span>
          </div>
          <span className="text-slate-700">/</span>
          <div className={`flex items-center gap-1 text-xs font-semibold ${step === 'payment' ? 'text-sky-400' : 'text-slate-400'}`}>
            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${step === 'payment' ? 'bg-sky-500 text-white' : 'bg-slate-800 text-slate-300'}`}>
              3
            </span>
            <span>Pay</span>
          </div>
        </div>

        <div className="w-8" />
      </div>

      {/* STEP 1: FUEL & ESTIMATED AMOUNT */}
      {step === 'fuel' && (
        <div className="space-y-5">
          {/* Station Summary Bar */}
          <div className="bg-slate-900/80 border border-slate-800 p-3 rounded-xl flex items-center justify-between text-xs">
            <div>
              <span className="text-slate-400 text-[10px] uppercase font-bold">Booking at</span>
              <h4 className="font-bold text-white truncate max-w-[200px]">{pump.name}</h4>
            </div>
            <div className="text-right">
              <span className="text-amber-400 font-bold font-mono-nums block">{initialSlot}</span>
              <span className="text-slate-400 text-[11px]">{initialDate}</span>
            </div>
          </div>

          {/* Select Fuel Type */}
          <div className="space-y-2">
            <label className="text-xs uppercase font-bold tracking-wider text-slate-400">Select Fuel Product</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { type: 'petrol' as FuelType, name: 'Petrol (MS)', price: pump.prices.petrol, color: 'text-sky-400' },
                { type: 'diesel' as FuelType, name: 'Diesel (HSD)', price: pump.prices.diesel, color: 'text-emerald-400' },
                { type: 'premium' as FuelType, name: 'XP95 Premium', price: pump.prices.premium, color: 'text-amber-400' },
              ].map(f => (
                <button
                  key={f.type}
                  onClick={() => setSelectedFuel(f.type)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    selectedFuel === f.type
                      ? 'bg-slate-800 border-sky-500 text-white ring-1 ring-sky-500 shadow-md'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">{f.name}</span>
                  <span className={`text-base font-bold font-mono-nums mt-0.5 block ${f.color}`}>₹{f.price}</span>
                  <span className="text-[10px] text-slate-500">per litre</span>
                </button>
              ))}
            </div>
          </div>

          {/* Estimated Amount */}
          <div className="surface-card p-4 rounded-2xl border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs uppercase font-bold tracking-wider text-slate-400">Estimated Value</label>
              <span className="text-xs text-slate-400 font-mono-nums">
                Approx. <strong className="text-white">{estimatedLitres} Litres</strong>
              </span>
            </div>

            {/* Quick Amount Chips */}
            <div className="grid grid-cols-4 gap-2">
              {[500, 1000, 1500, 2000].map(amt => (
                <button
                  key={amt}
                  onClick={() => handleQuickAmount(amt)}
                  className={`touch-target py-2 rounded-xl text-xs font-bold font-mono-nums border transition-all ${
                    estimatedAmount === amt
                      ? 'bg-sky-600 text-white border-sky-500 shadow'
                      : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  ₹{amt}
                </button>
              ))}
            </div>

            {/* Custom Amount Input */}
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-slate-400">₹</span>
              <input
                type="number"
                value={customAmountStr}
                onChange={(e) => handleCustomAmountChange(e.target.value)}
                placeholder="Enter custom fuel amount"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-4 py-3 text-base font-bold text-white font-mono-nums focus:outline-none focus:border-sky-500"
              />
            </div>

            {/* Disclaimer */}
            <div className="flex items-start gap-2 text-xs text-slate-400 bg-slate-950/60 p-3 rounded-xl border border-slate-800/80">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p>
                Final amount may vary based on the actual fuel dispensed. Any unspent balance is <strong>automatically refunded</strong> to your original payment method.
              </p>
            </div>
          </div>

          {/* Vehicle & Customer Info */}
          <div className="surface-card p-4 rounded-2xl border-slate-800 space-y-3">
            <h4 className="text-xs uppercase font-bold tracking-wider text-slate-400">Vehicle Details</h4>
            
            <div>
              <label className="text-xs text-slate-400 block mb-1">Vehicle Registration Number</label>
              <input
                type="text"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                placeholder="e.g. TN 09 BX 4589"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-mono-nums uppercase text-white font-semibold focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div>
                <label className="text-xs text-slate-400 block mb-1">Customer Name</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">Phone Number</label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono-nums focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </div>

          {/* CTA Button */}
          <Button
            size="lg"
            fullWidth
            onClick={() => setStep('review')}
            rightIcon={<ChevronRight className="w-4 h-4" />}
          >
            Review Booking Summary
          </Button>
        </div>
      )}

      {/* STEP 2: REVIEW SUMMARY */}
      {step === 'review' && (
        <div className="space-y-5">
          <div>
            <h2 className="text-lg font-bold text-white">Review Booking Details</h2>
            <p className="text-xs text-slate-400">Verify your forecourt reservation before payment</p>
          </div>

          {/* Summary Card */}
          <div className="surface-card p-5 rounded-2xl border-slate-800 space-y-4 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-sky-400">Designated Station</span>
                <h3 className="text-base font-bold text-white mt-0.5">{pump.name}</h3>
                <p className="text-xs text-slate-400">{pump.address}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold">Date & Time</span>
                <p className="text-white font-bold mt-0.5">{initialDate}</p>
                <p className="text-amber-400 font-mono-nums font-semibold">{initialSlot}</p>
              </div>
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold">Vehicle & Driver</span>
                <p className="text-white font-bold mt-0.5 uppercase font-mono-nums">{vehicleNumber}</p>
                <p className="text-slate-300">{customerName}</p>
              </div>
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold">Fuel Product</span>
                <p className="text-sky-400 font-bold capitalize mt-0.5">{selectedFuel} (₹{fuelRate}/L)</p>
              </div>
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold">Estimated Litres</span>
                <p className="text-white font-bold font-mono-nums mt-0.5">{estimatedLitres} L</p>
              </div>
            </div>

            {/* Price Breakdown */}
            <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-300">
                <span>Estimated Fuel Value</span>
                <span className="font-mono-nums font-semibold">₹{estimatedAmount}.00</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>Express Lane Convenience Fee</span>
                <span className="font-mono-nums font-semibold">₹{convenienceFee}.00</span>
              </div>
              <div className="border-t border-slate-800 pt-2 flex items-center justify-between text-sm font-bold text-white">
                <span>Total Prepaid Amount</span>
                <span className="text-emerald-400 font-mono-nums text-base">₹{totalAmount}.00</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
            <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>256-bit encrypted secure transaction. Instant digital pass issuance.</span>
          </div>

          {/* Proceed to Payment */}
          <Button
            size="lg"
            fullWidth
            onClick={() => setStep('payment')}
          >
            Proceed to Payment (₹{totalAmount})
          </Button>
        </div>
      )}

      {/* STEP 3: PAYMENT SCREEN */}
      {step === 'payment' && (
        <div className="space-y-5">
          <div>
            <h2 className="text-lg font-bold text-white">Select Payment Method</h2>
            <p className="text-xs text-slate-400">Total payable amount: <strong className="text-white font-mono-nums">₹{totalAmount}</strong></p>
          </div>

          {/* Payment Method Selector */}
          <div className="space-y-2">
            {/* UPI Option */}
            <div
              onClick={() => setPaymentMethod('UPI')}
              className={`surface-card p-4 rounded-2xl cursor-pointer border transition-all ${
                paymentMethod === 'UPI' ? 'border-sky-500 bg-slate-800/80 ring-1 ring-sky-500' : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">UPI Payment (Recommended)</h4>
                    <p className="text-xs text-slate-400">PhonePe, Google Pay, Paytm, BHIM</p>
                  </div>
                </div>
                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${paymentMethod === 'UPI' ? 'border-sky-400 bg-sky-400' : 'border-slate-600'}`}>
                  {paymentMethod === 'UPI' && <Check className="w-3 h-3 text-slate-950" />}
                </div>
              </div>

              {/* Sub UPI apps */}
              {paymentMethod === 'UPI' && (
                <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-700/60">
                  {[
                    { id: 'phonepe', label: 'PhonePe' },
                    { id: 'gpay', label: 'Google Pay' },
                    { id: 'paytm', label: 'Paytm' },
                  ].map(app => (
                    <button
                      key={app.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedUpiApp(app.id as any);
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-all ${
                        selectedUpiApp === app.id
                          ? 'bg-sky-600 text-white border-sky-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700'
                      }`}
                    >
                      {app.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Credit/Debit Cards */}
            <div
              onClick={() => setPaymentMethod('CARD')}
              className={`surface-card p-4 rounded-2xl cursor-pointer border transition-all ${
                paymentMethod === 'CARD' ? 'border-sky-500 bg-slate-800/80 ring-1 ring-sky-500' : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Credit / Debit Card</h4>
                    <p className="text-xs text-slate-400">Visa, Mastercard, RuPay</p>
                  </div>
                </div>
                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${paymentMethod === 'CARD' ? 'border-sky-400 bg-sky-400' : 'border-slate-600'}`}>
                  {paymentMethod === 'CARD' && <Check className="w-3 h-3 text-slate-950" />}
                </div>
              </div>

              {paymentMethod === 'CARD' && (
                <div className="mt-3 pt-3 border-t border-slate-700/60 text-xs text-slate-400">
                  <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800 flex items-center justify-between font-mono-nums">
                    <span>•••• •••• •••• 4242</span>
                    <span className="text-slate-500">12/28</span>
                  </div>
                </div>
              )}
            </div>

            {/* Wallets */}
            <div
              onClick={() => setPaymentMethod('WALLET')}
              className={`surface-card p-4 rounded-2xl cursor-pointer border transition-all ${
                paymentMethod === 'WALLET' ? 'border-sky-500 bg-slate-800/80 ring-1 ring-sky-500' : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Digital Wallets</h4>
                    <p className="text-xs text-slate-400">Amazon Pay, Mobikwik, FuelSlot Wallet</p>
                  </div>
                </div>
                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${paymentMethod === 'WALLET' ? 'border-sky-400 bg-sky-400' : 'border-slate-600'}`}>
                  {paymentMethod === 'WALLET' && <Check className="w-3 h-3 text-slate-950" />}
                </div>
              </div>
            </div>
          </div>

          {/* Payment State Display */}
          {paymentState === 'processing' && (
            <div className="bg-slate-900 border border-sky-500/40 p-5 rounded-2xl text-center space-y-2">
              <div className="w-10 h-10 border-4 border-sky-400 border-t-transparent rounded-full animate-spin mx-auto" />
              <h4 className="text-sm font-bold text-white">Communicating with Bank Gateway...</h4>
              <p className="text-xs text-slate-400">Authorizing ₹{totalAmount} via {paymentMethod}. Do not refresh.</p>
            </div>
          )}

          {paymentState === 'failed' && (
            <div className="bg-red-950/40 border border-red-500/40 p-4 rounded-2xl text-center space-y-2">
              <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
              <h4 className="text-sm font-bold text-red-300">Payment Authorization Failed</h4>
              <p className="text-xs text-slate-400">Simulated gateway error. You can retry with 1 click.</p>
              <Button size="sm" variant="danger" onClick={() => executePayment(false)}>
                Retry Payment
              </Button>
            </div>
          )}

          {paymentState === 'success' && (
            <div className="bg-emerald-950/40 border border-emerald-500/40 p-5 rounded-2xl text-center space-y-2 animate-in zoom-in-95">
              <div className="w-12 h-12 bg-emerald-500 rounded-full flex items-center justify-center mx-auto text-white shadow-lg shadow-emerald-500/30">
                <Check className="w-6 h-6" />
              </div>
              <h4 className="text-base font-bold text-white">Payment Successful!</h4>
              <p className="text-xs text-emerald-400">Generating your express forecourt QR pass...</p>
            </div>
          )}

          {paymentState === 'idle' && (
            <div className="space-y-2">
              <Button
                size="lg"
                fullWidth
                onClick={() => executePayment(false)}
              >
                Pay ₹{totalAmount} & Reserve Slot
              </Button>

              {/* Error State Simulation Tester for reviewer */}
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => executePayment(true)}
                  className="text-[11px] text-slate-500 hover:text-slate-400 underline"
                >
                  (Dev Demo: Test simulated payment failure state)
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
