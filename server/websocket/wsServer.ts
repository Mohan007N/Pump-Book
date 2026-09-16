// server/websocket/wsServer.ts — WebSocket server sharing HTTP server with Express
import { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { addClient, removeClient, subscribeClient, unsubscribeClient } from './channels';
import { config } from '../config';
import { createLogger } from '../utils/logger';

const log = createLogger('WebSocketServer');

interface ExtendedWs extends WebSocket {
  isAlive: boolean;
  subscriptions: Set<string>;
}

export function initWebSocketServer(httpServer: HttpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  // Heartbeat interval
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      const extWs = ws as ExtendedWs;
      if (!extWs.isAlive) {
        removeClient(extWs as any);
        extWs.terminate();
        continue;
      }
      extWs.isAlive = false;
      extWs.ping();
    }
  }, config.WS_HEARTBEAT_INTERVAL_MS);

  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', (ws: WebSocket, _req) => {
    const extWs = ws as ExtendedWs;
    extWs.isAlive = true;
    extWs.subscriptions = new Set();

    addClient(extWs as any);

    extWs.on('pong', () => { extWs.isAlive = true; });

    extWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        switch (msg.type) {
          case 'subscribe':
            if (msg.channel) subscribeClient(extWs as any, msg.channel);
            break;
          case 'unsubscribe':
            if (msg.channel) unsubscribeClient(extWs as any, msg.channel);
            break;
          case 'ping':
            extWs.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
            break;
        }
      } catch {
        // Ignore malformed messages
      }
    });

    extWs.on('close', () => {
      removeClient(extWs as any);
    });

    // Welcome message
    extWs.send(JSON.stringify({
      type: 'CONNECTED',
      message: 'FuelSlot WebSocket connected',
      timestamp: new Date().toISOString(),
    }));
  });

  log.info('WebSocket server initialized on /ws');
  return wss;
}
