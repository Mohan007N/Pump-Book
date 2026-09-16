// server/modules/slots/slot.service.ts
import { slotRepository } from '../../database/repositories/slot.repository';

export const slotService = {
  getAvailableSlots(pumpId: string, date: string) {
    return slotRepository.getForPumpDate(pumpId, date);
  },

  lockSlot(pumpId: string, date: string, timeWindow: string) {
    const slot = slotRepository.findSlot(pumpId, date, timeWindow);
    if (!slot) {
      // Auto-generate if needed
      slotRepository.generateSlots(pumpId, date);
      const newSlot = slotRepository.findSlot(pumpId, date, timeWindow);
      if (!newSlot) return { locked: false, reason: 'Invalid time window' };
      return { locked: slotRepository.lockSlot(pumpId, date, timeWindow, newSlot.version), slot: newSlot };
    }
    if (slot.bookedCount >= slot.capacity) {
      return { locked: false, reason: 'Slot is fully booked' };
    }
    return { locked: slotRepository.lockSlot(pumpId, date, timeWindow, slot.version), slot };
  },
};
