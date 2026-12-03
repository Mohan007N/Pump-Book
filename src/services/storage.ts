import { PumpStation, Booking, StaffMember, NotificationItem, SettlementRecord, FuelType, BookingStatus, VehicleCategory } from '../types';
import { api } from './api';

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

// Background sync with FastAPI Backend (no mock/seed fallbacks)
let isHydrated = false;
async function hydrateFromBackend() {
  try {
    const token = api.getAccessToken();
    const user = api.getStoredUser();
    const role = (user?.role || '').toLowerCase();

    const pumps = await api.getPumps().catch(() => null);
    if (Array.isArray(pumps)) {
      localStorage.setItem(KEYS.PUMPS, JSON.stringify(pumps));
    }

    if (token) {
      const [bookings, notifications] = await Promise.allSettled([
        role === 'customer' ? api.getMyBookings() : api.getBookings(),
        api.getNotifications(),
      ]);

      if (bookings.status === 'fulfilled' && Array.isArray(bookings.value)) {
        localStorage.setItem(KEYS.BOOKINGS, JSON.stringify(bookings.value));
      }
      if (notifications.status === 'fulfilled' && Array.isArray(notifications.value)) {
        localStorage.setItem(KEYS.NOTIFICATIONS, JSON.stringify(notifications.value));
      }

      if (role === 'owner' || role === 'admin' || role === 'platform_operator') {
        const [staff, settlements] = await Promise.allSettled([
          api.getStaff(),
          api.getSettlements(),
        ]);
        if (staff.status === 'fulfilled' && Array.isArray(staff.value)) {
          localStorage.setItem(KEYS.STAFF, JSON.stringify(staff.value));
        }
        if (settlements.status === 'fulfilled' && Array.isArray(settlements.value)) {
          localStorage.setItem(KEYS.SETTLEMENTS, JSON.stringify(settlements.value));
        }
      }
    }

    isHydrated = true;
    notifyListeners();
  } catch (err) {
    console.warn('[Storage] Backend sync error:', err);
  }
}

// Hydrate only when running in browser
if (typeof window !== 'undefined' && api.getAccessToken()) {
  hydrateFromBackend();
}

export const storageService = {
  isHydrated(): boolean {
    return isHydrated;
  },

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
      return [];
    }
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  getPumpById(id: string): PumpStation | undefined {
    return this.getPumps().find(p => p.id === id);
  },

  savePumps(pumps: PumpStation[]) {
    localStorage.setItem(KEYS.PUMPS, JSON.stringify(pumps));
    notifyListeners();
  },

  async approvePump(pumpId: string) {
    const pumps = this.getPumps().map(p => p.id === pumpId ? { ...p, approvalStatus: 'APPROVED' as const } : p);
    this.savePumps(pumps);

    try {
      await api.updatePumpStatus(pumpId, 'APPROVED');
    } catch (e) {
      console.warn('API sync error', e);
    }
  },

  async rejectPump(pumpId: string) {
    const pumps = this.getPumps().map(p => p.id === pumpId ? { ...p, approvalStatus: 'REJECTED' as const } : p);
    this.savePumps(pumps);

    try {
      await api.updatePumpStatus(pumpId, 'REJECTED');
    } catch (e) {
      console.warn('API sync error', e);
    }
  },

  async registerNewPump(newPump: Partial<PumpStation>) {
    const created = await api.registerPump(newPump);
    const pumps = this.getPumps().filter(p => p.id !== created.id);
    pumps.unshift(created);
    this.savePumps(pumps);
    return created;
  },

  // BOOKINGS
  getBookings(): Booking[] {
    const raw = localStorage.getItem(KEYS.BOOKINGS);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveBookings(bookings: Booking[]) {
    localStorage.setItem(KEYS.BOOKINGS, JSON.stringify(bookings));
    notifyListeners();
  },

  getBookingById(id: string): Booking | undefined {
    return this.getBookings().find(b => b.id.toLowerCase() === id.trim().toLowerCase());
  },

  async createBooking(params: {
    pump: PumpStation;
    date: string;
    timeSlot: string;
    fuelType: FuelType;
    estimatedAmount: number;
    customerName?: string;
    customerPhone?: string;
    vehicleNumber?: string;
    vehicleType?: VehicleCategory;
    slotBay?: string;
    paymentMethod: 'UPI' | 'CARD' | 'WALLET' | 'RAZORPAY';
  }): Promise<Booking> {
    const created = await api.createBooking(params);
    const bookings = this.getBookings().filter(b => b.id !== created.id);
    bookings.unshift(created);
    localStorage.setItem(KEYS.BOOKINGS, JSON.stringify(bookings));
    notifyListeners();
    return created;
  },

  async updateBookingStatus(id: string, status: BookingStatus) {
    const updated = await api.updateBookingStatus(id, status);
    const bookings = this.getBookings();
    const idx = bookings.findIndex(b => b.id.toLowerCase() === id.trim().toLowerCase());
    if (idx !== -1 && updated) {
      bookings[idx] = { ...bookings[idx], ...updated };
      localStorage.setItem(KEYS.BOOKINGS, JSON.stringify(bookings));
      notifyListeners();
    }
    return updated;
  },

  async completeFueling(id: string, actualAmount: number, attendantName?: string) {
    const updated = await api.completeFueling(id, actualAmount, attendantName);
    const bookings = this.getBookings();
    const idx = bookings.findIndex(b => b.id.toLowerCase() === id.trim().toLowerCase());
    if (idx !== -1 && updated) {
      bookings[idx] = { ...bookings[idx], ...updated };
      localStorage.setItem(KEYS.BOOKINGS, JSON.stringify(bookings));
      notifyListeners();
    }
    return updated;
  },

  async cancelBooking(id: string) {
    const updated = await api.updateBookingStatus(id, 'CANCELLED');
    const bookings = this.getBookings();
    const idx = bookings.findIndex(b => b.id.toLowerCase() === id.trim().toLowerCase());
    if (idx !== -1 && updated) {
      bookings[idx] = { ...bookings[idx], ...updated };
      localStorage.setItem(KEYS.BOOKINGS, JSON.stringify(bookings));
      notifyListeners();
    }
    return updated;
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
      return [];
    }
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  async addStaffMember(staff: Omit<StaffMember, 'id'>) {
    const created = await api.addStaff(staff);
    const list = this.getStaff();
    list.push(created);
    localStorage.setItem(KEYS.STAFF, JSON.stringify(list));
    notifyListeners();
    return created;
  },

  async removeStaffMember(id: string) {
    await api.removeStaff(id);
    const list = this.getStaff().filter(s => s.id !== id);
    localStorage.setItem(KEYS.STAFF, JSON.stringify(list));
    notifyListeners();
  },

  // NOTIFICATIONS
  getNotifications(): NotificationItem[] {
    const raw = localStorage.getItem(KEYS.NOTIFICATIONS);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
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

  async markAllNotificationsRead() {
    const list = this.getNotifications().map(n => ({ ...n, read: true }));
    localStorage.setItem(KEYS.NOTIFICATIONS, JSON.stringify(list));
    notifyListeners();

    try {
      await api.markAllNotificationsRead();
    } catch (e) {
      console.warn('API sync error', e);
    }
  },

  // SETTLEMENTS
  getSettlements(): SettlementRecord[] {
    const raw = localStorage.getItem(KEYS.SETTLEMENTS);
    if (!raw) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  // SYNC
  async syncFromBackend(): Promise<void> {
    await hydrateFromBackend();
  },

  // RESET (clears client cache; never seeds mock data)
  resetDemoData() {
    localStorage.removeItem(KEYS.PUMPS);
    localStorage.removeItem(KEYS.BOOKINGS);
    localStorage.removeItem(KEYS.STAFF);
    localStorage.removeItem(KEYS.NOTIFICATIONS);
    localStorage.removeItem(KEYS.SETTLEMENTS);
    notifyListeners();
  },
};
