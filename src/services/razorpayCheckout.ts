// Shared Razorpay Standard Checkout SDK loader & modal runner
import { api } from './api';
import { Booking } from '../types';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

let scriptPromise: Promise<boolean> | null = null;

export function loadRazorpaySdk(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector('script[src*="checkout.razorpay.com"]');
    if (existing) {
      if (window.Razorpay) {
        resolve(true);
        return;
      }
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export interface LaunchCheckoutParams {
  booking: Booking;
  customerName?: string;
  customerPhone?: string;
  pumpName?: string;
  onVerifying?: () => void;
  onSuccess: (verifiedBooking: Booking) => void;
  onFailure: (message: string, code?: string) => void;
  onDismiss?: () => void;
}

export async function launchRazorpayCheckoutForBooking(params: LaunchCheckoutParams): Promise<{ orderId: string }> {
  const { booking, customerName, customerPhone, pumpName, onVerifying, onSuccess, onFailure, onDismiss } = params;

  const orderData = await api.createPaymentOrder(booking.id);
  if (!orderData?.orderId || !orderData?.keyId) {
    throw new Error('Razorpay payment gateway is not configured on the server.');
  }

  const sdkReady = await loadRazorpaySdk();
  if (!sdkReady || !window.Razorpay) {
    throw new Error('Razorpay Checkout SDK could not be loaded. Check your network or content blocker and retry.');
  }

  return new Promise<{ orderId: string }>((resolve) => {
    let settled = false;

    const rzpInstance = new window.Razorpay({
      key: orderData.keyId,
      amount: orderData.amountPaise,
      currency: orderData.currency || 'INR',
      name: pumpName || booking.pumpName || 'FuelSlot Express',
      description: `${(booking.fuelType || 'Fuel').toUpperCase()} Slot Reservation (₹${booking.totalPaid ?? orderData.amount})`,
      order_id: orderData.orderId,
      prefill: {
        name: customerName || booking.customerName || '',
        contact: (customerPhone || booking.customerPhone || '').replace(/\D/g, ''),
      },
      notes: {
        bookingId: booking.id,
        pumpId: booking.pumpId,
        slotBay: booking.slotBay || '',
      },
      theme: { color: '#2563eb' },
      handler: async (response: any) => {
        if (settled) return;
        settled = true;
        onVerifying?.();
        try {
          const verifyRes = await api.verifyPayment({
            bookingId: booking.id,
            razorpayOrderId: response.razorpay_order_id || orderData.orderId,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
            method: 'RAZORPAY',
          });
          onSuccess(verifyRes.booking);
        } catch (err: unknown) {
          onFailure(err instanceof Error ? err.message : 'Payment signature verification failed.');
        }
      },
      modal: {
        ondismiss: async () => {
          if (settled) return;
          settled = true;
          await api.reportPaymentFailure({
            bookingId: booking.id,
            razorpayOrderId: orderData.orderId,
            errorCode: 'PAYMENT_CANCELLED_BY_USER',
            errorDescription: 'Customer dismissed Razorpay Checkout modal',
          });
          onDismiss?.();
        },
      },
    });

    rzpInstance.on('payment.failed', async (response: any) => {
      if (settled) return;
      settled = true;
      const errCode = response?.error?.code || 'GATEWAY_FAILED';
      const errDesc = response?.error?.description || 'Payment declined by gateway.';
      await api.reportPaymentFailure({
        bookingId: booking.id,
        razorpayOrderId: orderData.orderId,
        errorCode: errCode,
        errorDescription: errDesc,
      });
      onFailure(errDesc, errCode);
    });

    rzpInstance.open();
    resolve({ orderId: orderData.orderId });
  });
}

