// src/components/customer/BookingFlow.tsx — Express Forecourt Reservation & Razorpay Standard Checkout
import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Check,
  ShieldCheck,
  AlertCircle,
  CreditCard,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { PumpStation, FuelType, Booking, FuelPriceItem, VehicleCategory } from '../../types';
import { Button } from '../common/Button';
import { api } from '../../services/api';
import { launchRazorpayCheckoutForBooking, loadRazorpaySdk } from '../../services/razorpayCheckout';
import { FuelPriceDisplay } from '../fuel-prices/FuelPriceDisplay';
import { VEHICLE_CONFIGS } from '../../constants/vehicleConfigs';
import { getSlotStartLabel, parseSlotStartMinutes } from '../../utils/slotTime';
import confetti from 'canvas-confetti';

interface BookingFlowProps {
  pump: PumpStation;
  initialDate: string;
  initialSlot: string;
  initialFuel: FuelType;
  initialVehicleType?: VehicleCategory;
  initialAmount?: number;
  initialLitres?: number;
  initialBay?: string;
  onBack: () => void;
  onBookingSuccess: (booking: Booking) => void;
}

export const BookingFlow: React.FC<BookingFlowProps> = ({
  pump,
  initialDate,
  initialSlot,
  initialFuel,
  initialVehicleType = 'four_wheeler',
  initialAmount = 1000,
  initialLitres: _initialLitres,
  initialBay,
  onBack,
  onBookingSuccess,
}) => {
  const vehicleConfig = VEHICLE_CONFIGS[initialVehicleType] || VEHICLE_CONFIGS.four_wheeler;
  const allocatedBay = initialBay || vehicleConfig.allocatedBay;

  // ─── Fuel & Value State ─────────────────────────────────────────
  const [selectedVehicleType] = useState<VehicleCategory>(initialVehicleType);
  const [selectedFuel, setSelectedFuel] = useState<FuelType>(initialFuel);
  const [estimatedAmount, setEstimatedAmount] = useState<number>(initialAmount);
  const [customAmountStr, setCustomAmountStr] = useState<string>(initialAmount.toString());
  const [stationPrices, setStationPrices] = useState<FuelPriceItem[]>([]);
  const [loadingPrices, setLoadingPrices] = useState(true);

  // ─── Customer & Vehicle Identity (from authenticated profile) ───
  const storedUser = api.getStoredUser();
  const [customerName, setCustomerName] = useState<string>(storedUser?.name || '');
  const [customerPhone, setCustomerPhone] = useState<string>(storedUser?.phone || '');
  const [vehicleNumber, setVehicleNumber] = useState<string>('');

  // ─── Gateway Configuration & Checkout State ────────────────────
  const [gatewayConfig, setGatewayConfig] = useState<{
    loaded: boolean;
    gatewayConfigured: boolean;
    paymentMode: string;
    currency: string;
  }>({
    loaded: false,
    gatewayConfigured: false,
    paymentMode: 'test',
    currency: 'INR',
  });
  const [activeBooking, setActiveBooking] = useState<Booking | null>(null);
  const [checkoutStatus, setCheckoutStatus] = useState<'idle' | 'creating' | 'checkout_open' | 'verifying' | 'failed'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  // Preload Razorpay SDK & check server payment config
  useEffect(() => {
    let active = true;
    void loadRazorpaySdk();
    api.getPaymentConfig()
      .then((cfg) => {
        if (!active) return;
        setGatewayConfig({
          loaded: true,
          gatewayConfigured: Boolean(cfg.gatewayConfigured),
          paymentMode: cfg.paymentMode || 'test',
          currency: cfg.currency || 'INR',
        });
      })
      .catch(() => {
        if (!active) return;
        setGatewayConfig({ loaded: true, gatewayConfigured: false, paymentMode: 'test', currency: 'INR' });
      });

    if (!storedUser?.name || !storedUser?.phone) {
      api.getProfile()
        .then((profile) => {
          if (!active || !profile) return;
          if (!customerName && profile.name) setCustomerName(profile.name);
          if (!customerPhone && profile.phone) setCustomerPhone(profile.phone);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, []);

  // ─── Fetch Authoritative Station Fuel Prices ───────────────────
  useEffect(() => {
    let isMounted = true;
    api.getPumpFuelPrices(pump.id)
      .then((res) => {
        if (isMounted && res && Array.isArray(res.prices)) {
          setStationPrices(res.prices);
        }
      })
      .catch(() => {
        if (isMounted) setStationPrices([]);
      })
      .finally(() => {
        if (isMounted) setLoadingPrices(false);
      });
    return () => {
      isMounted = false;
    };
  }, [pump.id]);

  const selectedPriceItem = useMemo(() => {
    return stationPrices.find(
      (p) =>
        p.fuelType.toLowerCase() === selectedFuel ||
        (p.fuelType === 'PREMIUM_PETROL' && selectedFuel === 'premium')
    ) || null;
  }, [stationPrices, selectedFuel]);

  const pumpFallbackPrice = pump.prices?.[selectedFuel];
  const fuelRate =
    selectedPriceItem?.pricePerLitre && selectedPriceItem.pricePerLitre > 0
      ? selectedPriceItem.pricePerLitre
      : (pumpFallbackPrice && Number(pumpFallbackPrice) > 0 ? Number(pumpFallbackPrice) : 0);

  const isPriceAvailable = fuelRate > 0;
  const estimatedLitres = isPriceAvailable ? Number((estimatedAmount / fuelRate).toFixed(2)) : 0;
  const totalAmount = estimatedAmount;

  // ─── Unified Timezone-Safe Slot Window Parsing ──────────────────
  const slotTraffic = useMemo(() => {
    const startMins = parseSlotStartMinutes(initialSlot);
    const normalizedHour = startMins !== null ? Math.floor(startMins / 60) : 8;
    const isRushHour = (normalizedHour >= 8 && normalizedHour <= 9) || (normalizedHour >= 18 && normalizedHour <= 19);

    if (isRushHour) {
      return {
        level: 'peak',
        label: 'Peak Rush',
        color: 'text-rose-700 bg-rose-50 border-rose-200',
        dot: 'bg-rose-500',
        line: 'bg-rose-500',
        wait: '~8-10 mins wait',
        description: 'High forecourt rush expected. Dedicated express bay reserved to bypass queue.',
      };
    }

    if (normalizedHour >= 12 && normalizedHour <= 15) {
      return {
        level: 'moderate',
        label: 'Moderate Flow',
        color: 'text-amber-800 bg-amber-50 border-amber-200',
        dot: 'bg-amber-500',
        line: 'bg-amber-500',
        wait: '~3-5 mins turnaround',
        description: 'Steady forecourt flow with minimal wait times.',
      };
    }

    return {
      level: 'normal',
      label: 'Normal Flow',
      color: 'text-emerald-800 bg-emerald-50 border-emerald-200',
      dot: 'bg-emerald-500',
      line: 'bg-emerald-500',
      wait: 'Zero Wait (<2 mins)',
      description: 'Smooth forecourt traffic. No waiting delay guaranteed.',
    };
  }, [initialSlot]);

  const handleQuickAmount = (amt: number) => {
    setEstimatedAmount(amt);
    setCustomAmountStr(amt.toString());
  };

  const handleCustomAmountChange = (val: string) => {
    setCustomAmountStr(val);
    const num = parseInt(val, 10);
    if (!Number.isNaN(num) && num > 0) {
      setEstimatedAmount(num);
    }
  };

  const handlePayWithRazorpay = async () => {
    setErrorMessage('');
    if (!isPriceAvailable) {
      setErrorMessage('Authoritative fuel pricing is currently unavailable for this fuel grade.');
      return;
    }
    if (!customerName.trim()) {
      setErrorMessage('Please enter the driver or customer name.');
      return;
    }
    if (!vehicleNumber.trim()) {
      setErrorMessage('Please enter your vehicle registration number.');
      return;
    }
    if (!gatewayConfig.gatewayConfigured) {
      setErrorMessage('Razorpay payment gateway is not configured on the server.');
      return;
    }

    setCheckoutStatus('creating');
    try {
      // Reuse existing awaiting-payment hold on retry so duplicate bookings are never created
      const booking =
        activeBooking ||
        (await api.createBooking({
          pump,
          date: initialDate,
          timeSlot: initialSlot,
          fuelType: selectedFuel,
          estimatedAmount,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          vehicleNumber: vehicleNumber.trim().toUpperCase(),
          vehicleType: selectedVehicleType,
          slotBay: allocatedBay,
          paymentMethod: 'RAZORPAY',
        }));

      setActiveBooking(booking);

      if (booking.bookingStatus === 'CONFIRMED' && booking.paymentStatus === 'PAID') {
        try {
          confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
        } catch {}
        onBookingSuccess(booking);
        return;
      }

      setCheckoutStatus('checkout_open');
      await launchRazorpayCheckoutForBooking({
        booking,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        pumpName: pump.name,
        onVerifying: () => setCheckoutStatus('verifying'),
        onSuccess: (verifiedBooking) => {
          try {
            confetti({ particleCount: 85, spread: 75, origin: { y: 0.55 } });
          } catch {}
          setCheckoutStatus('idle');
          onBookingSuccess(verifiedBooking);
        },
        onFailure: (msg) => {
          setCheckoutStatus('failed');
          setErrorMessage(msg);
        },
        onDismiss: () => {
          setCheckoutStatus('failed');
          setErrorMessage('Payment checkout was cancelled. Your slot hold remains awaiting payment — retry safely below.');
        },
      });
    } catch (err: unknown) {
      setCheckoutStatus('failed');
      setErrorMessage(err instanceof Error ? err.message : 'Unable to initiate payment with Razorpay.');
    }
  };

  const handleSyncPaymentStatus = async () => {
    if (!activeBooking) return;
    setErrorMessage('');
    setCheckoutStatus('verifying');
    try {
      const res = await api.reconcileBookingPayment(activeBooking.id);
      setActiveBooking(res.booking);
      if (res.paid && res.booking) {
        onBookingSuccess(res.booking);
        return;
      }
      setCheckoutStatus('failed');
      setErrorMessage('Payment has not been captured by Razorpay yet. You can retry checkout below.');
    } catch (err: unknown) {
      setCheckoutStatus('failed');
      setErrorMessage(err instanceof Error ? err.message : 'Unable to verify payment status.');
    }
  };

  const isBusy = checkoutStatus === 'creating' || checkoutStatus === 'verifying';
  const canSubmit =
    gatewayConfig.loaded &&
    gatewayConfig.gatewayConfigured &&
    isPriceAvailable &&
    estimatedAmount >= 50 &&
    !isBusy;

  return (
    <div className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-32 md:pb-12 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-bold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Change Slot</span>
          </button>
          <div className="h-5 w-px bg-slate-200 hidden sm:block" />
          <div>
            <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
              <span>Step 4: Forecourt Checkout</span>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md border border-blue-200">
                {initialBay || vehicleConfig.bayShort}
              </span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 hidden sm:block">
              {pump.name} · {initialDate} · {initialSlot} · {vehicleConfig.title}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600">
          <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>Razorpay Verified Escrow</span>
        </div>
      </div>

      {/* 4-Step Progress Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
          <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200">
            <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">✓</span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Step 1 Done</span>
              <span className="text-xs font-bold text-slate-700 truncate block">{vehicleConfig.title}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200">
            <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">✓</span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Step 2 Done</span>
              <span className="text-xs font-bold text-slate-700 truncate block">₹{estimatedAmount} (≈{estimatedLitres}L)</span>
            </div>
          </div>

          <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200">
            <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">✓</span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Step 3 Done</span>
              <span className="text-xs font-bold text-slate-700 truncate block">{getSlotStartLabel(initialSlot)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 p-2 rounded-xl bg-blue-50/90 border border-blue-600/80 shadow-2xs">
            <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">4</span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">Step 4 Active</span>
              <span className="text-xs font-black text-blue-900 truncate block">Payment (₹{totalAmount})</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* Section 01: Forecourt Slot & Bay */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-700 text-xs font-black flex items-center justify-center border border-blue-100">01</span>
                <span className="text-xs uppercase font-extrabold tracking-wider text-slate-700">Forecourt Arrival Window & Bay</span>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-black border flex items-center gap-1.5 ${slotTraffic.color}`}>
                <span className={`w-2 h-2 rounded-full ${slotTraffic.dot}`} />
                <span>{slotTraffic.label}</span>
              </span>
            </div>

            <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className={`absolute top-0 inset-x-0 h-1.5 ${slotTraffic.line}`} />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Station & Bay</span>
                  <strong className="text-slate-900 font-bold text-sm block mt-1 truncate">{pump.name}</strong>
                  <span className="text-blue-700 font-bold mt-0.5 block">{allocatedBay}</span>
                </div>
                <div className="border-t sm:border-t-0 sm:border-x border-slate-200/80 pt-3 sm:pt-0 sm:px-4">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Reserved Time Slot</span>
                  <strong className="text-blue-700 font-extrabold text-sm block mt-1 font-mono-nums">{initialSlot}</strong>
                  <span className="text-slate-600 font-medium block mt-0.5">{initialDate}</span>
                </div>
                <div className="border-t sm:border-t-0 border-slate-200/80 pt-3 sm:pt-0">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Estimated Turnaround</span>
                  <strong className="text-slate-900 font-bold text-sm block mt-1 font-mono-nums">{slotTraffic.wait}</strong>
                  <span className="text-slate-500 text-[11px] block mt-0.5 leading-tight">{slotTraffic.description}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Section 02: Fuel Grade & Amount */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-700 text-xs font-black flex items-center justify-center border border-blue-100">02</span>
                <span className="text-xs uppercase font-extrabold tracking-wider text-slate-700">Fuel Product & Prepaid Value</span>
              </div>
              <span className="text-xs font-mono-nums text-slate-600 font-semibold">
                {isPriceAvailable ? (
                  <>Rate: <strong className="text-slate-900">₹{fuelRate.toFixed(2)}/L</strong></>
                ) : (
                  <strong className="text-amber-700">Rate Unavailable</strong>
                )}
              </span>
            </div>

            {loadingPrices ? (
              <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                Loading verified pump rates...
              </div>
            ) : stationPrices.length === 0 ? (
              <div className="p-3 text-center text-xs text-amber-800 bg-amber-50 rounded-xl border border-amber-200 font-medium">
                {isPriceAvailable
                  ? 'Using station-listed rate while detailed grade breakdown syncs.'
                  : 'Verified fuel pricing is unavailable for this station. Booking cannot proceed until the station publishes a price.'}
              </div>
            ) : (
              <FuelPriceDisplay
                prices={stationPrices}
                variant="selector"
                selectedFuelId={selectedFuel}
                onSelectFuel={(item) => {
                  if (activeBooking) return;
                  const mappedType = item.fuelType === 'PREMIUM_PETROL' ? 'premium' : (item.fuelType.toLowerCase() as FuelType);
                  setSelectedFuel(mappedType);
                }}
              />
            )}

            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">Prepaid Fuel Value (₹)</label>
                <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100 font-mono-nums">
                  {isPriceAvailable ? `≈ ${estimatedLitres} Litres at Pump Meter` : 'Rate unavailable'}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {vehicleConfig.presetAmounts.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={Boolean(activeBooking)}
                    onClick={() => handleQuickAmount(amt)}
                    className={`py-2 px-1 rounded-xl text-xs font-black font-mono-nums border cursor-pointer transition-all disabled:opacity-60 ${
                      estimatedAmount === amt
                        ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    ₹{amt}
                  </button>
                ))}
              </div>

              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-black text-slate-400">₹</span>
                <input
                  type="number"
                  min={50}
                  max={100000}
                  disabled={Boolean(activeBooking)}
                  value={customAmountStr}
                  onChange={(e) => handleCustomAmountChange(e.target.value)}
                  placeholder="Enter custom fuel amount"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-3 text-lg font-black text-slate-900 font-mono-nums focus:outline-none focus:border-blue-600 focus:bg-white transition-all shadow-2xs disabled:opacity-60"
                />
              </div>

              <div className="flex items-center gap-2.5 text-xs text-slate-600 bg-emerald-50/70 border border-emerald-200/80 p-3 rounded-xl">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  <strong>Meter-Verified Auto Refund:</strong> Any unused fuel balance between authorized prepaid amount and actual meter dispensing is automatically refunded through Razorpay.
                </span>
              </div>
            </div>
          </div>

          {/* Section 03: Driver & Vehicle Identity */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-700 text-xs font-black flex items-center justify-center border border-blue-100">03</span>
                <span className="text-xs uppercase font-extrabold tracking-wider text-slate-700">Vehicle Registration & Contact</span>
              </div>
              <span className="text-xs font-semibold text-slate-400">{vehicleConfig.title}</span>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Vehicle Registration Number</label>
              <input
                type="text"
                disabled={Boolean(activeBooking)}
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                placeholder={`e.g. ${vehicleConfig.sampleNumber}`}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 font-mono-nums font-bold uppercase focus:outline-none focus:border-blue-600 focus:bg-white disabled:opacity-60"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Driver / Customer Name</label>
                <input
                  type="text"
                  disabled={Boolean(activeBooking)}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter full name"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-bold focus:outline-none focus:border-blue-600 focus:bg-white disabled:opacity-60"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Mobile Number</label>
                <input
                  type="tel"
                  disabled={Boolean(activeBooking)}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Enter contact mobile"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-mono-nums font-bold focus:outline-none focus:border-blue-600 focus:bg-white disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          {/* Section 04: Razorpay Payment Gateway */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-700 text-xs font-black flex items-center justify-center border border-blue-100">04</span>
                <span className="text-xs uppercase font-extrabold tracking-wider text-slate-700">Razorpay Secure Checkout</span>
              </div>
              <span className="text-xs font-black font-mono-nums text-slate-900">
                Payable: ₹{totalAmount}.00
              </span>
            </div>

            {!gatewayConfig.loaded ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 flex items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                <span>Checking server Razorpay gateway availability...</span>
              </div>
            ) : !gatewayConfig.gatewayConfigured ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs space-y-1.5">
                <div className="font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Online Payment Gateway Not Configured</span>
                </div>
                <p className="text-amber-800 leading-relaxed">
                  Server Razorpay credentials (<code>RAZORPAY_KEY_ID</code> / <code>RAZORPAY_KEY_SECRET</code>) are missing, so real online checkout cannot run right now. Payments are never simulated.
                </p>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5">
                <p className="font-bold text-slate-900">UPI, Cards, NetBanking & Wallets via Razorpay Standard Checkout</p>
                <p>Your slot hold will only confirm and issue a cryptographic QR pass once Razorpay payment signature verification succeeds on the server.</p>
                {activeBooking && (
                  <p className="font-mono-nums text-blue-700 font-bold pt-1">
                    Active Reservation Hold: {activeBooking.id} (Status: {activeBooking.bookingStatus})
                  </p>
                )}
              </div>
            )}

            {errorMessage && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-2 flex-1">
                  <p className="font-semibold">{errorMessage}</p>
                  {activeBooking && (
                    <button
                      type="button"
                      onClick={handleSyncPaymentStatus}
                      disabled={isBusy}
                      className="text-blue-700 hover:underline font-bold cursor-pointer inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Already completed payment? Sync gateway status</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 space-y-2">
            <Button
              size="lg"
              fullWidth
              disabled={!canSubmit}
              onClick={handlePayWithRazorpay}
              className="py-4 text-base font-black shadow-md cursor-pointer flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
            >
              <CreditCard className="w-5 h-5 shrink-0" />
              <span>
                {checkoutStatus === 'creating'
                  ? 'Reserving Slot & Initializing Order...'
                  : checkoutStatus === 'verifying'
                  ? 'Verifying Payment Signature...'
                  : !gatewayConfig.gatewayConfigured
                  ? 'Payment Gateway Unavailable'
                  : activeBooking
                  ? `Retry Payment ₹${totalAmount}.00 with Razorpay →`
                  : `Pay ₹${totalAmount}.00 with Razorpay →`}
              </span>
            </Button>

            <div className="flex flex-wrap items-center justify-center gap-6 mt-3 text-[11px] text-slate-500 font-semibold">
              <span className="flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Server-Verified Razorpay Escrow
              </span>
              <span className="flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-emerald-600" /> Unused Fuel Auto-Refund
              </span>
              <span className="flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-emerald-600" /> Cryptographic QR Issued on Capture
              </span>
            </div>
          </div>
        </div>

        {/* Right Column (4/12): Order Invoice Summary */}
        <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] uppercase font-black text-blue-700 tracking-wider block">Express Boarding Pass</span>
                <h3 className="text-base font-black text-slate-900">Order Summary</h3>
              </div>
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                Server Priced
              </span>
            </div>

            <div className="flex items-start gap-3 bg-slate-50 p-3 rounded-xl border border-slate-100">
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white font-black flex items-center justify-center shrink-0 text-xs shadow-2xs">
                {pump.brand.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-black text-slate-900 truncate">{pump.name}</h4>
                <p className="text-[11px] text-slate-500 truncate">{pump.address}</p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Vehicle Type</span>
                <strong className="text-slate-900 font-bold">{vehicleConfig.title}</strong>
              </div>
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Allocated Bay</span>
                <strong className="text-emerald-700 font-bold">{allocatedBay}</strong>
              </div>
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Arrival Slot</span>
                <strong className="text-slate-900 font-bold font-mono-nums">{initialSlot}</strong>
              </div>
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Fuel Grade</span>
                <strong className="text-slate-900 font-bold capitalize">
                  {selectedPriceItem?.productName || selectedFuel}
                </strong>
              </div>
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Estimated Volume</span>
                <strong className="text-blue-700 font-extrabold font-mono-nums">
                  {isPriceAvailable ? `≈ ${estimatedLitres} Litres` : 'Unavailable'}
                </strong>
              </div>
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Assigned Vehicle</span>
                <strong className="text-slate-900 font-mono-nums font-black">{vehicleNumber || '—'}</strong>
              </div>
            </div>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/90 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Fuel Base Amount</span>
                <span className="font-mono-nums font-bold text-slate-900">₹{estimatedAmount}.00</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Express Bay Reservation Fee</span>
                <span className="text-emerald-700 font-black">₹0.00 (Waived)</span>
              </div>
              <div className="border-t border-slate-200 pt-2 flex items-center justify-between">
                <span className="font-black text-slate-900">Total Payable</span>
                <span className="text-base font-black text-blue-700 font-mono-nums">₹{totalAmount}.00</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
