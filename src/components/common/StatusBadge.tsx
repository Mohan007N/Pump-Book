import React from 'react';
import { CheckCircle2, Clock, Fuel, XCircle, AlertTriangle, ShieldCheck, ShieldAlert } from 'lucide-react';
import { BookingStatus } from '../../types';

interface StatusBadgeProps {
  status: BookingStatus | 'APPROVED' | 'PENDING' | 'REJECTED' | 'SUSPENDED' | 'EXTERNAL' | 'OPEN' | 'CLOSED' | 'AVAILABLE' | 'ALMOST_FULL' | 'BOOKED' | 'BLOCKED';
  size?: 'sm' | 'md';
  showIcon?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  size = 'md',
  showIcon = true,
}) => {
  const getStatusConfig = () => {
    switch (status) {
      case 'CONFIRMED':
        return {
          label: 'Confirmed',
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />,
          styles: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        };
      case 'AWAITING_PAYMENT':
        return {
          label: 'Awaiting Payment',
          icon: <Clock className="w-3.5 h-3.5 text-amber-600" />,
          styles: 'bg-amber-50 text-amber-800 border-amber-300',
        };
      case 'HOLDING':
      case 'INITIATED':
        return {
          label: 'Payment Pending',
          icon: <Clock className="w-3.5 h-3.5 text-amber-600" />,
          styles: 'bg-amber-50 text-amber-700 border-amber-200',
        };
      case 'ARRIVING':
        return {
          label: 'Arriving',
          icon: <Clock className="w-3.5 h-3.5 text-amber-600" />,
          styles: 'bg-amber-50 text-amber-700 border-amber-200',
        };
      case 'ARRIVED':
        return {
          label: 'At Forecourt',
          icon: <Clock className="w-3.5 h-3.5 text-blue-600" />,
          styles: 'bg-blue-50 text-blue-700 border-blue-200',
        };
      case 'QR_VALIDATED':
        return {
          label: 'Pass Scanned',
          icon: <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />,
          styles: 'bg-blue-50 text-blue-700 border-blue-200',
        };
      case 'FUELING':
        return {
          label: 'Fueling Now',
          icon: <Fuel className="w-3.5 h-3.5 text-blue-600" />,
          styles: 'bg-blue-50 text-blue-700 border-blue-200',
        };
      case 'COMPLETED':
        return {
          label: 'Completed',
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />,
          styles: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        };
      case 'REFUND_PENDING':
        return {
          label: 'Refund Processing',
          icon: <Clock className="w-3.5 h-3.5 text-amber-600" />,
          styles: 'bg-amber-50 text-amber-700 border-amber-200',
        };
      case 'REFUNDED':
        return {
          label: 'Refunded',
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-slate-600" />,
          styles: 'bg-slate-100 text-slate-700 border-slate-300',
        };
      case 'NO_SHOW':
        return {
          label: 'No Show',
          icon: <AlertTriangle className="w-3.5 h-3.5 text-slate-500" />,
          styles: 'bg-slate-100 text-slate-700 border-slate-200',
        };
      case 'CANCELLED':
        return {
          label: 'Cancelled',
          icon: <XCircle className="w-3.5 h-3.5 text-red-600" />,
          styles: 'bg-red-50 text-red-700 border-red-200',
        };
      case 'EXPIRED':
        return {
          label: 'Expired',
          icon: <AlertTriangle className="w-3.5 h-3.5 text-slate-500" />,
          styles: 'bg-slate-100 text-slate-700 border-slate-200',
        };
      case 'APPROVED':
        return {
          label: 'Approved',
          icon: <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />,
          styles: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        };
      case 'PENDING':
        return {
          label: 'Under Review',
          icon: <Clock className="w-3.5 h-3.5 text-amber-600" />,
          styles: 'bg-amber-50 text-amber-700 border-amber-200',
        };
      case 'REJECTED':
        return {
          label: 'Rejected',
          icon: <ShieldAlert className="w-3.5 h-3.5 text-red-600" />,
          styles: 'bg-red-50 text-red-700 border-red-200',
        };
      case 'SUSPENDED':
        return {
          label: 'Suspended',
          icon: <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />,
          styles: 'bg-amber-50 text-amber-800 border-amber-300',
        };
      case 'EXTERNAL':
        return {
          label: 'External Station',
          icon: <AlertTriangle className="w-3.5 h-3.5 text-slate-600" />,
          styles: 'bg-slate-100 text-slate-700 border-slate-300',
        };
      case 'OPEN':
        return {
          label: 'Open Now',
          icon: <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 inline-block" />,
          styles: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        };
      case 'CLOSED':
        return {
          label: 'Closed',
          icon: <span className="w-1.5 h-1.5 rounded-full bg-red-600 inline-block" />,
          styles: 'bg-red-50 text-red-700 border-red-200',
        };
      case 'AVAILABLE':
        return {
          label: 'Available',
          icon: null,
          styles: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        };
      case 'ALMOST_FULL':
        return {
          label: 'Fast Filling',
          icon: null,
          styles: 'bg-amber-50 text-amber-700 border-amber-200',
        };
      case 'BOOKED':
        return {
          label: 'Booked',
          icon: null,
          styles: 'bg-slate-100 text-slate-500 border-slate-200',
        };
      case 'BLOCKED':
        return {
          label: 'Blocked',
          icon: null,
          styles: 'bg-red-50 text-red-700 border-red-200',
        };
      default:
        return {
          label: status,
          icon: null,
          styles: 'bg-slate-100 text-slate-700 border-slate-200',
        };
    }
  };

  const config = getStatusConfig();
  const sizeClasses = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs font-medium';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border ${config.styles} ${sizeClasses} select-none font-medium`}
    >
      {showIcon && config.icon}
      <span>{config.label}</span>
    </span>
  );
};
