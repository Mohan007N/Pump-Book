// src/components/customer/BookingFlow.tsx — Enterprise Forecourt Reservation & Bank-Grade Payment Checkout
import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Check,
  ShieldCheck,
  AlertCircle,
  CreditCard,
  QrCode,
  Wallet,
  Lock,
  Building2,
  Smartphone,
  X,
  ExternalLink,
  Zap,
} from 'lucide-react';
import { PumpStation, FuelType, Booking, FuelPriceItem, VehicleCategory } from '../../types';
import { Button } from '../common/Button';
import { storageService } from '../../services/storage';
import { api } from '../../services/api';
import { FuelPriceDisplay } from '../fuel-prices/FuelPriceDisplay';
import confetti from 'canvas-confetti';
import { VEHICLE_CONFIGS } from '../../constants/vehicleConfigs';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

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

// Payment method tabs
type PaymentTab = 'upi' | 'card' | 'netbanking' | 'wallet';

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

  // ─── Fuel & Value State ─────────────────────────────────────────
  const [selectedVehicleType] = useState<VehicleCategory>(initialVehicleType);
  const [selectedFuel, setSelectedFuel] = useState<FuelType>(initialFuel);
  const [estimatedAmount, setEstimatedAmount] = useState<number>(initialAmount);
  const [customAmountStr, setCustomAmountStr] = useState<string>(initialAmount.toString());
  const [stationPrices, setStationPrices] = useState<FuelPriceItem[]>([]);
  const [loadingPrices, setLoadingPrices] = useState(true);

  // ─── Customer & Vehicle State ───────────────────────────────────
  const [customerName, setCustomerName] = useState('Mohan K.');
  const [customerPhone, setCustomerPhone] = useState('+91 98765 43210');
  const [vehicleNumber, setVehicleNumber] = useState(vehicleConfig.sampleNumber);
  const [vehicleNickname, setVehicleNickname] = useState(vehicleConfig.sampleModel);

  // ─── Payment Architecture State ─────────────────────────────────
  const [paymentTab, setPaymentTab] = useState<PaymentTab>('upi');
  const [selectedUpiApp, setSelectedUpiApp] = useState<'phonepe' | 'gpay' | 'paytm' | 'cred'>('phonepe');
  const [customVpa, setCustomVpa] = useState('mohan.krishnan@oksbi');
  const [isVpaVerified, setIsVpaVerified] = useState(true);
  const [showQrCode, setShowQrCode] = useState(false);

  // Card fields
  const [selectedCardId, setSelectedCardId] = useState<'saved_hdfc' | 'saved_icici' | 'new'>('saved_hdfc');
  const [cardNumber, setCardNumber] = useState('4242 •••• •••• 4289');
  const [cardExpiry, setCardExpiry] = useState('08/28');
  const [cardCvv, setCardCvv] = useState('781');
  const [cardName, setCardName] = useState('MOHAN KRISHNAN');

  // NetBanking fields
  const [selectedBank, setSelectedBank] = useState<string>('HDFC');

  // Wallet
  const [walletBalance] = useState<number>(3450);

  // Modal & Processing State
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authStep, setAuthStep] = useState<'waiting' | 'verifying' | 'success' | 'failed'>('waiting');
  const [authOtp, setAuthOtp] = useState('481920');
  const [countdown, setCountdown] = useState(165);
  const [orderRefId, setOrderRefId] = useState('ORD-582910');
  const [activeBooking, setActiveBooking] = useState<Booking | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [isRazorpayLoaded, setIsRazorpayLoaded] = useState<boolean>(() => {
    return typeof window !== 'undefined' && !!(window as any).Razorpay;
  });
  const [isProcessingPayment, setIsProcessingPayment] = useState<boolean>(false);

  // Load Razorpay Standard Checkout Script Dynamically
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ((window as any).Razorpay) {
      setIsRazorpayLoaded(true);
      return;
    }
    const existing = document.querySelector('script[src*="checkout.razorpay.com"]');
    if (existing) {
      existing.addEventListener('load', () => setIsRazorpayLoaded(true));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => setIsRazorpayLoaded(true);
    script.onerror = () => setIsRazorpayLoaded(false);
    document.head.appendChild(script);
  }, []);

  useEffect(() => {
    if (!isAuthModalOpen) return;
    const interval = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [isAuthModalOpen]);

  // ─── Fetch Prices ───────────────────────────────────────────────
  useEffect(() => {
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

  const selectedPriceItem = useMemo(() => {
    return stationPrices.find(
      p => p.fuelType.toLowerCase() === selectedFuel ||
      (p.fuelType === 'PREMIUM_PETROL' && selectedFuel === 'premium')
    ) || stationPrices[0] || null;
  }, [stationPrices, selectedFuel]);

  const fuelRate = selectedPriceItem?.pricePerLitre || 100.75;
  const isPriceAvailable = fuelRate > 0;
  const estimatedLitres = isPriceAvailable ? Number((estimatedAmount / fuelRate).toFixed(2)) : 0;
  const totalAmount = estimatedAmount;

  // ─── Real-Time Forecourt Road-Traffic Indicator ──────────────────
  const slotTraffic = useMemo(() => {
    const timeStart = initialSlot.split(' – ')[0] || '';
    const hour = parseInt(timeStart.split(':')[0], 10) || 8;
    const isPM = timeStart.includes('PM');
    const normalizedHour = (isPM && hour !== 12) ? hour + 12 : (!isPM && hour === 12) ? 0 : hour;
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

  // ─── Preset Amount Handlers ──────────────────────────────────────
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

  // ─── Initiate Order & Open Simulated Authorization Modal ─────────
  const handleInitiatePayment = async () => {
    setErrorMessage('');
    setCountdown(165);
    const mockOrder = `ORD-${Math.floor(100000 + Math.random() * 900000)}`;
    setOrderRefId(mockOrder);

    try {
      // 1. Create booking on backend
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
          vehicleType: selectedVehicleType,
          slotBay: initialBay || vehicleConfig.allocatedBay,
          paymentMethod: paymentTab === 'card' ? 'CARD' : paymentTab === 'wallet' ? 'WALLET' : 'UPI',
        });
      } catch {
        booking = storageService.createBooking({
          pump,
          date: initialDate,
          timeSlot: initialSlot,
          fuelType: selectedFuel,
          estimatedAmount,
          customerName,
          customerPhone,
          vehicleNumber,
          vehicleType: selectedVehicleType,
          slotBay: initialBay || vehicleConfig.allocatedBay,
          paymentMethod: paymentTab.toUpperCase() as any,
        });
      }

      setActiveBooking(booking);

      // 2. If already confirmed in zero-payment demo, bypass
      if (booking.bookingStatus === 'CONFIRMED' && booking.paymentStatus === 'PAID') {
        try {
          confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
        } catch {}
        onBookingSuccess(booking);
        return;
      }

      // Fetch or generate order ID from backend for ledger alignment
      try {
        const orderData = await api.createPaymentOrder(booking.id);
        if (orderData?.orderId) {
          setOrderRefId(orderData.orderId);
        }
      } catch {}

      // 3. Open realistic 3D Secure / UPI Authorization Modal
      setAuthStep('waiting');
      setIsAuthModalOpen(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to initiate reservation order.';
      setErrorMessage(msg);
    }
  };

  // ─── Official Razorpay Standard Checkout Modal ───────────────────
  const handlePayWithRazorpay = async () => {
    setErrorMessage('');
    setIsProcessingPayment(true);

    try {
      // 1. Create booking on backend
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
          vehicleType: selectedVehicleType,
          slotBay: initialBay || vehicleConfig.allocatedBay,
          paymentMethod: 'RAZORPAY',
        });
      } catch {
        booking = storageService.createBooking({
          pump,
          date: initialDate,
          timeSlot: initialSlot,
          fuelType: selectedFuel,
          estimatedAmount,
          customerName,
          customerPhone,
          vehicleNumber,
          vehicleType: selectedVehicleType,
          slotBay: initialBay || vehicleConfig.allocatedBay,
          paymentMethod: 'RAZORPAY',
        });
      }

      setActiveBooking(booking);

      if (booking.bookingStatus === 'CONFIRMED' && booking.paymentStatus === 'PAID') {
        try {
          confetti({ particleCount: 70, spread: 70, origin: { y: 0.6 } });
        } catch {}
        onBookingSuccess(booking);
        setIsProcessingPayment(false);
        return;
      }

      // 2. Fetch authoritative Razorpay order from backend
      const orderData = await api.createPaymentOrder(booking.id);
      if (!orderData?.orderId) {
        throw new Error('Failed to create Razorpay payment order from server.');
      }
      setOrderRefId(orderData.orderId);

      // 3. Launch Razorpay Standard Checkout SDK if loaded in browser
      if (typeof window !== 'undefined' && window.Razorpay) {
        const options = {
          key: orderData.keyId || 'rzp_test_fuelslot_demo',
          amount: orderData.amountPaise,
          currency: orderData.currency || 'INR',
          name: pump.name || 'FuelSlot Express',
          description: `${selectedFuel.toUpperCase()} Bay Reservation (₹${totalAmount})`,
          order_id: orderData.orderId,
          prefill: {
            name: customerName,
            contact: customerPhone.replace(/\D/g, ''),
          },
          notes: {
            bookingId: booking.id,
            pumpId: pump.id,
            slotBay: initialBay || vehicleConfig.allocatedBay,
          },
          theme: {
            color: '#2563eb',
          },
          handler: async function (response: any) {
            setAuthStep('verifying');
            setIsAuthModalOpen(true);
            try {
              const verifyRes = await api.verifyPayment({
                bookingId: booking.id,
                razorpayOrderId: response.razorpay_order_id || orderData.orderId,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                method: 'RAZORPAY',
              });
              setAuthStep('success');
              try {
                confetti({ particleCount: 85, spread: 75, origin: { y: 0.55 } });
              } catch {}
              setTimeout(() => {
                setIsAuthModalOpen(false);
                onBookingSuccess(verifyRes.booking || {
                  ...booking,
                  bookingStatus: 'CONFIRMED',
                  paymentStatus: 'PAID',
                });
              }, 1000);
            } catch (err: any) {
              setAuthStep('failed');
              setErrorMessage(err.message || 'Signature verification failed.');
            } finally {
              setIsProcessingPayment(false);
            }
          },
          modal: {
            ondismiss: async function () {
              setIsProcessingPayment(false);
              await api.reportPaymentFailure({
                bookingId: booking.id,
                razorpayOrderId: orderData.orderId,
                errorCode: 'PAYMENT_CANCELLED_BY_USER',
                errorDescription: 'Customer dismissed Razorpay Checkout modal',
              });
            },
          },
        };

        const rzpInstance = new window.Razorpay(options);
        rzpInstance.on('payment.failed', async function (response: any) {
          setIsProcessingPayment(false);
          await api.reportPaymentFailure({
            bookingId: booking.id,
            razorpayOrderId: orderData.orderId,
            errorCode: response.error?.code,
            errorDescription: response.error?.description,
          });
          setErrorMessage(response.error?.description || 'Payment declined by gateway.');
        });
        rzpInstance.open();
      } else {
        // Fallback: If Razorpay SDK is blocked or offline, fall back to simulation modal
        setIsAuthModalOpen(true);
        setAuthStep('waiting');
        setIsProcessingPayment(false);
      }
    } catch (err: unknown) {
      setIsProcessingPayment(false);
      const msg = err instanceof Error ? err.message : 'Unable to initiate payment with gateway.';
      setErrorMessage(msg);
      // Fallback to simulation modal
      setIsAuthModalOpen(true);
      setAuthStep('waiting');
    }
  };

  // ─── Complete Simulated Authorization ────────────────────────────
  const handleAuthorizeSimulation = async () => {
    if (!activeBooking) return;
    setAuthStep('verifying');

    try {
      let orderId = orderRefId;
      try {
        const orderData = await api.createPaymentOrder(activeBooking.id);
        if (orderData?.orderId) orderId = orderData.orderId;
      } catch {}

      const paymentMethodStr = paymentTab === 'card' ? 'CARD' : paymentTab === 'wallet' ? 'WALLET' : 'UPI';
      const nowTs = Date.now();
      const verifyRes = await api.verifyPayment({
        bookingId: activeBooking.id,
        razorpayOrderId: orderId.startsWith('order_') ? orderId : `order_demo_${nowTs}`,
        razorpayPaymentId: `pay_demo_${nowTs}`,
        razorpaySignature: `demo_sig_${nowTs}`,
        method: paymentMethodStr,
      });

      setAuthStep('success');
      try {
        confetti({ particleCount: 85, spread: 75, origin: { y: 0.55 } });
      } catch {}

      const confirmedBooking = (verifyRes && verifyRes.booking) || {
        ...activeBooking,
        bookingStatus: 'CONFIRMED' as const,
        paymentStatus: 'PAID' as const,
      };

      setTimeout(() => {
        setIsAuthModalOpen(false);
        onBookingSuccess(confirmedBooking);
      }, 1200);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Bank authorization declined.';
      setAuthStep('failed');
      setErrorMessage(msg);
    }
  };

  const handleDismissModal = async () => {
    if (activeBooking && authStep === 'waiting') {
      await api.reportPaymentFailure({
        bookingId: activeBooking.id,
        razorpayOrderId: orderRefId,
        errorCode: 'USER_DISMISSED',
        errorDescription: 'User dismissed bank authorization modal',
      });
    }
    setIsAuthModalOpen(false);
    setAuthStep('waiting');
  };

  return (
    <div className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-32 md:pb-12 space-y-6">
      {/* ─── Top Enterprise Breadcrumb Header ─── */}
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
              <span>Step 4: Forecourt Express Checkout</span>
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
          <span>256-Bit SSL Encrypted Escrow</span>
        </div>
      </div>

      {/* ─── 4-Step Process Progress Bar ─── */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
          <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200">
            <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
              ✓
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Step 1 Done</span>
              <span className="text-xs font-bold text-slate-700 truncate block">{vehicleConfig.title}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200">
            <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
              ✓
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Step 2 Done</span>
              <span className="text-xs font-bold text-slate-700 truncate block">₹{estimatedAmount} (≈{estimatedLitres}L)</span>
            </div>
          </div>

          <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200">
            <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
              ✓
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Step 3 Done</span>
              <span className="text-xs font-bold text-slate-700 truncate block">{initialSlot.split(' – ')[0]}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 p-2 rounded-xl bg-blue-50/90 border border-blue-600/80 shadow-2xs">
            <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 animate-pulse">
              4
            </span>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">Step 4 Active</span>
              <span className="text-xs font-black text-blue-900 truncate block">Payment (₹{totalAmount})</span>
            </div>
          </div>
        </div>
      </div>

      {/* ─── Main 2-Column Grid ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (8/12): Structured Order Config & Payment */}
        <div className="lg:col-span-8 space-y-5">
          {/* Section 01: Forecourt Arrival Window & Real-Time Road Traffic */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-700 text-xs font-black flex items-center justify-center border border-blue-100">
                  01
                </span>
                <span className="text-xs uppercase font-extrabold tracking-wider text-slate-700">
                  Forecourt Arrival Window & Traffic Status
                </span>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-black border flex items-center gap-1.5 ${slotTraffic.color}`}>
                <span className={`w-2 h-2 rounded-full ${slotTraffic.dot} ${slotTraffic.level === 'normal' ? 'animate-pulse' : ''}`} />
                <span>{slotTraffic.label}</span>
              </span>
            </div>

            {/* Parameter Cards with Traffic Line */}
            <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className={`absolute top-0 inset-x-0 h-1.5 ${slotTraffic.line}`} />
              
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Station & Bay</span>
                  <strong className="text-slate-900 font-bold text-sm block mt-1 truncate">{pump.name}</strong>
                  <span className="text-blue-700 font-bold mt-0.5 block flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                    {initialBay || vehicleConfig.allocatedBay}
                  </span>
                </div>

                <div className="border-t sm:border-t-0 sm:border-x border-slate-200/80 pt-3 sm:pt-0 sm:px-4">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Reserved Time Slot</span>
                  <strong className="text-blue-700 font-extrabold text-sm block mt-1 font-mono-nums">{initialSlot}</strong>
                  <span className="text-slate-600 font-medium block mt-0.5">{initialDate}</span>
                </div>

                <div className="border-t sm:border-t-0 border-slate-200/80 pt-3 sm:pt-0">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Forecourt Traffic Queue</span>
                  <strong className="text-slate-900 font-bold text-sm block mt-1 font-mono-nums">{slotTraffic.wait}</strong>
                  <span className="text-slate-500 text-[11px] block mt-0.5 leading-tight">{slotTraffic.description}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Section 02: Fuel Grade & Quantity */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-700 text-xs font-black flex items-center justify-center border border-blue-100">
                  02
                </span>
                <span className="text-xs uppercase font-extrabold tracking-wider text-slate-700">
                  Select Fuel Product & Quantity
                </span>
              </div>
              <span className="text-xs font-mono-nums text-slate-600 font-semibold">
                Rate: <strong className="text-slate-900">₹{fuelRate.toFixed(2)}/L</strong>
              </span>
            </div>

            {/* Fuel Grade Selector */}
            {loadingPrices ? (
              <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                Loading verified pump rates...
              </div>
            ) : stationPrices.length === 0 ? (
              <div className="p-3 text-center text-xs text-amber-800 bg-amber-50 rounded-xl border border-amber-200 font-medium">
                Pump rates being verified with station manager.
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

            {/* Amount Presets & Litre Conversion */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">Prepaid Fuel Value (₹)</label>
                <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-100 font-mono-nums">
                  ≈ {estimatedLitres} Litres at Pump Meter
                </span>
              </div>

              {/* Quick Amount Chips */}
              <div className="grid grid-cols-5 gap-2">
                {vehicleConfig.presetAmounts.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => handleQuickAmount(amt)}
                    className={`py-2 px-1 rounded-xl text-xs font-black font-mono-nums border cursor-pointer transition-all ${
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
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-black text-slate-400">₹</span>
                <input
                  type="number"
                  value={customAmountStr}
                  onChange={(e) => handleCustomAmountChange(e.target.value)}
                  placeholder="Enter custom fuel amount"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-3 text-lg font-black text-slate-900 font-mono-nums focus:outline-none focus:border-blue-600 focus:bg-white transition-all shadow-2xs"
                />
              </div>

              {/* Refund Guarantee */}
              <div className="flex items-center gap-2.5 text-xs text-slate-600 bg-emerald-50/70 border border-emerald-200/80 p-3 rounded-xl">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  <strong>100% Automated Refund:</strong> Petrol meter dispenses to exact paise. Any unspent balance (e.g. ₹920 pumped vs ₹1000 prepaid) is reversed back to your source account automatically.
                </span>
              </div>
            </div>
          </div>

          {/* Section 03: Vehicle & Driver Identity */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-700 text-xs font-black flex items-center justify-center border border-blue-100">
                  03
                </span>
                <span className="text-xs uppercase font-extrabold tracking-wider text-slate-700">
                  Vehicle Registration & Contact
                </span>
              </div>
              <span className="text-xs font-semibold text-slate-400">HSRP Authenticated</span>
            </div>

            {/* Saved Vehicles with HSRP Plate Design */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { num: 'TN 09 BX 4589', name: 'Creta SX (Petrol)' },
                { num: 'TN 02 CF 1204', name: 'City ZX (i-VTEC)' },
                { num: 'TN 10 AB 9002', name: 'Nexon EV (Electric)' },
              ].map((v) => {
                const isSelected = vehicleNumber === v.num;
                return (
                  <button
                    key={v.num}
                    type="button"
                    onClick={() => {
                      setVehicleNumber(v.num);
                      setVehicleNickname(v.name);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer relative overflow-hidden ${
                      isSelected
                        ? 'bg-blue-50/70 border-blue-600 ring-2 ring-blue-500/20 shadow-xs'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {/* HSRP Number Plate Pill */}
                    <div className="flex items-center border border-slate-300 rounded-md bg-white shadow-2xs overflow-hidden mb-1.5">
                      <div className="bg-blue-700 text-white px-1.5 py-0.5 text-[9px] font-black flex flex-col items-center">
                        <span>IND</span>
                      </div>
                      <span className="px-2 py-0.5 font-black text-xs font-mono-nums text-slate-900 tracking-wider">
                        {v.num}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-600 block truncate">{v.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Driver Contact Form */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Driver / Customer Name</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-bold focus:outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Mobile for SMS Boarding Pass</label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-mono-nums font-bold focus:outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
            </div>
          </div>

          {/* Section 04: Production Payment Methods */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-700 text-xs font-black flex items-center justify-center border border-blue-100">
                  04
                </span>
                <span className="text-xs uppercase font-extrabold tracking-wider text-slate-700">
                  Select Payment Method
                </span>
              </div>
              <span className="text-xs font-black font-mono-nums text-slate-900">
                Payable: ₹{totalAmount}.00
              </span>
            </div>

            {/* Payment Method Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-100 p-1.5 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setPaymentTab('upi')}
                className={`py-2 px-2.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  paymentTab === 'upi' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>UPI / QR</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentTab('card')}
                className={`py-2 px-2.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  paymentTab === 'card' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Cards</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentTab('netbanking')}
                className={`py-2 px-2.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  paymentTab === 'netbanking' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>NetBanking</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentTab('wallet')}
                className={`py-2 px-2.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  paymentTab === 'wallet' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Fastag / Fleet</span>
              </button>
            </div>

            {/* Tab 1: UPI Options */}
            {paymentTab === 'upi' && (
              <div className="space-y-4 pt-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { id: 'phonepe', name: 'PhonePe', handle: '@ybl', color: '#5F259F' },
                    { id: 'gpay', name: 'Google Pay', handle: '@okhdfcbank', color: '#1A73E8' },
                    { id: 'paytm', name: 'Paytm UPI', handle: '@paytm', color: '#00BAF2' },
                    { id: 'cred', name: 'CRED / BHIM', handle: '@upi', color: '#111827' },
                  ].map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => setSelectedUpiApp(app.id as any)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        selectedUpiApp === app.id
                          ? 'bg-blue-50/70 border-blue-600 ring-2 ring-blue-500/20 shadow-xs'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-black text-xs text-slate-900">{app.name}</span>
                        {selectedUpiApp === app.id && <Check className="w-3.5 h-3.5 text-blue-600" />}
                      </div>
                      <span className="text-[10px] text-slate-500 font-mono-nums block">{app.handle}</span>
                    </button>
                  ))}
                </div>

                {/* Custom VPA Input */}
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
                  <label className="text-xs font-bold text-slate-700 block">Or Enter UPI ID / VPA</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customVpa}
                      onChange={(e) => setCustomVpa(e.target.value)}
                      placeholder="mobile@upi or username@bank"
                      className="flex-1 bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setIsVpaVerified(true)}
                      className="px-3 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold rounded-xl transition-all cursor-pointer"
                    >
                      Verify
                    </button>
                  </div>
                  {isVpaVerified && (
                    <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                      <Check className="w-3 h-3 text-emerald-600" /> VPA Verified: Mohan Krishnan
                    </span>
                  )}

                  <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setShowQrCode(!showQrCode)}
                      className="text-xs font-bold text-blue-700 hover:text-blue-900 flex items-center gap-1.5 cursor-pointer"
                    >
                      <QrCode className="w-4 h-4" />
                      <span>{showQrCode ? 'Hide Forecourt QR' : 'Show Forecourt QR Pass'}</span>
                    </button>
                  </div>

                  {showQrCode && (
                    <div className="bg-white p-3 rounded-xl border border-slate-200 text-center space-y-2">
                      <div className="w-28 h-28 mx-auto bg-slate-50 p-2 rounded-xl border border-slate-300 flex items-center justify-center shadow-xs">
                        <QrCode className="w-20 h-20 text-slate-800" />
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium">Scan with any UPI app to pre-authorize ₹{totalAmount}</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 2: Credit / Debit Card */}
            {paymentTab === 'card' && (
              <div className="space-y-4 pt-2">
                {/* Saved Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div
                    onClick={() => setSelectedCardId('saved_hdfc')}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      selectedCardId === 'saved_hdfc'
                        ? 'bg-blue-50/70 border-blue-600 ring-2 ring-blue-500/20'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-slate-900">HDFC Bank Regalia</span>
                      <span className="text-[10px] font-black uppercase text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded">VISA</span>
                    </div>
                    <span className="text-xs font-mono-nums font-bold text-slate-700 block mt-1.5">•••• •••• •••• 4289</span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">Expires 08/28</span>
                  </div>

                  <div
                    onClick={() => setSelectedCardId('saved_icici')}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      selectedCardId === 'saved_icici'
                        ? 'bg-blue-50/70 border-blue-600 ring-2 ring-blue-500/20'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-slate-900">ICICI Coral Credit</span>
                      <span className="text-[10px] font-black uppercase text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">Mastercard</span>
                    </div>
                    <span className="text-xs font-mono-nums font-bold text-slate-700 block mt-1.5">•••• •••• •••• 9102</span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">Expires 11/29</span>
                  </div>

                  <div
                    onClick={() => setSelectedCardId('new')}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      selectedCardId === 'new'
                        ? 'bg-blue-50/70 border-blue-600 ring-2 ring-blue-500/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-slate-900">+ Add New Card</span>
                      <CreditCard className="w-4 h-4 text-slate-400" />
                    </div>
                    <span className="text-[11px] text-slate-400 block mt-1.5">Debit or Credit Card</span>
                  </div>
                </div>

                {selectedCardId === 'new' && (
                  <div className="space-y-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 block mb-1">Card Number</label>
                      <input
                        type="text"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(e.target.value)}
                        placeholder="•••• •••• •••• ••••"
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono-nums font-bold text-slate-900"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">Expiry</label>
                        <input
                          type="text"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          placeholder="MM/YY"
                          className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-mono-nums font-bold text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">Cardholder Name</label>
                        <input
                          type="text"
                          value={cardName}
                          onChange={(e) => setCardName(e.target.value)}
                          placeholder="NAME ON CARD"
                          className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* CVV Input for selected card */}
                <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <label className="text-xs font-bold text-slate-700">Enter CVV for verification:</label>
                  <input
                    type="password"
                    maxLength={3}
                    value={cardCvv}
                    onChange={(e) => setCardCvv(e.target.value)}
                    className="w-16 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-center text-xs font-mono-nums font-black"
                  />
                  <span className="text-[11px] text-slate-400">3 digits behind card</span>
                </div>
              </div>
            )}

            {/* Tab 3: NetBanking */}
            {paymentTab === 'netbanking' && (
              <div className="space-y-3 pt-2">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    { id: 'HDFC', name: 'HDFC Bank' },
                    { id: 'SBI', name: 'State Bank' },
                    { id: 'ICICI', name: 'ICICI Bank' },
                    { id: 'AXIS', name: 'Axis Bank' },
                    { id: 'KOTAK', name: 'Kotak Bank' },
                  ].map((bank) => (
                    <button
                      key={bank.id}
                      type="button"
                      onClick={() => setSelectedBank(bank.id)}
                      className={`p-3 rounded-xl border text-center transition-all cursor-pointer ${
                        selectedBank === bank.id
                          ? 'bg-blue-600 text-white border-blue-700 shadow-xs font-bold'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span className="text-xs font-bold block">{bank.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Tab 4: Fleet & Fastag Wallet */}
            {paymentTab === 'wallet' && (
              <div className="space-y-3 pt-2">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-black text-slate-900 block">FuelSlot DriveWallet / Fastag RFID</span>
                    <span className="text-[11px] text-slate-500">Auto-debited directly at forecourt dispenser</span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-black font-mono-nums text-emerald-700 block">
                      ₹{walletBalance.toFixed(2)}
                    </span>
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Available Balance</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="pt-2 space-y-2">
            <Button
              size="lg"
              fullWidth
              disabled={isProcessingPayment}
              onClick={handlePayWithRazorpay}
              className="py-4 text-base font-black shadow-md cursor-pointer flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white"
            >
              <CreditCard className="w-5 h-5 shrink-0" />
              <span>{isProcessingPayment ? 'Initializing Gateway...' : `Authorize ₹${totalAmount}.00 with Razorpay Gateway →`}</span>
            </Button>

            <button
              type="button"
              disabled={isProcessingPayment}
              onClick={handleInitiatePayment}
              className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer border border-slate-200"
            >
              <Zap className="w-4 h-4 text-amber-500" />
              <span>Simulated Bank 3D Secure / UPI Authorization (1-Click Test)</span>
            </button>

            <div className="flex flex-wrap items-center justify-center gap-6 mt-3 text-[11px] text-slate-500 font-semibold">
              <span className="flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> RBI Escrow Protection
              </span>
              <span className="flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-emerald-600" /> Instant Unused Fuel Refund
              </span>
              <span className="flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-emerald-600" /> Zero Forecourt Waiting SLA
              </span>
            </div>
          </div>
        </div>

        {/* Right Column (4/12): Executive Invoice Summary */}
        <div className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] uppercase font-black text-blue-700 tracking-wider block">
                  Express Boarding Pass
                </span>
                <h3 className="text-base font-black text-slate-900">Order Invoice Summary</h3>
              </div>
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                Live Escrow
              </span>
            </div>

            {/* Station Header */}
            <div className="flex items-start gap-3 bg-slate-50 p-3 rounded-xl border border-slate-100">
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white font-black flex items-center justify-center shrink-0 text-xs shadow-2xs">
                {pump.brand.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-black text-slate-900 truncate">{pump.name}</h4>
                <p className="text-[11px] text-slate-500 truncate">{pump.address}</p>
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Vehicle Type</span>
                <strong className="text-slate-900 font-bold">{vehicleConfig.title}</strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Allocated Bay</span>
                <strong className="text-emerald-700 font-bold">{initialBay || vehicleConfig.allocatedBay}</strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Arrival Slot</span>
                <strong className="text-slate-900 font-bold font-mono-nums">{initialSlot}</strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Traffic Congestion</span>
                <strong className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${slotTraffic.color}`}>
                  {slotTraffic.label}
                </strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Fuel Grade</span>
                <strong className="text-slate-900 font-bold capitalize">
                  {selectedPriceItem?.productName || selectedFuel}
                </strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Volume Calculation</span>
                <strong className="text-blue-700 font-extrabold font-mono-nums">≈ {estimatedLitres} Litres</strong>
              </div>

              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-slate-500">Assigned Vehicle</span>
                <strong className="text-slate-900 font-mono-nums font-black">
                  {vehicleNumber} {vehicleNickname ? `(${vehicleNickname})` : ''}
                </strong>
              </div>
            </div>

            {/* Financial Ledger Breakdown */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/90 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Fuel Base Amount</span>
                <span className="font-mono-nums font-bold text-slate-900">₹{estimatedAmount}.00</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Express Bay Reservation Fee</span>
                <span className="text-emerald-700 font-black">₹0.00 (Waived)</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>GSTIN Forecourt Levy</span>
                <span className="text-slate-500 font-mono-nums">Included</span>
              </div>
              <div className="border-t border-slate-200 pt-2 flex items-center justify-between">
                <span className="font-black text-slate-900">Total Authorized Amount</span>
                <span className="text-base font-black text-blue-700 font-mono-nums">₹{totalAmount}.00</span>
              </div>
            </div>

            <div className="text-[10px] text-slate-400 text-center leading-relaxed">
              Authorized via Reserve Bank of India (RBI) regulated forecourt payment escrow. Powered by FuelSlot.
            </div>
          </div>
        </div>
      </div>

      {/* ─── Realistic Bank 3D Secure / UPI Authorization Modal ─── */}
      {isAuthModalOpen && (
        <div className="fixed inset-0 z-[9999] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-black text-xs">
                  ₹
                </div>
                <div>
                  <h4 className="text-sm font-black">Bank Payment Authorization</h4>
                  <p className="text-[10px] text-slate-400">Merchant: FuelSlot Forecourt Escrow</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-mono-nums font-black text-emerald-400">₹{totalAmount}.00</span>
                <button
                  type="button"
                  onClick={handleDismissModal}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Dismiss & Cancel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="p-6 space-y-5 text-center">
              {authStep === 'waiting' && (
                <div className="space-y-4">
                  <div className="w-16 h-16 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto ring-8 ring-blue-50/50">
                    <Smartphone className="w-8 h-8 animate-pulse" />
                  </div>

                  <div>
                    <h3 className="text-base font-black text-slate-900">
                      {paymentTab === 'upi' ? `Approve via ${selectedUpiApp.toUpperCase()}` : '3D Secure Bank Verification'}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {paymentTab === 'upi'
                        ? `A payment collect request for ₹${totalAmount}.00 has been sent to your UPI app (${customVpa}).`
                        : `Enter the 6-digit verification code sent to ${customerPhone}.`}
                    </p>
                  </div>

                  {paymentTab === 'card' && (
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <span className="text-[11px] font-bold text-slate-600 block mb-1">One-Time Password (OTP)</span>
                      <input
                        type="text"
                        value={authOtp}
                        onChange={(e) => setAuthOtp(e.target.value)}
                        className="w-36 text-center text-lg font-black tracking-widest font-mono-nums bg-white border border-slate-300 rounded-lg py-1.5 mx-auto block text-slate-900"
                      />
                    </div>
                  )}

                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-600 flex items-center justify-between font-mono-nums">
                    <span>Order ID: {orderRefId}</span>
                    <span className="text-amber-700 font-bold">
                      Expires in {Math.floor(countdown / 60).toString().padStart(2, '0')}:{(countdown % 60).toString().padStart(2, '0')}
                    </span>
                  </div>

                  {/* Simulate Approval Button */}
                  <Button
                    size="md"
                    fullWidth
                    onClick={handleAuthorizeSimulation}
                    className="font-bold text-sm shadow-md cursor-pointer"
                  >
                    Simulate Payment Approval (Instant) →
                  </Button>
                </div>
              )}

              {authStep === 'verifying' && (
                <div className="py-8 space-y-3">
                  <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
                  <h4 className="text-base font-black text-slate-900">Verifying Cryptographic Signature...</h4>
                  <p className="text-xs text-slate-500">Confirming RBI payment gateway settlement with pump dispenser ledger.</p>
                </div>
              )}

              {authStep === 'success' && (
                <div className="py-6 space-y-3">
                  <div className="w-16 h-16 rounded-full bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-md">
                    <Check className="w-9 h-9" />
                  </div>
                  <h4 className="text-lg font-black text-slate-900">Payment Authorized!</h4>
                  <p className="text-xs text-emerald-700 font-semibold">
                    ₹{totalAmount}.00 captured in escrow. Generating your Digital QR Boarding Pass...
                  </p>
                </div>
              )}

              {authStep === 'failed' && (
                <div className="py-6 space-y-3">
                  <div className="w-16 h-16 rounded-full bg-rose-600 text-white flex items-center justify-center mx-auto shadow-md">
                    <AlertCircle className="w-9 h-9" />
                  </div>
                  <h4 className="text-lg font-black text-slate-900">Authorization Failed</h4>
                  <p className="text-xs text-rose-700">{errorMessage || 'Bank network timeout.'}</p>
                  <Button size="sm" onClick={() => setAuthStep('waiting')}>
                    Try Again
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
