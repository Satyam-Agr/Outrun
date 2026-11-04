import { ClientMessage, ServerMessage, WSServerEvent } from '../types/protocol';

const WS_URL = import.meta.env.VITE_WS_URL || (
  typeof window !== 'undefined' && window.location.port === '3000'
    ? 'ws://localhost:8000/api/v1/ws'
    : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`
);

type MessageHandler = (payload: any, raw: ServerMessage) => void;

class WebSocketClient {
  private ws: WebSocket | null = null;
  private url: string;
  private listeners: Map<WSServerEvent, Set<MessageHandler>> = new Map();
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectTimer: number | null = null;
  private isExplicitlyClosed = false;
  private messageQueue: string[] = [];

  constructor(url: string) {
    this.url = url;
  }

  connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.isExplicitlyClosed = false;

    try {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        // Flush queue
        while (this.messageQueue.length > 0) {
          const queued = this.messageQueue.shift();
          if (queued) this.ws?.send(queued);
        }
      };

      this.ws.onmessage = (event) => {
        try {
          const parsed: ServerMessage = JSON.parse(event.data);
          const handlers = this.listeners.get(parsed.type);
          if (handlers) {
            handlers.forEach(handler => handler(parsed.payload, parsed));
          }
        } catch {
          // ignore malformed frame
        }
      };

      this.ws.onclose = () => {
        if (!this.isExplicitlyClosed) {
          this.scheduleReconnect();
        }
      };

      this.ws.onerror = () => {
        this.ws?.close();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    if (this.reconnectAttempts >= this.maxReconnectAttempts) return;

    const delay = Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), 10000);
    this.reconnectAttempts++;

    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  send(message: ClientMessage): void {
    const serialized = JSON.stringify(message);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(serialized);
    } else {
      this.messageQueue.push(serialized);
      this.connect();
    }
  }

  on(eventType: WSServerEvent, handler: MessageHandler): () => void {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set());
    }
    this.listeners.get(eventType)!.add(handler);

    // Return unbind function
    return () => {
      this.listeners.get(eventType)?.delete(handler);
    };
  }

  disconnect(): void {
    this.isExplicitlyClosed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

export const wsClient = new WebSocketClient(WS_URL);
