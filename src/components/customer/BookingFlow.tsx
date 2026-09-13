import React from 'react';
import { ArrowLeft, Check, ShieldCheck, AlertCircle, CreditCard, QrCode, Wallet, ChevronRight, Lock } from 'lucide-react';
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

      setPaymentState('success');
      try {
        confetti({
          particleCount: 60,
          spread: 60,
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
      }, 1000);
    }, 1200);
  };

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-28 md:pb-12 space-y-8">
      {/* Top Stepper Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
        <button
          onClick={() => {
            if (step === 'payment') setStep('review');
            else if (step === 'review') setStep('fuel');
            else onBack();
          }}
          className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 hover:text-slate-900 shadow-xs cursor-pointer flex items-center gap-2 text-xs font-semibold self-start sm:self-auto"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        {/* Clean Step Dots */}
        <div className="flex items-center gap-3 sm:gap-6 text-xs font-semibold overflow-x-auto">
          <div className={`flex items-center gap-2 ${step === 'fuel' ? 'text-blue-700 font-bold' : 'text-slate-500'}`}>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${step === 'fuel' ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600'}`}>
              1
            </span>
            <span className="whitespace-nowrap">Fuel & Amount</span>
          </div>
          <span className="text-slate-300">/</span>
          <div className={`flex items-center gap-2 ${step === 'review' ? 'text-blue-700 font-bold' : 'text-slate-500'}`}>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${step === 'review' ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600'}`}>
              2
            </span>
            <span className="whitespace-nowrap">Review Summary</span>
          </div>
          <span className="text-slate-300">/</span>
          <div className={`flex items-center gap-2 ${step === 'payment' ? 'text-blue-700 font-bold' : 'text-slate-500'}`}>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${step === 'payment' ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600'}`}>
              3
            </span>
            <span className="whitespace-nowrap">Checkout & Pay</span>
          </div>
        </div>

        <div className="hidden sm:block w-16" />
      </div>

      {/* 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column (8/12): Main Step Content */}
        <div className="lg:col-span-8 space-y-6">
          {/* STEP 1: FUEL & AMOUNT */}
      {step === 'fuel' && (
        <div className="space-y-5">
          {/* Station Summary Bar */}
          <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-xs flex items-center justify-between text-xs">
            <div>
              <span className="text-slate-400 text-[10px] uppercase font-bold block">Reserved Station</span>
              <h4 className="font-bold text-slate-900 text-sm mt-0.5">{pump.name}</h4>
              <p className="text-slate-500">{pump.area}</p>
            </div>
            <div className="text-right font-mono-nums">
              <span className="text-blue-700 font-bold block text-sm">{initialSlot}</span>
              <span className="text-slate-500">{initialDate}</span>
            </div>
          </div>

          {/* Select Fuel Product */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
            <label className="text-xs uppercase font-bold tracking-wider text-slate-600 block">
              1. Choose Fuel Product
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { type: 'petrol' as FuelType, name: 'Petrol (MS)', price: pump.prices.petrol },
                { type: 'diesel' as FuelType, name: 'Diesel (HSD)', price: pump.prices.diesel },
                { type: 'premium' as FuelType, name: 'XP95 Premium', price: pump.prices.premium },
              ].map(f => (
                <button
                  key={f.type}
                  onClick={() => setSelectedFuel(f.type)}
                  className={`p-3 rounded-lg border text-left cursor-pointer transition-all ${
                    selectedFuel === f.type
                      ? 'bg-blue-50 border-blue-600 text-blue-900 ring-1 ring-blue-600 shadow-xs'
                      : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                  }`}
                >
                  <span className="text-xs font-semibold block">{f.name}</span>
                  <span className="text-base font-bold font-mono-nums text-slate-900 mt-0.5 block">₹{f.price}</span>
                  <span className="text-[10px] text-slate-400">per litre</span>
                </button>
              ))}
            </div>
          </div>

          {/* Estimated Amount */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs uppercase font-bold tracking-wider text-slate-600">
                2. Estimated Fuel Value
              </label>
              <span className="text-xs text-slate-600 font-mono-nums">
                Approx. <strong className="text-slate-900">{estimatedLitres} Litres</strong>
              </span>
            </div>

            {/* Quick Amount Chips */}
            <div className="grid grid-cols-4 gap-2">
              {[500, 1000, 1500, 2000].map(amt => (
                <button
                  key={amt}
                  onClick={() => handleQuickAmount(amt)}
                  className={`py-2 rounded-lg text-xs font-bold font-mono-nums border cursor-pointer transition-all ${
                    estimatedAmount === amt
                      ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  ₹{amt}
                </button>
              ))}
            </div>

            {/* Custom Amount Input */}
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-base font-bold text-slate-500">₹</span>
              <input
                type="number"
                value={customAmountStr}
                onChange={(e) => handleCustomAmountChange(e.target.value)}
                placeholder="Enter custom fuel amount"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-4 py-2.5 text-base font-bold text-slate-900 font-mono-nums focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>

            {/* Tank Capacity & Range Estimate */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Estimated Tank Fill & Range</span>
                <span className="font-bold text-blue-700 font-mono-nums">
                  ~{Math.round(estimatedLitres * 14.5)} km range added
                </span>
              </div>
              <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-blue-600 h-full rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.round((estimatedLitres / 45) * 100))}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-slate-400 font-mono-nums">
                <span>0 L</span>
                <span>{estimatedLitres} L (~{Math.round((estimatedLitres / 45) * 100)}% of 45L tank)</span>
                <span>Full Tank</span>
              </div>
            </div>

            <div className="flex items-start gap-2.5 text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-100">
              <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <p>
                Actual fuel dispensed by nozzle is billed. Any unspent balance is <strong>refunded automatically</strong> to your payment account.
              </p>
            </div>
          </div>

          {/* Vehicle Details */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-3">
            <h4 className="text-xs uppercase font-bold tracking-wider text-slate-600">3. Vehicle & Contact</h4>
            
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs text-slate-600 font-medium">Vehicle Registration Number</label>
                <span className="text-[10px] text-slate-400 font-medium">Saved vehicles:</span>
              </div>

              {/* Saved Vehicle Quick Selectors */}
              <div className="flex flex-wrap gap-1.5 mb-2">
                {[
                  { num: 'TN 09 BX 4589', name: 'Creta SX' },
                  { num: 'TN 02 CF 1204', name: 'City ZX' },
                  { num: 'TN 10 AB 9002', name: 'Nexon EV' },
                ].map(v => (
                  <button
                    key={v.num}
                    type="button"
                    onClick={() => setVehicleNumber(v.num)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono-nums font-semibold border transition-all cursor-pointer ${
                      vehicleNumber === v.num
                        ? 'bg-blue-50 text-blue-700 border-blue-600 shadow-2xs'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {v.num} ({v.name})
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                placeholder="e.g. TN 09 BX 4589"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2 text-sm font-mono-nums uppercase text-slate-900 font-semibold focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-xs text-slate-600 font-medium block mb-1">Customer Name</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-600 font-medium block mb-1">Phone Number</label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 font-mono-nums focus:outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
            </div>
          </div>

          <Button
            size="lg"
            fullWidth
            onClick={() => setStep('review')}
            rightIcon={<ChevronRight className="w-4 h-4" />}
          >
            Review Booking Details
          </Button>
        </div>
      )}

      {/* STEP 2: REVIEW */}
      {step === 'review' && (
        <div className="space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Review Booking Summary</h2>
            <p className="text-xs text-slate-500">Confirm your forecourt slot reservation before payment</p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <span className="text-[10px] uppercase font-bold text-blue-700">Station</span>
              <h3 className="text-base font-bold text-slate-900 mt-0.5">{pump.name}</h3>
              <p className="text-xs text-slate-500">{pump.address}</p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold">Date & Time</span>
                <p className="text-slate-900 font-bold mt-0.5">{initialDate}</p>
                <p className="text-blue-700 font-mono-nums font-semibold">{initialSlot}</p>
              </div>
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold">Vehicle & Driver</span>
                <p className="text-slate-900 font-bold mt-0.5 uppercase font-mono-nums">{vehicleNumber}</p>
                <p className="text-slate-600">{customerName}</p>
              </div>
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold">Fuel Product</span>
                <p className="text-slate-900 font-bold capitalize mt-0.5">{selectedFuel} (₹{fuelRate}/L)</p>
              </div>
              <div>
                <span className="text-slate-400 text-[10px] uppercase font-semibold">Estimated Volume</span>
                <p className="text-slate-900 font-bold font-mono-nums mt-0.5">{estimatedLitres} L</p>
              </div>
            </div>

            {/* Price Breakdown */}
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-100 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Estimated Fuel Value</span>
                <span className="font-mono-nums font-semibold">₹{estimatedAmount}.00</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Express Lane Convenience Fee</span>
                <span className="font-mono-nums font-semibold">₹{convenienceFee}.00</span>
              </div>
              <div className="border-t border-slate-200 pt-2 flex items-center justify-between text-sm font-bold text-slate-900">
                <span>Total Payable</span>
                <span className="text-blue-700 font-mono-nums text-base">₹{totalAmount}.00</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 bg-white p-3 rounded-xl border border-slate-200">
            <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Encrypted 256-bit secure checkout. Digital pass issued immediately.</span>
          </div>

          <Button
            size="lg"
            fullWidth
            onClick={() => setStep('payment')}
          >
            Proceed to Payment (₹{totalAmount})
          </Button>
        </div>
      )}

      {/* STEP 3: PAYMENT */}
      {step === 'payment' && (
        <div className="space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Select Payment Method</h2>
            <p className="text-xs text-slate-500">Prepaid amount: <strong className="text-slate-900 font-mono-nums">₹{totalAmount}</strong></p>
          </div>

          <div className="space-y-3">
            {/* UPI Option */}
            <div
              onClick={() => setPaymentMethod('UPI')}
              className={`bg-white p-4 rounded-xl cursor-pointer border transition-all ${
                paymentMethod === 'UPI' ? 'border-blue-600 ring-1 ring-blue-600 shadow-sm' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">UPI Payment (Instant)</h4>
                    <p className="text-xs text-slate-500">PhonePe, Google Pay, Paytm, BHIM</p>
                  </div>
                </div>
                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${paymentMethod === 'UPI' ? 'border-blue-600 bg-blue-600' : 'border-slate-300'}`}>
                  {paymentMethod === 'UPI' && <Check className="w-3 h-3 text-white" />}
                </div>
              </div>

              {paymentMethod === 'UPI' && (
                <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-100">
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
                      className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                        selectedUpiApp === app.id
                          ? 'bg-blue-50 text-blue-700 border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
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
              className={`bg-white p-4 rounded-xl cursor-pointer border transition-all ${
                paymentMethod === 'CARD' ? 'border-blue-600 ring-1 ring-blue-600 shadow-sm' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Credit / Debit Card</h4>
                    <p className="text-xs text-slate-500">Visa, Mastercard, RuPay</p>
                  </div>
                </div>
                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${paymentMethod === 'CARD' ? 'border-blue-600 bg-blue-600' : 'border-slate-300'}`}>
                  {paymentMethod === 'CARD' && <Check className="w-3 h-3 text-white" />}
                </div>
              </div>
            </div>

            {/* Wallets */}
            <div
              onClick={() => setPaymentMethod('WALLET')}
              className={`bg-white p-4 rounded-xl cursor-pointer border transition-all ${
                paymentMethod === 'WALLET' ? 'border-blue-600 ring-1 ring-blue-600 shadow-sm' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Digital Wallets</h4>
                    <p className="text-xs text-slate-500">Amazon Pay, Fastag Wallet</p>
                  </div>
                </div>
                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${paymentMethod === 'WALLET' ? 'border-blue-600 bg-blue-600' : 'border-slate-300'}`}>
                  {paymentMethod === 'WALLET' && <Check className="w-3 h-3 text-white" />}
                </div>
              </div>
            </div>
          </div>

          {/* Payment Status State Box */}
          {paymentState === 'processing' && (
            <div className="bg-white border border-blue-200 p-5 rounded-xl text-center space-y-2 shadow-sm">
              <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <h4 className="text-sm font-bold text-slate-900">Authorizing Payment...</h4>
              <p className="text-xs text-slate-500">Connecting securely to payment gateway. Please do not close.</p>
            </div>
          )}

          {paymentState === 'failed' && (
            <div className="bg-red-50 border border-red-200 p-4 rounded-xl text-center space-y-2">
              <AlertCircle className="w-6 h-6 text-red-600 mx-auto" />
              <h4 className="text-sm font-bold text-red-800">Payment Authorization Failed</h4>
              <p className="text-xs text-red-600">Simulated gateway response. Click below to retry.</p>
              <Button size="sm" variant="danger" onClick={() => executePayment(false)}>
                Retry Payment
              </Button>
            </div>
          )}

          {paymentState === 'success' && (
            <div className="bg-emerald-50 border border-emerald-200 p-5 rounded-xl text-center space-y-1.5 shadow-sm">
              <div className="w-10 h-10 bg-emerald-600 rounded-full flex items-center justify-center mx-auto text-white shadow-xs">
                <Check className="w-5 h-5" />
              </div>
              <h4 className="text-base font-bold text-slate-900">Payment Confirmed!</h4>
              <p className="text-xs text-emerald-700">Issuing your digital boarding pass...</p>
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

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => executePayment(true)}
                  className="text-[11px] text-slate-400 hover:text-slate-600 underline cursor-pointer"
                >
                  (Dev Demo: Test simulated payment failure state)
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>

        {/* Right Column (4/12 on desktop): Sticky Order Summary */}
        <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
            <div className="border-b border-slate-100 pb-3">
              <span className="text-[10px] uppercase font-bold text-blue-700 tracking-wider block">Order Breakdown</span>
              <h3 className="text-base font-bold text-slate-900">Reservation Summary</h3>
            </div>

            {/* Station */}
            <div className="flex items-start gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
              <div className="w-10 h-10 rounded-lg bg-blue-600 text-white font-bold flex items-center justify-center shrink-0 text-xs">
                {pump.brand.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-slate-900 truncate">{pump.name}</h4>
                <p className="text-[11px] text-slate-500 truncate">{pump.area}</p>
              </div>
            </div>

            {/* Details */}
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Date & Slot</span>
                <strong className="text-slate-900 font-semibold">{initialDate} · {initialSlot}</strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Fuel & Rate</span>
                <strong className="text-slate-900 font-semibold capitalize">{selectedFuel} (₹{fuelRate}/L)</strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Estimated Volume</span>
                <strong className="text-blue-700 font-bold font-mono-nums">{estimatedLitres} Litres</strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Vehicle No.</span>
                <strong className="text-slate-900 font-mono-nums uppercase">{vehicleNumber || '—'}</strong>
              </div>
            </div>

            {/* Price lines */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Fuel Value</span>
                <span className="font-mono-nums font-semibold">₹{estimatedAmount}.00</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Express Lane Fee</span>
                <span className="font-mono-nums font-semibold">₹{convenienceFee}.00</span>
              </div>
              <div className="border-t border-slate-200 pt-2 flex items-center justify-between text-sm font-bold text-slate-900">
                <span>Total Payable</span>
                <span className="text-blue-700 font-mono-nums text-base">₹{totalAmount}.00</span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
              <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>100% automated refund on unspent balance.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
