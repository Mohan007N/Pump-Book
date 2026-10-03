import React from 'react';
import {
  ArrowLeft,
  Check,
  ShieldCheck,
  AlertCircle,
  CreditCard,
  QrCode,
  Wallet,
  Lock,
  Fuel,
  Car,
  Clock,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { PumpStation, FuelType, Booking, FuelPriceItem } from '../../types';
import { Button } from '../common/Button';
import { storageService } from '../../services/storage';
import { api } from '../../services/api';
import { FuelPriceDisplay } from '../fuel-prices/FuelPriceDisplay';
import { formatPriceSource } from '../../utils/fuelPriceHelpers';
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
  // Fuel & Amount State
  const [selectedFuel, setSelectedFuel] = React.useState<FuelType>(initialFuel);
  const [estimatedAmount, setEstimatedAmount] = React.useState<number>(1000);
  const [customAmountStr, setCustomAmountStr] = React.useState<string>('1000');
  const [stationPrices, setStationPrices] = React.useState<FuelPriceItem[]>([]);
  const [loadingPrices, setLoadingPrices] = React.useState(true);

  // Load verified prices
  React.useEffect(() => {
    let isMounted = true;
    api.getPumpFuelPrices(pump.id)
      .then(res => {
        if (isMounted && res && Array.isArray(res.prices)) {
          setStationPrices(res.prices);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (isMounted) setLoadingPrices(false);
      });
    return () => {
      isMounted = false;
    };
  }, [pump.id]);

  const selectedPriceItem = stationPrices.find(
    p => p.fuelType.toLowerCase() === selectedFuel ||
    (p.fuelType === 'PREMIUM_PETROL' && selectedFuel === 'premium')
  ) || stationPrices[0] || null;

  const fuelRate = selectedPriceItem?.pricePerLitre || 0;
  const isPriceAvailable = fuelRate > 0;
  const estimatedLitres = isPriceAvailable ? Number((estimatedAmount / fuelRate).toFixed(2)) : 0;
  const totalAmount = estimatedAmount;

  // Customer & Vehicle State
  const [customerName, setCustomerName] = React.useState('Mohan K.');
  const [customerPhone, setCustomerPhone] = React.useState('+91 98765 43210');
  const [vehicleNumber, setVehicleNumber] = React.useState('TN 09 BX 4589');

  // Payment State
  const [paymentMethod, setPaymentMethod] = React.useState<'UPI' | 'CARD' | 'WALLET'>('UPI');
  const [selectedUpiApp, setSelectedUpiApp] = React.useState<'phonepe' | 'gpay' | 'paytm'>('phonepe');
  const [paymentState, setPaymentState] = React.useState<'idle' | 'processing' | 'failed' | 'success'>('idle');
  const [errorMessage, setErrorMessage] = React.useState<string>('');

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

  const executePayment = async (forceFail = false) => {
    setPaymentState('processing');
    setErrorMessage('');

    if (forceFail) {
      setTimeout(() => {
        setPaymentState('failed');
        setErrorMessage('Simulation: Payment was intentionally marked as failed.');
      }, 600);
      return;
    }

    try {
      // 1. Create booking with RAZORPAY paymentMethod on backend
      let booking: Booking;
      try {
        booking = await api.createBooking({
          pump,
          date: initialDate,
          timeSlot: initialSlot,
          fuelType: selectedFuel,
          estimatedAmount,
          customerName,
          customerPhone,
          vehicleNumber,
          paymentMethod: 'RAZORPAY',
        });
      } catch {
        // Fallback to local storage if API is temporarily unavailable
        booking = storageService.createBooking({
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
      }

      // If booking was already confirmed instantly
      if (booking.bookingStatus === 'CONFIRMED' && booking.paymentStatus === 'PAID') {
        setPaymentState('success');
        try {
          confetti({ particleCount: 65, spread: 70, origin: { y: 0.6 } });
        } catch {
          // ignore
        }
        setTimeout(() => {
          onBookingSuccess(booking);
        }, 800);
        return;
      }

      // 2. Create Razorpay order on backend
      let orderData: {
        orderId: string;
        amount: number;
        amountPaise: number;
        currency: string;
        keyId: string;
        bookingId: string;
      };
      try {
        orderData = await api.createPaymentOrder(booking.id);
      } catch (orderErr: unknown) {
        const msg = orderErr instanceof Error ? orderErr.message : 'Unable to initialize payment gateway order.';
        setPaymentState('failed');
        setErrorMessage(msg);
        return;
      }

      // 3. Open Razorpay Checkout modal
      if (typeof window !== 'undefined' && window.Razorpay) {
        const rzp = new window.Razorpay({
          key: orderData.keyId,
          amount: orderData.amountPaise,
          currency: orderData.currency || 'INR',
          name: 'FuelSlot Express Forecourt',
          description: `${selectedFuel.toUpperCase()} Pass · ${pump.name}`,
          order_id: orderData.orderId,
          prefill: {
            name: customerName,
            contact: customerPhone,
          },
          theme: {
            color: '#2563EB',
          },
          modal: {
            ondismiss: () => {
              setPaymentState('failed');
              setErrorMessage('Payment window was closed before completion.');
              api.reportPaymentFailure({
                bookingId: booking.id,
                razorpayOrderId: orderData.orderId,
                errorCode: 'USER_DISMISSED',
                errorDescription: 'User closed payment window',
              }).catch(() => {});
            },
          },
          handler: async (response) => {
            try {
              setPaymentState('processing');
              const verifyRes = await api.verifyPayment({
                bookingId: booking.id,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                method: paymentMethod,
              });

              setPaymentState('success');
              try {
                confetti({ particleCount: 75, spread: 70, origin: { y: 0.6 } });
              } catch {
                // ignore
              }

              const finalBooking = (verifyRes && verifyRes.booking) || {
                ...booking,
                bookingStatus: 'CONFIRMED' as const,
                paymentStatus: 'PAID' as const,
              };

              setTimeout(() => {
                onBookingSuccess(finalBooking);
              }, 800);
            } catch (vErr: unknown) {
              const msg = vErr instanceof Error ? vErr.message : 'Payment signature verification failed.';
              setPaymentState('failed');
              setErrorMessage(msg);
            }
          },
        });

        rzp.on('payment.failed', (failResp) => {
          setPaymentState('failed');
          setErrorMessage(failResp.error?.description || 'Gateway declined payment.');
          api.reportPaymentFailure({
            bookingId: booking.id,
            razorpayOrderId: orderData.orderId,
            errorCode: failResp.error?.code,
            errorDescription: failResp.error?.description,
          }).catch(() => {});
        });

        rzp.open();
      } else {
        // Fallback when external Razorpay script is blocked (demo verification)
        try {
          const verifyRes = await api.verifyPayment({
            bookingId: booking.id,
            razorpayOrderId: orderData.orderId,
            razorpayPaymentId: `pay_demo_${Date.now()}`,
            razorpaySignature: 'demo_sig_checkout',
            method: paymentMethod,
          });

          setPaymentState('success');
          try {
            confetti({ particleCount: 65, spread: 70, origin: { y: 0.6 } });
          } catch {
            // ignore
          }

          const finalBooking = (verifyRes && verifyRes.booking) || {
            ...booking,
            bookingStatus: 'CONFIRMED' as const,
            paymentStatus: 'PAID' as const,
          };

          setTimeout(() => {
            onBookingSuccess(finalBooking);
          }, 800);
        } catch (fErr: unknown) {
          const msg = fErr instanceof Error ? fErr.message : 'Payment verification failed.';
          setPaymentState('failed');
          setErrorMessage(msg);
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected payment processing error.';
      setPaymentState('failed');
      setErrorMessage(msg);
    }
  };

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-32 md:pb-12 space-y-6">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer flex items-center gap-2 text-xs font-semibold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Change Slot</span>
          </button>
          <div className="h-6 w-px bg-slate-200 hidden sm:block" />
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <span>Express Forecourt Checkout</span>
              <span className="text-[10px] uppercase font-bold tracking-wider bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded border border-emerald-200">
                Guaranteed Bay
              </span>
            </h1>
            <p className="text-xs text-slate-500 hidden sm:block">
              {pump.name} · {initialDate} · {initialSlot}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 self-end sm:self-auto bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
          <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="font-medium">256-Bit Encrypted Checkout</span>
        </div>
      </div>

      {/* Main 2-Column Checkout Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column (8/12): Unified Step-Free Form */}
        <div className="lg:col-span-8 space-y-6">
          {/* Section 1: Reserved Slot Details Card */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs uppercase font-bold tracking-wider text-slate-500 flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-600" />
                <span>1. Verified Forecourt Window</span>
              </span>
              <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                Express Bay 1
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 font-semibold block text-[10px] uppercase">Station Location</span>
                <strong className="text-slate-900 font-bold text-sm block mt-1 truncate">{pump.name}</strong>
                <span className="text-slate-500 block truncate mt-0.5 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-slate-400 shrink-0" /> {pump.area}
                </span>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 font-semibold block text-[10px] uppercase">Arrival Slot</span>
                <strong className="text-blue-700 font-bold text-sm block mt-1 font-mono-nums">{initialSlot}</strong>
                <span className="text-slate-500 block mt-0.5">{initialDate}</span>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-slate-400 font-semibold block text-[10px] uppercase">Forecourt SLA</span>
                <strong className="text-slate-900 font-bold text-sm block mt-1">Zero Queue</strong>
                <span className="text-emerald-700 font-semibold block mt-0.5">~6 Mins Turnaround</span>
              </div>
            </div>
          </div>

          {/* Section 2: Fuel Product & Value */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs uppercase font-bold tracking-wider text-slate-500 flex items-center gap-2">
                <Fuel className="w-4 h-4 text-blue-600" />
                <span>2. Fuel Product & Value</span>
              </span>
              <span className="text-xs text-slate-500 font-mono-nums">
                {isPriceAvailable ? (
                  <>
                    Rate: <strong className="text-slate-900">₹{fuelRate.toFixed(2)}/L</strong>{' '}
                    <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-semibold">
                      {formatPriceSource(selectedPriceItem?.source)}
                    </span>
                  </>
                ) : (
                  <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded text-[10px] font-semibold border border-amber-200">
                    Price unavailable
                  </span>
                )}
              </span>
            </div>

            {/* Fuel Product Selector */}
            {loadingPrices ? (
              <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                Loading verified station rates...
              </div>
            ) : stationPrices.length === 0 ? (
              <div className="p-3 text-center text-xs text-amber-800 bg-amber-50 rounded-xl border border-amber-200 font-medium">
                Price verification pending for this station.
              </div>
            ) : (
              <FuelPriceDisplay
                prices={stationPrices}
                variant="selector"
                selectedFuelId={selectedFuel}
                onSelectFuel={(item) => {
                  const mappedType = item.fuelType === 'PREMIUM_PETROL' ? 'premium' : item.fuelType.toLowerCase() as FuelType;
                  setSelectedFuel(mappedType);
                }}
              />
            )}

            {/* Prepaid Amount & Volume Calculation */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">Prepaid Fuel Value</label>
                <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100 font-mono-nums">
                  Approx. {estimatedLitres} Litres
                </span>
              </div>

              {/* Quick Amount Chips */}
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                {[500, 1000, 1500, 2000, 2500].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => handleQuickAmount(amt)}
                    className={`py-2 px-1 rounded-xl text-xs font-bold font-mono-nums border cursor-pointer transition-all ${
                      estimatedAmount === amt
                        ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>

              {/* Custom Input */}
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-extrabold text-slate-400">₹</span>
                <input
                  type="number"
                  value={customAmountStr}
                  onChange={(e) => handleCustomAmountChange(e.target.value)}
                  placeholder="Enter custom fuel amount"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-3 text-lg font-extrabold text-slate-900 font-mono-nums focus:outline-none focus:border-blue-600 focus:bg-white transition-all shadow-2xs"
                />
              </div>

              {/* Transparent Meter Guarantee Note */}
              <div className="flex items-center gap-2.5 text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Forecourt dispensers digitally dispense to exact rupees. Any unpumped fuel amount is <strong>automatically refunded</strong> to your payment account.
                </span>
              </div>
            </div>
          </div>

          {/* Section 3: Vehicle & Driver Identity */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs uppercase font-bold tracking-wider text-slate-500 flex items-center gap-2">
                <Car className="w-4 h-4 text-blue-600" />
                <span>3. Vehicle & Contact Information</span>
              </span>
              <span className="text-xs text-slate-400">Saved profile</span>
            </div>

            {/* Quick Vehicle Selectors */}
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-2">Select Vehicle</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { num: 'TN 09 BX 4589', name: 'Creta SX' },
                  { num: 'TN 02 CF 1204', name: 'City ZX' },
                  { num: 'TN 10 AB 9002', name: 'Nexon EV' },
                ].map((v) => (
                  <button
                    key={v.num}
                    type="button"
                    onClick={() => setVehicleNumber(v.num)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      vehicleNumber === v.num
                        ? 'bg-blue-50 border-blue-600 ring-1 ring-blue-600 shadow-xs'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs font-mono-nums uppercase text-slate-900">{v.num}</span>
                      {vehicleNumber === v.num && <Check className="w-3.5 h-3.5 text-blue-600" />}
                    </div>
                    <span className="text-[11px] text-slate-500 block mt-0.5">{v.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Contact Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Driver / Customer Name</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-semibold focus:outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Mobile for SMS Pass</label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-mono-nums font-semibold focus:outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
            </div>
          </div>

          {/* Section 4: Payment Method Selection */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs uppercase font-bold tracking-wider text-slate-500 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-blue-600" />
                <span>4. Payment Method</span>
              </span>
              <span className="text-xs font-bold font-mono-nums text-slate-900">Total: ₹{totalAmount}</span>
            </div>

            {/* Payment Method Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* UPI */}
              <div
                onClick={() => setPaymentMethod('UPI')}
                className={`p-4 rounded-xl cursor-pointer border transition-all ${
                  paymentMethod === 'UPI'
                    ? 'bg-blue-50/60 border-blue-600 ring-2 ring-blue-600 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                    <QrCode className="w-4 h-4" />
                  </div>
                  <div
                    className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      paymentMethod === 'UPI' ? 'border-blue-600 bg-blue-600' : 'border-slate-300'
                    }`}
                  >
                    {paymentMethod === 'UPI' && <Check className="w-2.5 h-2.5 text-white" />}
                  </div>
                </div>
                <h4 className="text-xs font-bold text-slate-900 mt-2">Instant UPI</h4>
                <p className="text-[10px] text-slate-500">PhonePe, GPay, Paytm</p>
              </div>

              {/* Cards */}
              <div
                onClick={() => setPaymentMethod('CARD')}
                className={`p-4 rounded-xl cursor-pointer border transition-all ${
                  paymentMethod === 'CARD'
                    ? 'bg-blue-50/60 border-blue-600 ring-2 ring-blue-600 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div
                    className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      paymentMethod === 'CARD' ? 'border-blue-600 bg-blue-600' : 'border-slate-300'
                    }`}
                  >
                    {paymentMethod === 'CARD' && <Check className="w-2.5 h-2.5 text-white" />}
                  </div>
                </div>
                <h4 className="text-xs font-bold text-slate-900 mt-2">Cards & Netbanking</h4>
                <p className="text-[10px] text-slate-500">Visa, RuPay, Mastercard</p>
              </div>

              {/* Wallets */}
              <div
                onClick={() => setPaymentMethod('WALLET')}
                className={`p-4 rounded-xl cursor-pointer border transition-all ${
                  paymentMethod === 'WALLET'
                    ? 'bg-blue-50/60 border-blue-600 ring-2 ring-blue-600 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                    <Wallet className="w-4 h-4" />
                  </div>
                  <div
                    className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      paymentMethod === 'WALLET' ? 'border-blue-600 bg-blue-600' : 'border-slate-300'
                    }`}
                  >
                    {paymentMethod === 'WALLET' && <Check className="w-2.5 h-2.5 text-white" />}
                  </div>
                </div>
                <h4 className="text-xs font-bold text-slate-900 mt-2">Fastag & Wallets</h4>
                <p className="text-[10px] text-slate-500">Auto-debit from balance</p>
              </div>
            </div>

            {/* Sub-options for UPI */}
            {paymentMethod === 'UPI' && (
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                {[
                  { id: 'phonepe', label: 'PhonePe UPI' },
                  { id: 'gpay', label: 'Google Pay' },
                  { id: 'paytm', label: 'Paytm UPI' },
                ].map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => setSelectedUpiApp(app.id as any)}
                    className={`py-2 px-2.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                      selectedUpiApp === app.id
                        ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {app.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Payment Status State Box */}
          {paymentState === 'processing' && (
            <div className="bg-white border border-blue-200 p-6 rounded-2xl text-center space-y-2.5 shadow-sm">
              <div className="w-10 h-10 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <h4 className="text-sm font-bold text-slate-900">Authorizing Payment...</h4>
              <p className="text-xs text-slate-500">Connecting securely to payment gateway. Please do not refresh.</p>
            </div>
          )}

          {paymentState === 'failed' && (
            <div className="bg-red-50 border border-red-200 p-5 rounded-2xl text-center space-y-2 shadow-xs">
              <AlertCircle className="w-7 h-7 text-red-600 mx-auto" />
              <h4 className="text-sm font-bold text-red-900">Payment Authorization Failed</h4>
              <p className="text-xs text-red-700">{errorMessage || 'Bank gateway timed out or payment was cancelled. Click below to retry.'}</p>
              <Button size="sm" variant="danger" onClick={() => executePayment(false)}>
                Retry Payment
              </Button>
            </div>
          )}

          {paymentState === 'success' && (
            <div className="bg-emerald-50 border border-emerald-200 p-6 rounded-2xl text-center space-y-2 shadow-sm">
              <div className="w-12 h-12 bg-emerald-600 rounded-full flex items-center justify-center mx-auto text-white shadow-xs">
                <Check className="w-6 h-6" />
              </div>
              <h4 className="text-base font-bold text-slate-900">Payment Authorized!</h4>
              <p className="text-xs text-emerald-700">Issuing your digital boarding pass and reserving Express Bay 1...</p>
            </div>
          )}

          {/* Primary Action Button */}
          {paymentState === 'idle' && (
            <div className="space-y-3 pt-2">
              <Button
                size="lg"
                fullWidth
                disabled={!isPriceAvailable}
                onClick={() => executePayment(false)}
                className="py-4 text-base font-bold tracking-tight shadow-md"
              >
                {isPriceAvailable ? `Pay ₹${totalAmount} & Confirm Reservation` : 'Price Unavailable for Selected Fuel'}
              </Button>

              <div className="flex items-center justify-center gap-6 text-[11px] text-slate-400">
                <span className="flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-emerald-600" /> Instant Pass Issuance
                </span>
                <span className="flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-emerald-600" /> Automated Refunds
                </span>
                <span className="flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 text-emerald-600" /> Zero Forecourt Waiting
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Right Column (4/12 on desktop): Sticky Executive Order Summary */}
        <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-blue-700 tracking-wider block">
                  Express Pass
                </span>
                <h3 className="text-base font-bold text-slate-900">Order Summary</h3>
              </div>
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                Bay 1 Reserved
              </span>
            </div>

            {/* Station Header */}
            <div className="flex items-start gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
              <div className="w-10 h-10 rounded-lg bg-blue-600 text-white font-bold flex items-center justify-center shrink-0 text-xs shadow-2xs">
                {pump.brand.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-slate-900 truncate">{pump.name}</h4>
                <p className="text-[11px] text-slate-500 truncate">{pump.area}</p>
              </div>
            </div>

            {/* Itemized Parameters */}
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Date & Window</span>
                <strong className="text-slate-900 font-semibold font-mono-nums">
                  {initialDate} · {initialSlot}
                </strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Fuel & Rate</span>
                <strong className="text-slate-900 font-semibold capitalize">
                  {selectedPriceItem?.productName || selectedFuel} ({isPriceAvailable ? `₹${fuelRate.toFixed(2)}/L` : 'Price unavailable'})
                </strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Estimated Litres</span>
                <strong className="text-blue-700 font-bold font-mono-nums">~{estimatedLitres} L</strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Vehicle Assigned</span>
                <strong className="text-slate-900 font-mono-nums uppercase">{vehicleNumber || '—'}</strong>
              </div>
            </div>

            {/* Price Breakdown */}
            <div className="bg-slate-50/80 p-4 rounded-xl border border-slate-200/80 space-y-2.5 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span className="font-medium">Prepaid Fuel Amount</span>
                <span className="font-mono-nums font-semibold text-slate-900">₹{estimatedAmount}.00</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <div className="flex items-center gap-1.5">
                  <span className="font-medium">Express Lane Reservation</span>
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                    FREE
                  </span>
                </div>
                <span className="font-mono-nums font-bold text-emerald-600">₹0.00</span>
              </div>
              <div className="border-t border-slate-200 pt-2.5 flex items-center justify-between text-sm font-bold text-slate-900">
                <span>Total Payable</span>
                <span className="text-blue-600 font-mono-nums text-lg font-extrabold">₹{totalAmount}.00</span>
              </div>
            </div>

            {/* Trust Badges */}
            <div className="space-y-2 pt-1 text-[11px] text-slate-500">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>100% automated refund on unpumped fuel.</span>
              </div>
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Express bay reserved exclusively for 15 minutes.</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Sticky CTA Bar for Small Screens (< 1024px) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 p-4 z-40 shadow-lg">
        <div className="max-w-md mx-auto flex items-center justify-between gap-4">
          <div>
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Total Payable</span>
            <div className="text-base font-bold text-slate-900 font-mono-nums">₹{totalAmount}.00</div>
            <div className="text-[11px] text-slate-600 capitalize">
              {selectedFuel} · ~{estimatedLitres} L
            </div>
          </div>

          <Button
            size="md"
            disabled={paymentState === 'processing' || !isPriceAvailable}
            onClick={() => executePayment(false)}
          >
            {paymentState === 'processing' ? 'Processing...' : isPriceAvailable ? `Pay ₹${totalAmount}` : 'Price Unavailable'}
          </Button>
        </div>
      </div>
    </div>
  );
};
