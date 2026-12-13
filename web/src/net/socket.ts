import type { SessionWsMessage } from "../lib/protocol";
import { useRunsStore } from "../store/store";

let ws: WebSocket | null = null;
let activeSessionId: string | null = null;
let activeToken: string | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

export function closeSessionSocket(): void {
  activeSessionId = null;
  activeToken = null;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
  if (ws) {
    ws.onclose = null;
    ws.onmessage = null;
    ws.onopen = null;
    ws.close();
    ws = null;
  }
  useRunsStore.getState().setWsState("idle");
}

export function sendZonePreview(lat: number, lon: number, r: number): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "zone_preview", lat, lon, r }));
  }
}

export function connectSessionSocket(
  sessionId: string,
  playerToken: string,
): void {
  if (
    activeSessionId === sessionId &&
    ws &&
    (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }

  closeSessionSocket();
  activeSessionId = sessionId;
  activeToken = playerToken;

  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const url = `${proto}//${location.host}/ws/sessions/${encodeURIComponent(sessionId)}?token=${encodeURIComponent(playerToken)}`;

  useRunsStore.getState().setWsState("connecting");
  const sock = new WebSocket(url);
  ws = sock;

  sock.onopen = () => {
    if (ws !== sock) return;
    useRunsStore.getState().setWsState("live");
    pingTimer = setInterval(() => {
      if (ws === sock && sock.readyState === WebSocket.OPEN) {
        sock.send(JSON.stringify({ type: "ping" }));
      }
    }, 20_000);
  };

  sock.onmessage = (event) => {
    if (ws !== sock) return;
    let msg: SessionWsMessage;
    try {
      msg = JSON.parse(event.data as string) as SessionWsMessage;
    } catch {
      return;
    }
    useRunsStore.getState().dispatchWs(msg);
  };

  sock.onclose = () => {
    if (ws !== sock) return;
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    ws = null;

    const currentSess = useRunsStore.getState().session;
    if (
      activeSessionId &&
      activeToken &&
      currentSess &&
      currentSess.session_id === activeSessionId
    ) {
      useRunsStore.getState().setWsState("reconnecting");
      const sid = activeSessionId;
      const tok = activeToken;
      reconnectTimer = setTimeout(() => {
        if (activeSessionId === sid) {
          connectSessionSocket(sid, tok);
        }
      }, 2000);
    } else {
      useRunsStore.getState().setWsState("idle");
    }
  };
}
