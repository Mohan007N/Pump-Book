export type UserRole = 'customer' | 'attendant' | 'owner' | 'admin';

export type FuelType = 'petrol' | 'diesel' | 'premium' | 'cng';

export interface FuelInfo {
  type: FuelType;
  name: string;
  code: string;
  pricePerLitre: number;
  color: string;
  badgeBg: string;
}

export interface PumpStation {
  id: string;
  name: string;
  brand: 'HP' | 'IndianOil' | 'Bharat Petroleum' | 'Shell';
  area: string;
  address: string;
  city: string;
  distanceKm: number;
  rating: number;
  totalReviews: number;
  isOpen: boolean;
  openHours: string;
  availableSlotsCount: number;
  approxServiceTime: string;
  fuels: FuelType[];
  prices: Record<FuelType, number>;
  amenities: string[];
  imageUrl: string;
  phone: string;
  approvalStatus: 'APPROVED' | 'PENDING' | 'REJECTED';
}

export type SlotGroup = 'morning' | 'afternoon' | 'evening';
export type SlotStatus = 'AVAILABLE' | 'ALMOST_FULL' | 'BOOKED' | 'BLOCKED';

export interface TimeSlot {
  id: string;
  pumpId: string;
  time: string;
  group: SlotGroup;
  status: SlotStatus;
  capacity: number;
  bookedCount: number;
  durationMin: number;
}

export type BookingStatus = 'CONFIRMED' | 'ARRIVING' | 'FUELING' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';

export interface Booking {
  id: string;
  pumpId: string;
  pumpName: string;
  pumpBrand: string;
  pumpAddress: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  vehicleNumber: string;
  date: string;
  timeSlot: string;
  fuelType: FuelType;
  fuelRate: number;
  estimatedAmount: number;
  estimatedLitres: number;
  convenienceFee: number;
  totalPaid: number;
  paymentMethod: 'UPI' | 'CARD' | 'WALLET';
  paymentStatus: 'PAID' | 'REFUNDED' | 'FAILED';
  bookingStatus: BookingStatus;
  qrPayload: string;
  createdAt: string;
  slotBay?: string;
  actualAmount?: number;
  actualLitres?: number;
  refundAmount?: number;
  completedAt?: string;
  attendantName?: string;
  timeline: {
    status: string;
    time: string;
    completed: boolean;
    description: string;
  }[];
}

export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  role: 'Senior Attendant' | 'Forecourt Cashier' | 'Dispenser Master';
  assignedDispenser: string;
  shift: string;
  status: 'ACTIVE' | 'OFF_DUTY';
  ratings: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  type: 'booking' | 'payment' | 'system' | 'alert';
  bookingId?: string;
}

export interface SettlementRecord {
  id: string;
  date: string;
  pumpName: string;
  totalOrders: number;
  grossAmount: number;
  platformFee: number;
  netPayout: number;
  status: 'SETTLED' | 'PENDING' | 'PROCESSING';
  payoutUtr?: string;
}

export interface PumpRegistrationData {
  pumpName: string;
  brand: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  address: string;
  city: string;
  pincode: string;
  operatingHours: string;
  fuelTypes: FuelType[];
  dispensersCount: number;
  bankAccount: string;
  ifscCode: string;
  upiId: string;
  gstNumber: string;
  licenseNumber: string;
}
