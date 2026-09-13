import { PumpStation, Booking, StaffMember, NotificationItem, SettlementRecord, FuelType, BookingStatus } from '../types';
import { INITIAL_PUMPS, INITIAL_BOOKINGS, INITIAL_STAFF, INITIAL_NOTIFICATIONS, INITIAL_SETTLEMENTS } from './mockData';

const KEYS = {
  PUMPS: 'fuelslot_pumps_v1',
  BOOKINGS: 'fuelslot_bookings_v1',
  STAFF: 'fuelslot_staff_v1',
  NOTIFICATIONS: 'fuelslot_notifications_v1',
  SETTLEMENTS: 'fuelslot_settlements_v1',
  USER_ROLE: 'fuelslot_user_role_v1',
};

type Listener = () => void;
const listeners: Set<Listener> = new Set();

function notifyListeners() {
  listeners.forEach(cb => {
    try {
      cb();
    } catch (e) {
      console.error('Listener callback error', e);
    }
  });
}

export const storageService = {
  subscribe(callback: Listener) {
    listeners.add(callback);
    return () => {
      listeners.delete(callback);
    };
  },

  // PUMPS
  getPumps(): PumpStation[] {
    const raw = localStorage.getItem(KEYS.PUMPS);
    if (!raw) {
      localStorage.setItem(KEYS.PUMPS, JSON.stringify(INITIAL_PUMPS));
      return INITIAL_PUMPS;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return INITIAL_PUMPS;
    }
  },

  getPumpById(id: string): PumpStation | undefined {
    return this.getPumps().find(p => p.id === id);
  },

  savePumps(pumps: PumpStation[]) {
    localStorage.setItem(KEYS.PUMPS, JSON.stringify(pumps));
    notifyListeners();
  },

  approvePump(pumpId: string) {
    const pumps = this.getPumps().map(p => p.id === pumpId ? { ...p, approvalStatus: 'APPROVED' as const } : p);
    this.savePumps(pumps);
  },

  rejectPump(pumpId: string) {
    const pumps = this.getPumps().map(p => p.id === pumpId ? { ...p, approvalStatus: 'REJECTED' as const } : p);
    this.savePumps(pumps);
  },

  registerNewPump(newPump: Partial<PumpStation>) {
    const pumps = this.getPumps();
    const created: PumpStation = {
      id: `pump-${Date.now()}`,
      name: newPump.name || 'New Fuel Station',
      brand: (newPump.brand as any) || 'HP',
      area: newPump.area || 'City Center',
      address: newPump.address || 'Express Highway, Chennai',
      city: newPump.city || 'Chennai',
      distanceKm: 4.0,
      rating: 5.0,
      totalReviews: 1,
      isOpen: true,
      openHours: newPump.openHours || '24 Hours Open',
      availableSlotsCount: 16,
      approxServiceTime: '6-8 mins',
      fuels: newPump.fuels || ['petrol', 'diesel'],
      prices: {
        petrol: 100.75,
        diesel: 92.34,
        premium: 108.50,
        cng: 86.50,
      },
      amenities: ['Air Gauge', 'Clean Restrooms', 'Digital Payment'],
      imageUrl: 'https://images.unsplash.com/photo-1545454675-3531b543be5d?auto=format&fit=crop&w=800&q=80',
      phone: newPump.phone || '+91 98400 00000',
      approvalStatus: 'PENDING',
    };
    pumps.unshift(created);
    this.savePumps(pumps);
    return created;
  },

  // BOOKINGS
  getBookings(): Booking[] {
    const raw = localStorage.getItem(KEYS.BOOKINGS);
    if (!raw) {
      localStorage.setItem(KEYS.BOOKINGS, JSON.stringify(INITIAL_BOOKINGS));
      return INITIAL_BOOKINGS;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return INITIAL_BOOKINGS;
    }
  },

  getBookingById(id: string): Booking | undefined {
    return this.getBookings().find(b => b.id.toLowerCase() === id.trim().toLowerCase());
  },

  createBooking(params: {
    pump: PumpStation;
    date: string;
    timeSlot: string;
    fuelType: FuelType;
    estimatedAmount: number;
    customerName?: string;
    customerPhone?: string;
    vehicleNumber?: string;
    paymentMethod: 'UPI' | 'CARD' | 'WALLET';
  }): Booking {
    const bookings = this.getBookings();
    const id = `FS-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const fuelRate = params.pump.prices[params.fuelType];
    const estimatedLitres = Number((params.estimatedAmount / fuelRate).toFixed(2));
    const convenienceFee = 15;
    const totalPaid = params.estimatedAmount + convenienceFee;

    const newBooking: Booking = {
      id,
      pumpId: params.pump.id,
      pumpName: params.pump.name,
      pumpBrand: params.pump.brand,
      pumpAddress: params.pump.address,
      customerId: 'cust-101',
      customerName: params.customerName || 'Mohan K.',
      customerPhone: params.customerPhone || '+91 98765 43210',
      vehicleNumber: params.vehicleNumber || 'TN 09 BX 4589',
      date: params.date,
      timeSlot: params.timeSlot,
      fuelType: params.fuelType,
      fuelRate,
      estimatedAmount: params.estimatedAmount,
      estimatedLitres,
      convenienceFee,
      totalPaid,
      paymentMethod: params.paymentMethod,
      paymentStatus: 'PAID',
      bookingStatus: 'CONFIRMED',
      qrPayload: `FUELSLOT:${id}|${params.pump.name}|${params.fuelType.toUpperCase()}|${params.estimatedAmount}|CONFIRMED`,
      createdAt: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' + new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      timeline: [
        { status: 'Booked', time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), completed: true, description: 'Slot reserved on FuelSlot' },
        { status: 'Payment Confirmed', time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), completed: true, description: `₹${totalPaid} prepaid via ${params.paymentMethod}` },
        { status: 'QR Pass Generated', time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), completed: true, description: 'Valid for express forecourt entry' },
        { status: 'Awaiting Arrival', time: params.timeSlot, completed: false, description: 'Attendant will scan your QR pass' },
        { status: 'Fueling', time: '--', completed: false, description: 'Express dispenser fueling in progress' },
        { status: 'Completed', time: '--', completed: false, description: 'Final invoice & refund if any' },
      ],
    };

    bookings.unshift(newBooking);
    localStorage.setItem(KEYS.BOOKINGS, JSON.stringify(bookings));
    
    // Also push a notification
    this.addNotification({
      title: `Booking Confirmed: ${id}`,
      message: `Your slot at ${params.pump.name} for ${params.timeSlot} is reserved.`,
      type: 'booking',
    });

    notifyListeners();
    return newBooking;
  },

  updateBookingStatus(id: string, status: BookingStatus) {
    const bookings = this.getBookings();
    const idx = bookings.findIndex(b => b.id.toLowerCase() === id.trim().toLowerCase());
    if (idx !== -1) {
      bookings[idx].bookingStatus = status;
      // Update timeline
      if (status === 'ARRIVING') {
        const item = bookings[idx].timeline.find(t => t.status === 'Awaiting Arrival' || t.status === 'Arriving at Station');
        if (item) {
          item.status = 'Arriving at Station';
          item.completed = true;
          item.time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
      } else if (status === 'FUELING') {
        const item = bookings[idx].timeline.find(t => t.status === 'Fueling');
        if (item) {
          item.completed = true;
          item.time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
      }
      localStorage.setItem(KEYS.BOOKINGS, JSON.stringify(bookings));
      notifyListeners();
    }
  },

  completeFueling(id: string, actualAmount: number, attendantName = 'Ramesh Babu (Bay 1)') {
    const bookings = this.getBookings();
    const idx = bookings.findIndex(b => b.id.toLowerCase() === id.trim().toLowerCase());
    if (idx === -1) return null;

    const b = bookings[idx];
    const actualLitres = Number((actualAmount / b.fuelRate).toFixed(2));
    const refund = Math.max(0, b.estimatedAmount - actualAmount);

    b.actualAmount = actualAmount;
    b.actualLitres = actualLitres;
    b.refundAmount = refund;
    b.bookingStatus = 'COMPLETED';
    b.attendantName = attendantName;
    b.completedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (refund > 0) {
      b.paymentStatus = 'REFUNDED';
    }

    // Update timeline
    b.timeline.forEach(step => {
      step.completed = true;
      if (step.status === 'Fueling') {
        step.description = `${actualLitres}L dispensed (₹${actualAmount})`;
      }
      if (step.status === 'Completed') {
        step.time = b.completedAt!;
        step.description = refund > 0 ? `₹${refund} refunded automatically to source` : 'Fueling completed smoothly';
      }
    });

    localStorage.setItem(KEYS.BOOKINGS, JSON.stringify(bookings));

    this.addNotification({
      title: `Fueling Completed (${b.id})`,
      message: `Dispensed ₹${actualAmount} (${actualLitres}L). ${refund > 0 ? `₹${refund} refund processed.` : 'Thank you!'}`,
      type: 'payment',
    });

    notifyListeners();
    return b;
  },

  cancelBooking(id: string) {
    const bookings = this.getBookings();
    const idx = bookings.findIndex(b => b.id.toLowerCase() === id.trim().toLowerCase());
    if (idx !== -1) {
      bookings[idx].bookingStatus = 'CANCELLED';
      bookings[idx].paymentStatus = 'REFUNDED';
      bookings[idx].refundAmount = bookings[idx].totalPaid;
      localStorage.setItem(KEYS.BOOKINGS, JSON.stringify(bookings));
      this.addNotification({
        title: `Booking Cancelled: ${id}`,
        message: `Your booking was cancelled. Full refund of ₹${bookings[idx].totalPaid} initiated.`,
        type: 'alert',
      });
      notifyListeners();
    }
  },

  // ATTENDANT HELPERS
  getAttendantStats() {
    const bookings = this.getBookings();
    const total = bookings.length;
    const upcoming = bookings.filter(b => b.bookingStatus === 'CONFIRMED').length;
    const arriving = bookings.filter(b => b.bookingStatus === 'ARRIVING' || b.bookingStatus === 'FUELING').length;
    const completed = bookings.filter(b => b.bookingStatus === 'COMPLETED').length;
    return { total, upcoming, arriving, completed };
  },

  // STAFF
  getStaff(): StaffMember[] {
    const raw = localStorage.getItem(KEYS.STAFF);
    if (!raw) {
      localStorage.setItem(KEYS.STAFF, JSON.stringify(INITIAL_STAFF));
      return INITIAL_STAFF;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return INITIAL_STAFF;
    }
  },

  addStaffMember(staff: Omit<StaffMember, 'id'>) {
    const list = this.getStaff();
    const created: StaffMember = {
      ...staff,
      id: `staff-${Date.now()}`,
    };
    list.push(created);
    localStorage.setItem(KEYS.STAFF, JSON.stringify(list));
    notifyListeners();
    return created;
  },

  removeStaffMember(id: string) {
    const list = this.getStaff().filter(s => s.id !== id);
    localStorage.setItem(KEYS.STAFF, JSON.stringify(list));
    notifyListeners();
  },

  // NOTIFICATIONS
  getNotifications(): NotificationItem[] {
    const raw = localStorage.getItem(KEYS.NOTIFICATIONS);
    if (!raw) {
      localStorage.setItem(KEYS.NOTIFICATIONS, JSON.stringify(INITIAL_NOTIFICATIONS));
      return INITIAL_NOTIFICATIONS;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return INITIAL_NOTIFICATIONS;
    }
  },

  addNotification(notif: Omit<NotificationItem, 'id' | 'timestamp' | 'read'>) {
    const list = this.getNotifications();
    list.unshift({
      ...notif,
      id: `notif-${Date.now()}`,
      timestamp: 'Just now',
      read: false,
    });
    localStorage.setItem(KEYS.NOTIFICATIONS, JSON.stringify(list));
    notifyListeners();
  },

  markAllNotificationsRead() {
    const list = this.getNotifications().map(n => ({ ...n, read: true }));
    localStorage.setItem(KEYS.NOTIFICATIONS, JSON.stringify(list));
    notifyListeners();
  },

  // SETTLEMENTS
  getSettlements(): SettlementRecord[] {
    const raw = localStorage.getItem(KEYS.SETTLEMENTS);
    if (!raw) {
      localStorage.setItem(KEYS.SETTLEMENTS, JSON.stringify(INITIAL_SETTLEMENTS));
      return INITIAL_SETTLEMENTS;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return INITIAL_SETTLEMENTS;
    }
  },

  // RESET
  resetDemoData() {
    localStorage.setItem(KEYS.PUMPS, JSON.stringify(INITIAL_PUMPS));
    localStorage.setItem(KEYS.BOOKINGS, JSON.stringify(INITIAL_BOOKINGS));
    localStorage.setItem(KEYS.STAFF, JSON.stringify(INITIAL_STAFF));
    localStorage.setItem(KEYS.NOTIFICATIONS, JSON.stringify(INITIAL_NOTIFICATIONS));
    localStorage.setItem(KEYS.SETTLEMENTS, JSON.stringify(INITIAL_SETTLEMENTS));
    notifyListeners();
  },
};
