// server/events/eventBus.ts — Typed in-memory event emitter
import { EventEmitter } from 'node:events';
import { createLogger } from '../utils/logger';

const log = createLogger('EventBus');

export interface DomainEvents {
  'booking.created': { booking: any; pumpId: string };
  'booking.completed': { booking: any; refundAmount: number };
  'booking.cancelled': { booking: any };
  'booking.expired': { booking: any };
  'booking.statusChanged': { booking: any; status: string };
  'slot.updated': { pumpId: string; date: string; timeWindow: string };
  'pump.approved': { pump: any };
  'pump.rejected': { pump: any };
}

class TypedEventBus extends EventEmitter {
  emit<K extends keyof DomainEvents>(event: K, data: DomainEvents[K]): boolean {
    log.debug(`Event emitted: ${event}`, { event: event as string });
    return super.emit(event as string, data);
  }

  on<K extends keyof DomainEvents>(event: K, handler: (data: DomainEvents[K]) => void): this {
    return super.on(event as string, handler);
  }
}

export const eventBus = new TypedEventBus();
eventBus.setMaxListeners(20);
