import React from 'react';
import { CheckCircle2, Clock, Fuel, XCircle, AlertTriangle, ShieldCheck, ShieldAlert } from 'lucide-react';
import { BookingStatus } from '../../types';

interface StatusBadgeProps {
  status: BookingStatus | 'APPROVED' | 'PENDING' | 'REJECTED' | 'OPEN' | 'CLOSED' | 'AVAILABLE' | 'ALMOST_FULL' | 'BOOKED' | 'BLOCKED';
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
          icon: <CheckCircle2 className="w-3.5 h-3.5" />,
          styles: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        };
      case 'ARRIVING':
        return {
          label: 'Arriving',
          icon: <Clock className="w-3.5 h-3.5 animate-pulse" />,
          styles: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
        };
      case 'FUELING':
        return {
          label: 'Fueling Now',
          icon: <Fuel className="w-3.5 h-3.5 animate-bounce" />,
          styles: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
        };
      case 'COMPLETED':
        return {
          label: 'Completed',
          icon: <CheckCircle2 className="w-3.5 h-3.5" />,
          styles: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        };
      case 'CANCELLED':
        return {
          label: 'Cancelled',
          icon: <XCircle className="w-3.5 h-3.5" />,
          styles: 'bg-red-500/15 text-red-400 border-red-500/30',
        };
      case 'EXPIRED':
        return {
          label: 'Expired',
          icon: <AlertTriangle className="w-3.5 h-3.5" />,
          styles: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
        };
      case 'APPROVED':
        return {
          label: 'Approved',
          icon: <ShieldCheck className="w-3.5 h-3.5" />,
          styles: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        };
      case 'PENDING':
        return {
          label: 'Under Review',
          icon: <Clock className="w-3.5 h-3.5" />,
          styles: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
        };
      case 'REJECTED':
        return {
          label: 'Rejected',
          icon: <ShieldAlert className="w-3.5 h-3.5" />,
          styles: 'bg-red-500/15 text-red-400 border-red-500/30',
        };
      case 'OPEN':
        return {
          label: 'Open Now',
          icon: <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />,
          styles: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        };
      case 'CLOSED':
        return {
          label: 'Closed',
          icon: <span className="w-2 h-2 rounded-full bg-red-400 inline-block" />,
          styles: 'bg-red-500/15 text-red-400 border-red-500/30',
        };
      case 'AVAILABLE':
        return {
          label: 'Available',
          icon: null,
          styles: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        };
      case 'ALMOST_FULL':
        return {
          label: 'Fast Filling',
          icon: null,
          styles: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
        };
      case 'BOOKED':
        return {
          label: 'Booked',
          icon: null,
          styles: 'bg-slate-700/40 text-slate-400 border-slate-700',
        };
      case 'BLOCKED':
        return {
          label: 'Blocked',
          icon: null,
          styles: 'bg-red-950/40 text-red-400 border-red-900/40',
        };
      default:
        return {
          label: status,
          icon: null,
          styles: 'bg-slate-800 text-slate-300 border-slate-700',
        };
    }
  };

  const config = getStatusConfig();
  const sizeClasses = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs font-semibold';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border ${config.styles} ${sizeClasses} select-none tracking-wide`}
    >
      {showIcon && config.icon}
      <span>{config.label}</span>
    </span>
  );
};
