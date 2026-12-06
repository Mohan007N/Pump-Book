// src/services/websocket.ts — Real-time WebSocket Client for FuelSlot
import { storageService } from './storage';

export type WsConnectionState = 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'RECONNECTING';

type MessageHandler = (data: any) => void;

class WebSocketClient {
  private ws: WebSocket | null = null;
  private state: WsConnectionState = 'DISCONNECTED';
  private stateListeners: Set<(state: WsConnectionState) => void> = new Set();
  private channelHandlers: Map<string, Set<MessageHandler>> = new Map();
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectTimer: any = null;
  private pingInterval: any = null;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('fuelslot-auth-changed', () => {
        this.reconnectWithAuth();
      });
      this.connect();
    }
  }

  public reconnectWithAuth() {
    const token = typeof window !== 'undefined' ? localStorage.getItem('fuelslot_access_token') : null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.reconnectAttempts = 0;
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.cleanup();
    if (token) {
      this.connect();
    } else {
      this.setState('DISCONNECTED');
    }
  }

  public getState(): WsConnectionState {
    return this.state;
  }

  public onStateChange(listener: (state: WsConnectionState) => void): () => void {
    this.stateListeners.add(listener);
    listener(this.state);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  private setState(newState: WsConnectionState) {
    if (this.state !== newState) {
      this.state = newState;
      this.stateListeners.forEach(listener => {
        try {
          listener(newState);
        } catch (e) {
          console.error('State listener error', e);
        }
      });
    }
  }

  public connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const token = typeof window !== 'undefined' ? localStorage.getItem('fuelslot_access_token') : null;
    if (!token) {
      this.setState('DISCONNECTED');
      return;
    }

    this.setState(this.reconnectAttempts > 0 ? 'RECONNECTING' : 'CONNECTING');

    let wsUrl: string;
    if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_WS_URL) {
      const baseWs = import.meta.env.VITE_WS_URL.replace(/\/$/, '').replace(/\/ws$/i, '');
      wsUrl = `${baseWs}/ws`;
    } else {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      wsUrl = `${protocol}//${window.location.host}/ws`;
    }
    const sep = wsUrl.includes('?') ? '&' : '?';
    const authedWsUrl = `${wsUrl}${sep}token=${encodeURIComponent(token)}`;

    try {
      this.ws = new WebSocket(authedWsUrl);

      this.ws.onopen = () => {
        this.setState('CONNECTED');
        this.reconnectAttempts = 0;

        // Resubscribe to all active channels
        this.channelHandlers.forEach((_, channel) => {
          this.send({ type: 'subscribe', channel });
        });

        // Start ping heartbeat
        this.pingInterval = setInterval(() => {
          this.send({ type: 'ping' });
        }, 25000);
      };

      this.ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          this.handleIncomingMessage(message);
        } catch (e) {
          console.error('[WebSocket] Message parse error', e);
        }
      };

      this.ws.onclose = (event) => {
        this.setState('DISCONNECTED');
        this.cleanup();
        if (event.code !== 1008 && localStorage.getItem('fuelslot_access_token')) {
          this.scheduleReconnect();
        }
      };

      this.ws.onerror = () => {
        this.setState('DISCONNECTED');
        this.cleanup();
      };
    } catch {
      this.setState('DISCONNECTED');
      this.scheduleReconnect();
    }
  }

  private cleanup() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.warn('[WebSocket] Max reconnect attempts reached');
      return;
    }

    const delay = Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), 15000);
    this.reconnectAttempts++;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  public subscribe(channel: string, handler: MessageHandler): () => void {
    if (!this.channelHandlers.has(channel)) {
      this.channelHandlers.set(channel, new Set());
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.send({ type: 'subscribe', channel });
      }
    }

    this.channelHandlers.get(channel)!.add(handler);

    return () => {
      const handlers = this.channelHandlers.get(channel);
      if (handlers) {
        handlers.delete(handler);
        if (handlers.size === 0) {
          this.channelHandlers.delete(channel);
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.send({ type: 'unsubscribe', channel });
          }
        }
      }
    };
  }

  private send(data: any) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(data));
      } catch (e) {
        console.error('[WebSocket] Send error', e);
      }
    }
  }

  private handleIncomingMessage(msg: any) {
    const { channel, type } = msg;

    const getAliases = (ch?: string): string[] => {
      if (!ch) return [];
      const aliases = [ch];
      if (ch.startsWith('pump:')) aliases.push('pumps:' + ch.slice(5));
      else if (ch.startsWith('pumps:')) aliases.push('pump:' + ch.slice(6));
      return aliases;
    };

    // Dispatch to specific channel subscribers (including aliases)
    const aliases = getAliases(channel);
    const notifiedHandlers = new Set<MessageHandler>();

    aliases.forEach(ch => {
      if (this.channelHandlers.has(ch)) {
        this.channelHandlers.get(ch)!.forEach(h => {
          if (!notifiedHandlers.has(h)) {
            notifiedHandlers.add(h);
            try {
              h(msg);
            } catch (e) {
              console.error('[WebSocket] Handler error', e);
            }
          }
        });
      }
    });

    // Also dispatch to wildcard '*' subscribers
    if (this.channelHandlers.has('*')) {
      this.channelHandlers.get('*')!.forEach(h => {
        if (!notifiedHandlers.has(h)) {
          notifiedHandlers.add(h);
          try {
            h(msg);
          } catch (e) {
            console.error('[WebSocket] Wildcard handler error', e);
          }
        }
      });
    }

    // Auto-sync storage on core business events across all connected clients
    if (
      type === 'BOOKING_CREATED' ||
      type === 'BOOKING_COMPLETED' ||
      type === 'BOOKING_CANCELLED' ||
      type === 'QUEUE_UPDATED' ||
      type === 'SLOT_UPDATED' ||
      type === 'PUMP_APPROVED'
    ) {
      storageService.syncFromBackend();
    }
  }
}

export const wsClient = new WebSocketClient();
