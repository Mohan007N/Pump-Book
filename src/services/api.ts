import { PumpStation, Booking, StaffMember, NotificationItem, SettlementRecord, FuelType, BookingStatus } from '../types';

const API_BASE = '/api';

export const api = {
  // PUMPS
  async getPumps(status?: string): Promise<PumpStation[]> {
    const url = status ? `${API_BASE}/pumps?status=${encodeURIComponent(status)}` : `${API_BASE}/pumps`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch pumps: ${res.statusText}`);
    return res.json();
  },

  async getPumpById(id: string): Promise<PumpStation> {
    const res = await fetch(`${API_BASE}/pumps/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`Failed to fetch pump: ${res.statusText}`);
    return res.json();
  },

  async registerPump(data: Partial<PumpStation>): Promise<PumpStation> {
    const res = await fetch(`${API_BASE}/pumps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(`Failed to register pump: ${res.statusText}`);
    return res.json();
  },

  async updatePumpStatus(id: string, status: 'APPROVED' | 'REJECTED'): Promise<PumpStation> {
    const res = await fetch(`${API_BASE}/pumps/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) throw new Error(`Failed to update pump status: ${res.statusText}`);
    return res.json();
  },

  // BOOKINGS
  async getBookings(): Promise<Booking[]> {
    const res = await fetch(`${API_BASE}/bookings`);
    if (!res.ok) throw new Error(`Failed to fetch bookings: ${res.statusText}`);
    return res.json();
  },

  async getBookingById(id: string): Promise<Booking> {
    const res = await fetch(`${API_BASE}/bookings/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`Failed to fetch booking: ${res.statusText}`);
    return res.json();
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
    paymentMethod?: 'UPI' | 'CARD' | 'WALLET';
  }): Promise<Booking> {
    const res = await fetch(`${API_BASE}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) throw new Error(`Failed to create booking: ${res.statusText}`);
    return res.json();
  },

  async verifyQR(qrText: string, currentStationId?: string): Promise<{
    verified: boolean;
    reason: string;
    message: string;
    booking?: Booking;
  }> {
    const res = await fetch(`${API_BASE}/bookings/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qrText, currentStationId }),
    });
    return res.json();
  },

  async updateBookingStatus(id: string, status: BookingStatus): Promise<Booking> {
    const res = await fetch(`${API_BASE}/bookings/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) throw new Error(`Failed to update booking status: ${res.statusText}`);
    return res.json();
  },

  async completeFueling(id: string, actualAmount: number, attendantName?: string): Promise<Booking> {
    const res = await fetch(`${API_BASE}/bookings/${encodeURIComponent(id)}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actualAmount, attendantName }),
    });
    if (!res.ok) throw new Error(`Failed to complete fueling: ${res.statusText}`);
    return res.json();
  },

  // STAFF
  async getStaff(): Promise<StaffMember[]> {
    const res = await fetch(`${API_BASE}/staff`);
    if (!res.ok) throw new Error(`Failed to fetch staff: ${res.statusText}`);
    return res.json();
  },

  async addStaff(staff: Omit<StaffMember, 'id'>): Promise<StaffMember> {
    const res = await fetch(`${API_BASE}/staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(staff),
    });
    if (!res.ok) throw new Error(`Failed to add staff: ${res.statusText}`);
    return res.json();
  },

  async removeStaff(id: string): Promise<void> {
    const res = await fetch(`${API_BASE}/staff/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`Failed to remove staff: ${res.statusText}`);
  },

  // SETTLEMENTS
  async getSettlements(): Promise<SettlementRecord[]> {
    const res = await fetch(`${API_BASE}/settlements`);
    if (!res.ok) throw new Error(`Failed to fetch settlements: ${res.statusText}`);
    return res.json();
  },

  // NOTIFICATIONS
  async getNotifications(): Promise<NotificationItem[]> {
    const res = await fetch(`${API_BASE}/notifications`);
    if (!res.ok) throw new Error(`Failed to fetch notifications: ${res.statusText}`);
    return res.json();
  },

  async markNotificationRead(id: string): Promise<void> {
    await fetch(`${API_BASE}/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    });
  },

  async markAllNotificationsRead(): Promise<void> {
    await fetch(`${API_BASE}/notifications/read-all`, {
      method: 'POST',
    });
  },
};
