// server/utils/helpers.ts — ID generation, date formatting, and utility functions

/**
 * Generate a FuelSlot booking ID: FS-YYYYMMDD-XXXX
 */
export function generateBookingId(): string {
  const now = new Date();
  const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const randomDigits = Math.floor(1000 + Math.random() * 9000);
  return `FS-${dateStr}-${randomDigits}`;
}

/**
 * Generate a unique entity ID with prefix: <prefix>-<timestamp>
 */
export function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
}

/**
 * Format date for display: "16 Sep 2026"
 */
export function formatDateDisplay(date: Date = new Date()): string {
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * Format time for display: "02:30 PM"
 */
export function formatTimeDisplay(date: Date = new Date()): string {
  return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Format combined date-time: "16 Sep 2026, 02:30 PM"
 */
export function formatDateTime(date: Date = new Date()): string {
  return `${formatDateDisplay(date)}, ${formatTimeDisplay(date)}`;
}

/**
 * Get today's date as YYYY-MM-DD
 */
export function todayISO(): string {
  return new Date().toISOString().split('T')[0];
}

/**
 * Generate time slot windows (15-min intervals) from startHour to endHour
 */
export function generateSlotWindows(startHour: number = 6, endHour: number = 22): string[] {
  const slots: string[] = [];
  for (let h = startHour; h < endHour; h++) {
    for (let m = 0; m < 60; m += 15) {
      const startTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      const endM = m + 15;
      const endH = endM >= 60 ? h + 1 : h;
      const endMin = endM >= 60 ? 0 : endM;
      const endTime = `${String(endH).padStart(2, '0')}:${String(endMin).padStart(2, '0')}`;
      slots.push(`${startTime} – ${endTime}`);
    }
  }
  return slots;
}

/**
 * Parse a slot time string "HH:MM – HH:MM" and check if it's in the past
 */
export function isSlotExpired(slotTime: string, slotDate: string): boolean {
  const match = slotTime.match(/(\d{2}):(\d{2})\s*[–-]\s*(\d{2}):(\d{2})/);
  if (!match) return false;
  const endHour = parseInt(match[3], 10);
  const endMin = parseInt(match[4], 10);
  const slotEnd = new Date(`${slotDate}T${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}:00`);
  return new Date() > slotEnd;
}

/**
 * Determine slot group from time string
 */
export function getSlotGroup(slotTime: string): 'morning' | 'afternoon' | 'evening' {
  const match = slotTime.match(/^(\d{2}):/);
  if (!match) return 'morning';
  const hour = parseInt(match[1], 10);
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}
