import {
  PumpStation,
  Booking,
  StaffMember,
  NotificationItem,
  SettlementRecord,
  FuelType,
  BookingStatus,
  VehicleCategory,
  ForecourtBay,
  ForecourtKPIs,
  OutboxEvent,
  OutboxStats,
  StationApplication,
  StationDocumentItem,
  DuplicateMatchWarning,
  SuperAdminVerificationSummary,
} from '../types';

const API_BASE = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_URL)
  ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api`
  : '/api';

// Token management
let accessToken: string | null = localStorage.getItem('fuelslot_access_token');
let refreshToken: string | null = localStorage.getItem('fuelslot_refresh_token');

function setTokens(access: string, refresh: string) {
  accessToken = access;
  refreshToken = refresh;
  localStorage.setItem('fuelslot_access_token', access);
  localStorage.setItem('fuelslot_refresh_token', refresh);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('fuelslot-auth-changed'));
  }
}

function clearTokens() {
  accessToken = null;
  refreshToken = null;
  localStorage.removeItem('fuelslot_access_token');
  localStorage.removeItem('fuelslot_refresh_token');
  localStorage.removeItem('fuelslot_user');
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('fuelslot-auth-changed'));
  }
}

function authHeaders(isFormData: boolean = false): HeadersInit {
  const headers: Record<string, string> = {};
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }
  return headers;
}

async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const controller = !options.signal && typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? window.setTimeout(() => controller.abort(), 25000) : null;

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      signal: options.signal || controller?.signal,
      headers: { ...authHeaders(isFormData), ...(options.headers || {}) },
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('Request timed out. Check your connection and try again.');
    }
    throw new Error('Unable to reach FuelSlot server. Check your network connection.');
  } finally {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
  }

  // If 401, check if session was superseded by another device
  if (res.status === 401) {
    const cloned = res.clone();
    try {
      const errJson = await cloned.json();
      const errMsg =
        (errJson && errJson.error && typeof errJson.error.message === 'string' && errJson.error.message) ||
        (errJson && typeof errJson.detail === 'string' && errJson.detail) ||
        '';
      if (errMsg.includes('SESSION_TERMINATED')) {
        clearTokens();
        window.dispatchEvent(new CustomEvent('fuelslot:session_terminated', {
          detail: { message: 'Your account was logged in on another device. Only one active device is allowed.' }
        }));
        return res;
      }
    } catch {
      // not json, continue standard refresh
    }

    // Try to refresh token
    if (refreshToken) {
      try {
        const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (refreshRes.ok) {
          const data = await refreshRes.json();
          setTokens(data.accessToken, data.refreshToken);
          // Retry original request with new token
          return fetch(url, {
            ...options,
            headers: { ...authHeaders(isFormData), ...(options.headers || {}) },
          });
        }
      } catch {
        // Refresh failed
      }
      clearTokens();
    }
  }
  return res;
}

export const api = {
  // ─── AUTH ──────────────────────────────────────────────────
  async sendOtp(phone: string) {
    const res = await fetch(`${API_BASE}/auth/otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to send OTP');
    }
    const data = await res.json();
    if (data && data.smsConfigured === false && !data.demoOtp) {
      throw new Error(data.message || 'SMS gateway is NOT CONFIGURED.');
    }
    return data;
  },

  async verifyOtp(phone: string, otp: string, name?: string, portal?: string) {
    const res = await fetch(`${API_BASE}/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, otp, name, portal }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error?.message || 'Invalid or expired OTP');
    }
    const result = await res.json();
    setTokens(result.accessToken, result.refreshToken);
    localStorage.setItem('fuelslot_user', JSON.stringify(result.user));
    return result;
  },
  async register(data: {
    name: string;
    email?: string;
    username?: string;
    phone?: string;
    password: string;
    role?: string;
    inviteCode?: string;
  }) {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Registration failed');
    }
    const result = await res.json();
    setTokens(result.accessToken, result.refreshToken);
    localStorage.setItem('fuelslot_user', JSON.stringify(result.user));
    return result;
  },

  async login(data: { identifier?: string; email?: string; username?: string; password: string; portal?: string }) {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Login failed');
    }
    const result = await res.json();
    setTokens(result.accessToken, result.refreshToken);
    localStorage.setItem('fuelslot_user', JSON.stringify(result.user));
    return result;
  },

  async activateAttendantInvite(data: {
    inviteCode: string;
    email?: string;
    username?: string;
    name?: string;
    phone?: string;
    password: string;
  }) {
    const res = await fetch(`${API_BASE}/auth/attendant/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Invitation activation failed');
    }
    const result = await res.json();
    setTokens(result.accessToken, result.refreshToken);
    localStorage.setItem('fuelslot_user', JSON.stringify(result.user));
    return result;
  },

  async forgotPassword(identifier: string): Promise<{ success: boolean; message: string; resetToken?: string; expiresInMinutes?: number }> {
    const res = await fetch(`${API_BASE}/auth/password/forgot`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Password reset request failed');
    }
    return res.json();
  },

  async resetPassword(token: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    const res = await fetch(`${API_BASE}/auth/password/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Password reset failed');
    }
    return res.json();
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    const res = await authFetch(`${API_BASE}/auth/password/change`, {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Password update failed');
    }
    return res.json();
  },

  async getProfile() {
    const res = await authFetch(`${API_BASE}/auth/me`);
    if (!res.ok) throw new Error('Failed to fetch profile');
    return res.json();
  },

  async updateProfile(data: { name?: string; email?: string }) {
    const res = await authFetch(`${API_BASE}/auth/me`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || 'Failed to update profile');
    }
    const updated = await res.json();
    localStorage.setItem('fuelslot_user', JSON.stringify(updated));
    return updated;
  },

  async logout() {
    if (accessToken) {
      try {
        await fetch(`${API_BASE}/auth/logout`, {
          method: 'POST',
          headers: authHeaders(),
        });
      } catch {
        // Always clear client tokens even if server is unreachable
      }
    }
    clearTokens();
  },

  isAuthenticated(): boolean {
    return !!accessToken;
  },

  getAccessToken(): string | null {
    return accessToken;
  },

  getStoredUser() {
    const stored = localStorage.getItem('fuelslot_user');
    return stored ? JSON.parse(stored) : null;
  },

  // ─── PUMPS ─────────────────────────────────────────────────
  async getPumps(status?: string): Promise<PumpStation[]> {
    const url = status ? `${API_BASE}/pumps?status=${encodeURIComponent(status)}` : `${API_BASE}/pumps`;
    const res = await authFetch(url);
    if (!res.ok) throw new Error(`Failed to fetch pumps: ${res.statusText}`);
    return res.json();
  },

  async getMyPumps(): Promise<PumpStation[]> {
    const res = await authFetch(`${API_BASE}/pumps/mine`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || `Failed to fetch station profile: ${res.statusText}`);
    }
    return res.json();
  },

  async getPumpById(id: string): Promise<PumpStation> {
    const res = await authFetch(`${API_BASE}/pumps/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`Failed to fetch pump: ${res.statusText}`);
    return res.json();
  },

  async registerPump(data: Partial<PumpStation> & {
    businessName?: string;
    gstin?: string;
    licenseNumber?: string;
    documents?: string[];
    slotCapacity?: number;
    state?: string;
    country?: string;
  }): Promise<PumpStation> {
    const res = await authFetch(`${API_BASE}/pumps`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || `Failed to register pump: ${res.statusText}`);
    }
    return res.json();
  },

  async updatePumpStatus(id: string, status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED', reason?: string): Promise<PumpStation> {
    const res = await authFetch(`${API_BASE}/pumps/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...(reason ? { reason } : {}) }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || `Failed to update pump status: ${res.statusText}`);
    }
    return res.json();
  },

  async searchPumps(filters: { brand?: string; fuelType?: string; isOpen?: boolean; city?: string }): Promise<PumpStation[]> {
    const params = new URLSearchParams();
    if (filters.brand) params.set('brand', filters.brand);
    if (filters.fuelType) params.set('fuelType', filters.fuelType);
    if (filters.isOpen !== undefined) params.set('isOpen', String(filters.isOpen));
    if (filters.city) params.set('city', filters.city);
    const res = await authFetch(`${API_BASE}/pumps/search?${params}`);
    if (!res.ok) throw new Error('Failed to search pumps');
    return res.json();
  },

  async getNearbyPumps(params: {
    lat: number;
    lng: number;
    radiusKm?: number;
    fuelType?: string;
    isOpen?: boolean;
    limit?: number;
  }): Promise<PumpStation[]> {
    const q = new URLSearchParams();
    q.set('lat', String(params.lat));
    q.set('lng', String(params.lng));
    if (params.radiusKm !== undefined) q.set('radiusKm', String(params.radiusKm));
    if (params.fuelType) q.set('fuelType', params.fuelType);
    if (params.isOpen !== undefined) q.set('isOpen', String(params.isOpen));
    if (params.limit !== undefined) q.set('limit', String(params.limit));
    const res = await authFetch(`${API_BASE}/pumps/nearby?${q}`);
    if (!res.ok) throw new Error(`Failed to fetch nearby pumps: ${res.statusText}`);
    return res.json();
  },

  async discoverNearbyPumps(params: {
    lat: number;
    lng: number;
    radiusKm?: number;
    fuelType?: string;
    isOpen?: boolean;
    includeExternal?: boolean;
    limit?: number;
  }): Promise<{
    stations: PumpStation[];
    count: number;
    partnerCount: number;
    externalCount: number;
    radiusKm: number;
    center: { latitude: number; longitude: number };
    diagnostics: {
      googlePlaces?: { status: string; count: number; message: string };
      openStreetMap?: { status: string; count: number; message: string };
      degraded?: boolean;
      cached?: boolean;
      summary?: string;
    };
  }> {
    const q = new URLSearchParams();
    q.set('lat', String(params.lat));
    q.set('lng', String(params.lng));
    if (params.radiusKm !== undefined) q.set('radiusKm', String(params.radiusKm));
    if (params.fuelType) q.set('fuelType', params.fuelType);
    if (params.isOpen !== undefined) q.set('isOpen', String(params.isOpen));
    if (params.includeExternal !== undefined) q.set('includeExternal', String(params.includeExternal));
    if (params.limit !== undefined) q.set('limit', String(params.limit));
    q.set('includeMeta', 'true');
    const res = await authFetch(`${API_BASE}/pumps/nearby?${q}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || `Failed to discover nearby stations (${res.status})`);
    }
    return res.json();
  },

  async getBookings(customerId?: string): Promise<Booking[]> {
    const query = customerId ? `?customerId=${encodeURIComponent(customerId)}` : '';
    const res = await authFetch(`${API_BASE}/bookings${query}`);
    if (!res.ok) throw new Error(`Failed to fetch bookings: ${res.statusText}`);
    return res.json();
  },

  async getMyBookings(tab: string = 'all', page: number = 1, limit: number = 50): Promise<{
    bookings: Booking[];
    total: number;
    page: number;
    limit: number;
    stats: { all: number; upcoming: number; completed: number; cancelled: number };
  }> {
    const q = new URLSearchParams({ tab, page: String(page), limit: String(limit) });
    const res = await authFetch(`${API_BASE}/bookings/me?${q}`);
    if (!res.ok) throw new Error(`Failed to fetch my bookings: ${res.statusText}`);
    return res.json();
  },

  async getBookingById(id: string): Promise<Booking> {
    const res = await authFetch(`${API_BASE}/bookings/${encodeURIComponent(id)}`);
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
    vehicleType?: VehicleCategory;
    slotBay?: string;
    paymentMethod?: 'UPI' | 'CARD' | 'WALLET' | 'RAZORPAY';
  }): Promise<Booking> {
    const res = await authFetch(`${API_BASE}/bookings`, {
      method: 'POST',
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error?.message || 'Failed to create booking');
    }
    return res.json();
  },

  async verifyQR(qrText: string, currentStationId?: string): Promise<{
    verified: boolean;
    reason: string;
    message: string;
    booking?: Booking;
  }> {
    const res = await authFetch(`${API_BASE}/bookings/verify`, {
      method: 'POST',
      body: JSON.stringify({ qrText, currentStationId }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || `QR verification failed (${res.status})`);
    }
    return res.json();
  },

  async updateBookingStatus(id: string, status: BookingStatus): Promise<Booking> {
    const res = await authFetch(`${API_BASE}/bookings/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (!res.ok) throw new Error(`Failed to update booking status: ${res.statusText}`);
    return res.json();
  },

  async completeFueling(id: string, actualAmount: number, attendantName?: string): Promise<Booking> {
    const res = await authFetch(`${API_BASE}/bookings/${encodeURIComponent(id)}/complete`, {
      method: 'POST',
      body: JSON.stringify({ actualAmount, attendantName }),
    });
    if (!res.ok) throw new Error(`Failed to complete fueling: ${res.statusText}`);
    return res.json();
  },

  async cancelBooking(id: string): Promise<Booking> {
    const res = await authFetch(`${API_BASE}/bookings/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error(`Failed to cancel booking: ${res.statusText}`);
    return res.json();
  },

  async getForecourQueue(pumpId: string): Promise<Booking[]> {
    return this.getForecourtQueue(pumpId);
  },

  async getForecourtQueue(pumpId: string): Promise<Booking[]> {
    const res = await authFetch(`${API_BASE}/bookings/queue/${encodeURIComponent(pumpId)}`);
    if (!res.ok) throw new Error('Failed to fetch queue');
    return res.json();
  },

  async getQueue(pumpId: string): Promise<Booking[]> {
    return this.getForecourtQueue(pumpId);
  },

  // ─── FORECOURT BAYS & TELEMETRY ───────────────────────────
  async getForecourtBays(pumpId: string): Promise<ForecourtBay[]> {
    const res = await authFetch(`${API_BASE}/forecourt/bays/${encodeURIComponent(pumpId)}`);
    if (!res.ok) throw new Error('Failed to fetch forecourt bays');
    return res.json();
  },

  async getForecourtKPIs(pumpId: string): Promise<ForecourtKPIs> {
    const res = await authFetch(`${API_BASE}/forecourt/kpis/${encodeURIComponent(pumpId)}`);
    if (!res.ok) throw new Error('Failed to fetch forecourt KPIs');
    return res.json();
  },

  async dispatchBayAction(
    pumpId: string,
    bayId: string,
    action: string,
    payload?: { bookingId?: string; notes?: string }
  ): Promise<ForecourtBay> {
    const res = await authFetch(`${API_BASE}/forecourt/bays/${encodeURIComponent(pumpId)}/${encodeURIComponent(bayId)}/action`, {
      method: 'POST',
      body: JSON.stringify({ action, ...payload }),
    });
    if (!res.ok) throw new Error(`Failed to execute bay action: ${res.statusText}`);
    return res.json();
  },

  async updateBayTelemetry(
    pumpId: string,
    bayId: string,
    telemetry: { flowRate?: number; dispensedLitres?: number; dispensedAmount?: number; nozzleStatus?: string }
  ): Promise<ForecourtBay> {
    const res = await authFetch(`${API_BASE}/forecourt/bays/${encodeURIComponent(pumpId)}/${encodeURIComponent(bayId)}/telemetry`, {
      method: 'POST',
      body: JSON.stringify(telemetry),
    });
    if (!res.ok) throw new Error(`Failed to update bay telemetry: ${res.statusText}`);
    return res.json();
  },

  // ─── OUTBOX WORKER CONTROL ────────────────────────────────
  async getOutboxStatus(): Promise<{ stats: OutboxStats; workerStatus: string; intervalSeconds: number }> {
    const res = await authFetch(`${API_BASE}/forecourt/outbox/status`);
    if (!res.ok) throw new Error('Failed to fetch outbox status');
    return res.json();
  },

  async getRecentOutboxEvents(limit: number = 20): Promise<OutboxEvent[]> {
    const res = await authFetch(`${API_BASE}/forecourt/outbox/events?limit=${limit}`);
    if (!res.ok) throw new Error('Failed to fetch outbox events');
    return res.json();
  },

  async flushOutbox(): Promise<{ success: boolean; processedCount: number; message: string }> {
    const res = await authFetch(`${API_BASE}/forecourt/outbox/flush`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Failed to flush outbox events');
    return res.json();
  },

  // ─── SLOTS ─────────────────────────────────────────────────
  async getAvailableSlots(pumpId: string, date?: string) {
    const params = date ? `?date=${encodeURIComponent(date)}` : '';
    const res = await authFetch(`${API_BASE}/slots/${encodeURIComponent(pumpId)}${params}`);
    if (!res.ok) throw new Error('Failed to fetch slots');
    return res.json();
  },

  // ─── STAFF ─────────────────────────────────────────────────
  async getStaff(pumpId?: string): Promise<StaffMember[]> {
    const q = pumpId ? `?pumpId=${encodeURIComponent(pumpId)}` : '';
    const res = await authFetch(`${API_BASE}/staff${q}`);
    if (!res.ok) throw new Error(`Failed to fetch staff: ${res.statusText}`);
    return res.json();
  },

  async addStaff(staff: Omit<StaffMember, 'id'> & {
    pumpId?: string;
    email?: string;
    username?: string;
    password?: string;
  }): Promise<StaffMember & { inviteCode?: string }> {
    const res = await authFetch(`${API_BASE}/staff`, {
      method: 'POST',
      body: JSON.stringify(staff),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || `Failed to add staff: ${res.statusText}`);
    }
    return res.json();
  },

  async removeStaff(id: string): Promise<void> {
    const res = await authFetch(`${API_BASE}/staff/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`Failed to remove staff: ${res.statusText}`);
  },

  async deleteStaff(id: string): Promise<void> {
    return this.removeStaff(id);
  },

  // ─── SETTLEMENTS ──────────────────────────────────────────
  async getSettlements(pumpId?: string): Promise<SettlementRecord[]> {
    const q = pumpId ? `?pumpId=${encodeURIComponent(pumpId)}` : '';
    const res = await authFetch(`${API_BASE}/settlements${q}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || `Failed to fetch settlements: ${res.statusText}`);
    }
    return res.json();
  },

  // ─── NOTIFICATIONS ────────────────────────────────────────
  async getNotifications(): Promise<NotificationItem[]> {
    const res = await authFetch(`${API_BASE}/notifications`);
    if (!res.ok) throw new Error(`Failed to fetch notifications: ${res.statusText}`);
    return res.json();
  },

  async markNotificationRead(id: string): Promise<void> {
    await authFetch(`${API_BASE}/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    });
  },

  async markAllNotificationsRead(): Promise<void> {
    await authFetch(`${API_BASE}/notifications/read-all`, {
      method: 'POST',
    });
  },

  async getUnreadNotificationCount(): Promise<number> {
    const res = await authFetch(`${API_BASE}/notifications/unread-count`);
    if (!res.ok) return 0;
    const data = await res.json();
    return data.count;
  },

  // ─── ADMIN ─────────────────────────────────────────────────
  async getAdminMetrics() {
    const res = await authFetch(`${API_BASE}/admin/metrics`);
    if (!res.ok) throw new Error('Failed to fetch admin metrics');
    return res.json();
  },

  async getPendingPumps(): Promise<PumpStation[]> {
    const res = await authFetch(`${API_BASE}/admin/pumps/pending`);
    if (!res.ok) throw new Error('Failed to fetch pending pumps');
    return res.json();
  },

  async getAdminUsers(): Promise<Array<{
    id: string;
    name: string;
    email?: string | null;
    username?: string | null;
    phone: string;
    role: string;
    pumpId?: string | null;
    isActive: boolean;
    createdAt?: string | null;
    lastLoginAt?: string | null;
  }>> {
    const res = await authFetch(`${API_BASE}/admin/users`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to fetch platform users');
    }
    return res.json();
  },

  async updateAdminUserStatus(userId: string, isActive: boolean) {
    const res = await authFetch(`${API_BASE}/admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to update user status');
    }
    return res.json();
  },

  async getAdminStaff(pumpId?: string): Promise<Array<{
    id: string;
    name: string;
    phone?: string;
    email?: string | null;
    pumpId: string;
    pumpName?: string;
    role: string;
    shift?: string | null;
    assignedDispenser?: string | null;
    ratings?: number;
    status: string;
    userId?: string | null;
  }>> {
    const url = pumpId
      ? `${API_BASE}/admin/staff?pumpId=${encodeURIComponent(pumpId)}`
      : `${API_BASE}/admin/staff`;
    const res = await authFetch(url);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to fetch station staff');
    }
    return res.json();
  },

  async getAdminPayments(limit: number = 200): Promise<Array<Record<string, any>>> {
    const res = await authFetch(`${API_BASE}/admin/payments?limit=${encodeURIComponent(String(limit))}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to fetch payment records');
    }
    return res.json();
  },

  async getAdminRefunds(limit: number = 200): Promise<Array<Record<string, any>>> {
    const res = await authFetch(`${API_BASE}/admin/refunds?limit=${encodeURIComponent(String(limit))}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to fetch refund records');
    }
    return res.json();
  },

  // ─── FUEL PRICES (DYNAMIC BACKEND-DRIVEN) ─────────────────
  async getPumpFuelPrices(pumpId: string) {
    const res = await authFetch(`${API_BASE}/v1/pumps/${encodeURIComponent(pumpId)}/fuel-prices`);
    if (!res.ok) throw new Error('Failed to fetch pump fuel prices');
    return res.json();
  },

  async getPumpFuelPriceHistory(pumpId: string, fuelProductId?: string) {
    const url = fuelProductId
      ? `${API_BASE}/v1/pumps/${encodeURIComponent(pumpId)}/fuel-prices/history?fuelProductId=${encodeURIComponent(fuelProductId)}`
      : `${API_BASE}/v1/pumps/${encodeURIComponent(pumpId)}/fuel-prices/history`;
    const res = await authFetch(url);
    if (!res.ok) throw new Error('Failed to fetch price history');
    return res.json();
  },

  async createPumpFuelPrice(pumpId: string, data: { fuelProductId: string; pricePerUnit: number; source?: string; sourceReference?: string }) {
    const res = await authFetch(`${API_BASE}/v1/pumps/${encodeURIComponent(pumpId)}/fuel-prices`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error?.message || 'Failed to update fuel price');
    }
    return res.json();
  },

  async updatePumpFuelPrice(pumpId: string, priceId: string, data: { pricePerUnit: number; source?: string; sourceReference?: string }) {
    const res = await authFetch(`${API_BASE}/v1/pumps/${encodeURIComponent(pumpId)}/fuel-prices/${encodeURIComponent(priceId)}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error?.message || 'Failed to update fuel price');
    }
    return res.json();
  },

  async getFuelProducts() {
    const res = await authFetch(`${API_BASE}/v1/fuel-products`);
    if (!res.ok) throw new Error('Failed to fetch fuel products');
    return res.json();
  },

  async getNearbyPumpsWithPrices(lat?: number, lng?: number, radiusKm?: number, city?: string) {
    const params = new URLSearchParams();
    if (lat !== undefined) params.append('lat', String(lat));
    if (lng !== undefined) params.append('lng', String(lng));
    if (radiusKm !== undefined) params.append('radiusKm', String(radiusKm));
    if (city) params.append('city', city);

    const res = await authFetch(`${API_BASE}/v1/pumps/nearby?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch nearby pumps with prices');
    return res.json();
  },

  async adminGetFuelPrices(filters: { pumpId?: string; city?: string; brand?: string; category?: string; source?: string } = {}) {
    const params = new URLSearchParams();
    if (filters.pumpId) params.append('pumpId', filters.pumpId);
    if (filters.city) params.append('city', filters.city);
    if (filters.brand) params.append('brand', filters.brand);
    if (filters.category) params.append('category', filters.category);
    if (filters.source) params.append('source', filters.source);

    const res = await authFetch(`${API_BASE}/v1/admin/fuel-prices?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch admin fuel prices');
    return res.json();
  },

  async adminVerifyFuelPrice(priceId: string, approve: boolean = true) {
    const endpoint = approve ? 'verify' : 'reject';
    const res = await authFetch(`${API_BASE}/v1/admin/fuel-prices/${encodeURIComponent(priceId)}/${endpoint}`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Failed to verify/reject price');
    return res.json();
  },

  async adminOverrideFuelPrice(priceId: string, pricePerUnit: number, reason?: string) {
    const res = await authFetch(`${API_BASE}/v1/admin/fuel-prices/${encodeURIComponent(priceId)}/override`, {
      method: 'POST',
      body: JSON.stringify({ pricePerUnit, reason }),
    });
    if (!res.ok) throw new Error('Failed to override price');
    return res.json();
  },

  async adminGetPriceAuditLogs(pumpId?: string) {
    const url = pumpId
      ? `${API_BASE}/v1/admin/fuel-prices/audit-logs?pumpId=${encodeURIComponent(pumpId)}`
      : `${API_BASE}/v1/admin/fuel-prices/audit-logs`;
    const res = await authFetch(url);
    if (!res.ok) throw new Error('Failed to fetch price audit logs');
    return res.json();
  },

  // ─── PAYMENTS (RAZORPAY) ──────────────────────────────────
  async getPaymentConfig(): Promise<{
    gatewayConfigured: boolean;
    paymentMode: string;
    currency: string;
    keyId: string | null;
  }> {
    const res = await fetch(`${API_BASE}/payments/config`);
    if (!res.ok) {
      return { gatewayConfigured: false, paymentMode: 'test', currency: 'INR', keyId: null };
    }
    return res.json();
  },

  async reconcileBookingPayment(bookingId: string): Promise<{
    reconciled: boolean;
    paid: boolean;
    booking: Booking;
    payment?: any;
  }> {
    const res = await authFetch(`${API_BASE}/payments/booking/${encodeURIComponent(bookingId)}/reconcile`, {
      method: 'POST',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Unable to verify payment status with server');
    }
    return res.json();
  },

  async createPaymentOrder(bookingId: string) {
    const res = await authFetch(`${API_BASE}/payments/create-order`, {
      method: 'POST',
      body: JSON.stringify({ bookingId }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to create payment order');
    }
    return res.json();
  },

  async verifyPayment(payload: {
    bookingId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
    method?: string;
  }) {
    const res = await authFetch(`${API_BASE}/payments/verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Payment verification failed');
    }
    return res.json();
  },

  async reportPaymentFailure(payload: {
    bookingId: string;
    razorpayOrderId?: string;
    errorCode?: string;
    errorDescription?: string;
  }) {
    const res = await authFetch(`${API_BASE}/payments/fail`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return res.json().catch(() => null);
  },

  async getPaymentForBooking(bookingId: string) {
    const res = await authFetch(`${API_BASE}/payments/booking/${encodeURIComponent(bookingId)}`);
    if (!res.ok) return null;
    return res.json();
  },

  async refundPayment(payload: { bookingId: string; refundAmount?: number; reason?: string }) {
    const res = await authFetch(`${API_BASE}/payments/refund`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Refund failed');
    }
    return res.json();
  },

  // ─── HEALTH ────────────────────────────────────────────────
  async getHealth() {
    const res = await fetch(`${API_BASE}/health`);
    return res.json();
  },

  // ─── GEOLOCATION ───────────────────────────────────────────
  async detectLocation() {
    const res = await fetch(`${API_BASE}/geolocation/detect`);
    if (!res.ok) throw new Error('Failed to detect location from network');
    return res.json();
  },

  async reverseGeocode(lat: number, lon: number) {
    const res = await fetch(`${API_BASE}/geolocation/reverse?lat=${lat}&lon=${lon}`);
    if (!res.ok) throw new Error('Failed to reverse geocode coordinates');
    return res.json();
  },

  async searchPlaces(q: string, limit = 6) {
    const res = await fetch(`${API_BASE}/geolocation/search?q=${encodeURIComponent(q)}&limit=${limit}`);
    if (!res.ok) return [];
    return res.json();
  },

  // ─── STATION REGISTRATION, CLAIMS & SUPER ADMIN VERIFICATION ───────
  async checkStationDuplicates(payload: {
    stationName: string;
    address: string;
    latitude: number;
    longitude: number;
    googlePlaceId?: string | null;
  }): Promise<{
    hasBlockingDuplicate: boolean;
    blockingReason?: string | null;
    warnings: DuplicateMatchWarning[];
  }> {
    const res = await authFetch(`${API_BASE}/station-applications/check-duplicates`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Duplicate check failed');
    }
    return res.json();
  },

  async searchDiscoverableStations(
    query: string,
    lat?: number,
    lng?: number
  ): Promise<{ stations: PumpStation[]; diagnostics?: { status: string; message: string } }> {
    const q = new URLSearchParams();
    q.set('q', query);
    if (lat !== undefined) q.set('lat', String(lat));
    if (lng !== undefined) q.set('lng', String(lng));
    const res = await authFetch(`${API_BASE}/station-applications/discover-search?${q}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Station search failed');
    }
    return res.json();
  },

  async submitNewStationRegistration(payload: Record<string, any>): Promise<StationApplication> {
    const res = await authFetch(`${API_BASE}/station-applications/register`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to submit station registration');
    }
    return res.json();
  },

  async submitExistingStationClaim(payload: Record<string, any>): Promise<StationApplication> {
    const res = await authFetch(`${API_BASE}/station-applications/claim`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to submit station claim');
    }
    return res.json();
  },

  async getMyStationApplications(): Promise<StationApplication[]> {
    const res = await authFetch(`${API_BASE}/station-applications/my`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to fetch station applications');
    }
    return res.json();
  },

  async uploadStationDocument(
    applicationId: string,
    docType: string,
    file: File
  ): Promise<StationDocumentItem> {
    const form = new FormData();
    form.append('docType', docType);
    form.append('file', file);
    const res = await authFetch(`${API_BASE}/station-applications/${encodeURIComponent(applicationId)}/documents`, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to upload document');
    }
    return res.json();
  },

  async fetchPrivateDocumentBlobUrl(applicationId: string, docId: string): Promise<string> {
    const res = await authFetch(
      `${API_BASE}/station-applications/${encodeURIComponent(applicationId)}/documents/${encodeURIComponent(docId)}`
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Unable to download document');
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  async getStationApplication(applicationId: string): Promise<StationApplication> {
    const res = await authFetch(`${API_BASE}/station-applications/${encodeURIComponent(applicationId)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to load station application details');
    }
    return res.json();
  },

  async resubmitStationApplication(
    applicationId: string,
    payload: Record<string, any>
  ): Promise<StationApplication> {
    const res = await authFetch(`${API_BASE}/station-applications/${encodeURIComponent(applicationId)}/resubmit`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to resubmit application');
    }
    return res.json();
  },

  async withdrawStationApplication(applicationId: string, reason?: string): Promise<StationApplication> {
    const res = await authFetch(`${API_BASE}/station-applications/${encodeURIComponent(applicationId)}/withdraw`, {
      method: 'POST',
      body: JSON.stringify(reason ? { reason } : {}),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to withdraw application');
    }
    return res.json();
  },

  async getSuperAdminVerificationSummary(): Promise<SuperAdminVerificationSummary> {
    const res = await authFetch(`${API_BASE}/super-admin/summary`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to load verification metrics');
    }
    return res.json();
  },

  async listVerificationApplications(params?: {
    status?: string;
    type?: string;
    search?: string;
  }): Promise<StationApplication[]> {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.type) q.set('type', params.type);
    if (params?.search) q.set('search', params.search);
    const qs = q.toString();
    const res = await authFetch(`${API_BASE}/super-admin/applications${qs ? `?${qs}` : ''}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to load verification applications');
    }
    return res.json();
  },

  async startApplicationReview(applicationId: string, notes?: string): Promise<StationApplication> {
    const res = await authFetch(`${API_BASE}/super-admin/applications/${encodeURIComponent(applicationId)}/start-review`, {
      method: 'POST',
      body: JSON.stringify(notes ? { notes } : {}),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to start review');
    }
    return res.json();
  },

  async requestApplicationInfo(applicationId: string, reason: string): Promise<StationApplication> {
    const res = await authFetch(`${API_BASE}/super-admin/applications/${encodeURIComponent(applicationId)}/request-info`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to request additional information');
    }
    return res.json();
  },

  async approveApplication(applicationId: string, notes?: string): Promise<StationApplication> {
    const res = await authFetch(`${API_BASE}/super-admin/applications/${encodeURIComponent(applicationId)}/approve`, {
      method: 'POST',
      body: JSON.stringify(notes ? { notes } : {}),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to approve application');
    }
    return res.json();
  },

  async rejectApplication(applicationId: string, reason: string): Promise<StationApplication> {
    const res = await authFetch(`${API_BASE}/super-admin/applications/${encodeURIComponent(applicationId)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to reject application');
    }
    return res.json();
  },

  async listAdminStations(status?: string): Promise<PumpStation[]> {
    const q = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await authFetch(`${API_BASE}/super-admin/stations${q}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to load partner stations');
    }
    return res.json();
  },

  async suspendStation(stationId: string, reason: string): Promise<PumpStation> {
    const res = await authFetch(`${API_BASE}/super-admin/stations/${encodeURIComponent(stationId)}/suspend`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to suspend station');
    }
    return res.json();
  },

  async reinstateStation(stationId: string, notes?: string): Promise<PumpStation> {
    const res = await authFetch(`${API_BASE}/super-admin/stations/${encodeURIComponent(stationId)}/reinstate`, {
      method: 'POST',
      body: JSON.stringify(notes ? { notes } : {}),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || err.detail || 'Failed to reinstate station');
    }
    return res.json();
  },
};

