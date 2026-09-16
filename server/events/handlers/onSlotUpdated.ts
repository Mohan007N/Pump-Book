// server/events/handlers/onSlotUpdated.ts
import { eventBus } from '../eventBus';
import { wsBroadcast } from '../../websocket/channels';
import { createLogger } from '../../utils/logger';

const log = createLogger('Event:SlotUpdated');

export function registerSlotUpdatedHandler() {
  eventBus.on('slot.updated', (data) => {
    try {
      wsBroadcast(`slots:${data.pumpId}`, {
        type: 'SLOT_UPDATED',
        pumpId: data.pumpId,
        date: data.date,
        timeWindow: data.timeWindow,
      });
    } catch (err) {
      log.error('Failed to broadcast slot update', { error: (err as Error).message });
    }
  });
}
