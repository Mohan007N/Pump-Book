// server/websocket/channels.ts — Channel definitions and broadcast helpers
import { createLogger } from '../utils/logger';

const log = createLogger('WebSocket');

type WsClient = { send: (data: string) => void; readyState: number; subscriptions: Set<string> };

const clients = new Set<WsClient>();

export function addClient(client: WsClient) {
  clients.add(client);
  log.debug('Client connected', { total: clients.size });
}

export function removeClient(client: WsClient) {
  clients.delete(client);
  log.debug('Client disconnected', { total: clients.size });
}

export function subscribeClient(client: WsClient, channel: string) {
  client.subscriptions.add(channel);
  log.debug(`Client subscribed to ${channel}`);
}

export function unsubscribeClient(client: WsClient, channel: string) {
  client.subscriptions.delete(channel);
}

/**
 * Broadcast a message to all clients subscribed to a channel.
 * Also broadcasts to clients subscribed to '*' (wildcard / all channels).
 */
export function wsBroadcast(channel: string, data: any) {
  const message = JSON.stringify({ channel, ...data, timestamp: new Date().toISOString() });
  let sent = 0;

  for (const client of clients) {
    if (client.readyState === 1 && (client.subscriptions.has(channel) || client.subscriptions.has('*'))) {
      try {
        client.send(message);
        sent++;
      } catch {
        // Remove dead clients
        removeClient(client);
      }
    }
  }

  if (sent > 0) {
    log.debug(`Broadcast to ${sent} client(s) on channel '${channel}'`);
  }
}

export function getConnectedCount(): number {
  return clients.size;
}
