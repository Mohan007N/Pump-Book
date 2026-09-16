// server/events/handlers/onPumpApproved.ts
import { eventBus } from '../eventBus';
import { notificationService } from '../../modules/notifications/notification.service';
import { createLogger } from '../../utils/logger';

const log = createLogger('Event:PumpApproved');

export function registerPumpApprovedHandler() {
  eventBus.on('pump.approved', (data) => {
    try {
      notificationService.createNotification({
        title: 'New Station Added',
        message: `${data.pump.name} is now live on FuelSlot with express fuel slots.`,
        type: 'alert',
      });
    } catch (err) {
      log.error('Failed to create pump approval notification', { error: (err as Error).message });
    }
    log.info('Handled pump.approved', { pumpId: data.pump.id });
  });
}
