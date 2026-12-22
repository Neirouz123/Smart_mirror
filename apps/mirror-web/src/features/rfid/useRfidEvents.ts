import { useEffect, useRef, useState } from "react";
import { isRfidEvent, type RfidEvent } from "./rfidContract";

export type RfidConnectionStatus = "connecting" | "connected" | "disconnected";

export function useRfidEvents(onEvent: (event: RfidEvent) => void, initiallyEnabled = true) {
  const callback = useRef(onEvent);
  const socket = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<number | null>(null);
  const attempt = useRef(0);
  const [enabled, setEnabled] = useState(initiallyEnabled);
  const [status, setStatus] = useState<RfidConnectionStatus>(initiallyEnabled ? "connecting" : "disconnected");

  useEffect(() => { callback.current = onEvent; }, [onEvent]);

  useEffect(() => {
    if (!enabled) { setStatus("disconnected"); return; }
    let disposed = false;
    const connect = () => {
      if (disposed) return;
      setStatus("connecting");
      const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${scheme}//${window.location.hostname}:8000/api/ws/mirror`);
      socket.current = ws;
      ws.onopen = () => { attempt.current = 0; setStatus("connected"); };
      ws.onmessage = (message) => {
        try {
          const parsed: unknown = JSON.parse(String(message.data));
          if (isRfidEvent(parsed)) callback.current(parsed);
        } catch { /* Ignore malformed messages and keep the mirror usable. */ }
      };
      ws.onerror = () => ws.close();
      ws.onclose = () => {
        if (socket.current === ws) socket.current = null;
        if (disposed) return;
        setStatus("disconnected");
        const delay = Math.min(5000, 500 * 2 ** Math.min(attempt.current, 4));
        attempt.current += 1;
        reconnectTimer.current = window.setTimeout(connect, delay);
      };
    };
    connect();
    return () => {
      disposed = true;
      if (reconnectTimer.current !== null) window.clearTimeout(reconnectTimer.current);
      socket.current?.close();
      socket.current = null;
    };
  }, [enabled]);

  return { status, enabled, disconnect: () => setEnabled(false), reconnect: () => setEnabled(true) };
}
