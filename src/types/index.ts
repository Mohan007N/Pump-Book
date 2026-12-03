export type UserRole = 'customer' | 'attendant' | 'owner';

export type FuelType = 'petrol' | 'diesel' | 'premium' | 'cng';

export type VehicleCategory = 'two_wheeler' | 'four_wheeler' | 'auto_gas' | 'lorry_heavy';

export type FuelPriceSource = 'OMC_API' | 'THIRD_PARTY_API' | 'PUMP_VERIFIED' | 'ADMIN_VERIFIED' | 'AREA_INDICATIVE';

export interface FuelPriceItem {
  priceId: string;
  fuelProductId: string;
  fuelType: string;
  productName: string;
  brand: string;
  unit: string;
  pricePerLitre: number;
  currency: string;
  source: FuelPriceSource;
  sourceReference?: string;
  verifiedAt?: string;
  isIndicative: boolean;
  isStale: boolean;
  displayStatus: string;
}

export interface FuelProduct {
  id: string;
  name: string;
  brand?: string;
  category: 'PETROL' | 'DIESEL' | 'PREMIUM_PETROL' | 'CNG' | 'EV_CHARGING' | 'OTHER';
  unit: string;
  isActive: number;
}

export interface FuelPriceHistoryItem {
  id: string;
  pumpId: string;
  fuelProductId: string;
  productName: string;
  fuelCategory: string;
  unit: string;
  oldPrice: number | null;
  newPrice: number;
  currency: string;
  source: string;
  changedBy?: string;
  sourceReference?: string;
  changedAt: string;
}

export interface PriceAuditLog {
  id: string;
  userId?: string;
  action: string;
  pumpId: string;
  fuelProductId?: string;
  oldValue?: string;
  newValue?: string;
  source?: string;
  timestamp: string;
}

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
  brand: 'HP' | 'IndianOil' | 'Bharat Petroleum' | 'Shell' | string;
  area: string;
  address: string;
  city: string;
  distanceKm: number;
  rating?: number | null;
  totalReviews?: number | null;
  isOpen: boolean | null;
  openHours: string;
  availableSlotsCount: number;
  approxServiceTime: string;
  fuels: FuelType[];
  prices?: Partial<Record<FuelType, number>>;
  fuelPrices?: FuelPriceItem[];
  pricesAvailable?: boolean;
  latitude?: number;
  longitude?: number;
  state?: string;
  country?: string;
  timezone?: string;
  amenities: string[];
  imageUrl: string;
  phone: string;
  approvalStatus: 'APPROVED' | 'PENDING' | 'REJECTED' | 'SUSPENDED' | 'EXTERNAL';
  isPartner?: boolean;
  bookingAvailable?: boolean;
  sourceType?: 'PARTNER' | 'GOOGLE_PLACES' | 'OPENSTREETMAP' | 'EXTERNAL';
  availabilityNote?: string;
  rejectionReason?: string;
  slotCapacity?: number;
  businessDetails?: {
    businessName?: string;
    gstin?: string;
    licenseNumber?: string;
    documents?: string[];
  };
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

export type BookingStatus = 'INITIATED' | 'AWAITING_PAYMENT' | 'CONFIRMED' | 'ARRIVING' | 'ARRIVED' | 'QR_VALIDATED' | 'FUELING' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED' | 'REFUND_PENDING' | 'REFUNDED' | 'NO_SHOW';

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
  paymentMethod: 'UPI' | 'CARD' | 'WALLET' | 'RAZORPAY';
  paymentStatus: 'PAID' | 'REFUNDED' | 'FAILED' | 'AWAITING_PAYMENT' | 'CREATED' | 'EXPIRED' | 'CANCELLED';
  bookingStatus: BookingStatus;
  razorpayOrderId?: string;
  qrPayload: string;
  qrRedeemedAt?: string;
  invoiceNumber?: string;
  createdAt: string;
  slotBay?: string;
  vehicleType?: VehicleCategory;
  vehicleNickname?: string;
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

export type BayStatus = 'AVAILABLE' | 'RESERVED' | 'OCCUPIED' | 'DISPENSING' | 'MAINTENANCE' | 'EMERGENCY_STOP';

export interface BayTelemetry {
  flowRate: number;
  dispensedLitres: number;
  targetLitres: number;
  dispensedAmount: number;
  targetAmount: number;
  nozzleStatus: 'DOCKED' | 'LIFTED' | 'DISPENSING';
  pressureBar: number;
}

export interface BayTurnaround {
  occupiedAt: string | null;
  dispenseStartedAt: string | null;
  targetDurationSeconds: number;
  elapsedSeconds: number;
  slaStatus: 'ON_TRACK' | 'WARNING' | 'BREACHED';
}

export interface ForecourtBay {
  id: string;
  pumpId: string;
  bayNumber: number;
  name: string;
  category: 'EXPRESS' | 'REGULAR' | 'SPECIALTY';
  products: string[];
  nozzleCount: number;
  status: BayStatus;
  currentBooking: {
    id: string;
    customerName: string;
    vehicleNumber: string;
    vehicleType: string;
    fuelType: string;
    litres: number;
    estimatedAmount: number;
    actualAmount?: number;
    timeSlot: string;
    bookingStatus: string;
  } | null;
  assignedAttendant: {
    name: string;
    role: string;
    phone: string;
  };
  telemetry: BayTelemetry;
  turnaround: BayTurnaround;
  updatedAt: string;
}

export interface ForecourtKPIs {
  pumpId: string;
  totalBays: number;
  occupiedBays: number;
  dispensingBays: number;
  availableBays: number;
  currentFlowRateLitresPerMin: number;
  avgTurnaroundMinutes: number;
  queueWaitingCount: number;
  timestamp: string;
}

export interface OutboxEvent {
  id: string;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  payload: any;
  status: 'PENDING' | 'PUBLISHED' | 'FAILED';
  attempts: number;
  error: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface OutboxStats {
  pending: number;
  published: number;
  failed: number;
  total: number;
}
