import { FuelPriceSource } from '../types';

export const formatPriceSource = (source?: FuelPriceSource | string): string => {
  switch (source) {
    case 'OMC_API':
      return 'Authorized OMC';
    case 'THIRD_PARTY_API':
      return 'Third-Party Verified';
    case 'PUMP_VERIFIED':
      return 'Pump Verified';
    case 'ADMIN_VERIFIED':
      return 'Admin Verified';
    case 'AREA_INDICATIVE':
      return 'Indicative Area Price';
    default:
      return source ? source.replace(/_/g, ' ') : 'Unverified';
  }
};

export const formatVerificationTime = (dateStr?: string): string => {
  if (!dateStr) return 'Update pending';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 'Update pending';
    
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    
    const timeStr = d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    if (isToday) {
      return `Updated today, ${timeStr}`;
    }

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) {
      return `Updated yesterday, ${timeStr}`;
    }

    const dateFormatted = d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
    });
    return `Updated ${dateFormatted}, ${timeStr}`;
  } catch {
    return 'Update pending';
  }
};
