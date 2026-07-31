import { useEffect, useRef, useState } from 'react';

export async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }
  const ct = res.headers.get('Content-Type') || '';
  if (ct.includes('text/csv')) return res.text();
  return res.json();
}

export function useWebSocket(onMessage) {
  const [connected, setConnected] = useState(false);
  const cbRef = useRef(onMessage);
  cbRef.current = onMessage;
  useEffect(() => {
    let ws;
    let retry = 0;
    let closed = false;
    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/ws`);
      ws.onopen = () => { setConnected(true); retry = 0; };
      ws.onmessage = (e) => {
        try { cbRef.current(JSON.parse(e.data)); } catch { /* ignore */ }
      };
      ws.onclose = () => {
        setConnected(false);
        if (!closed) { retry = Math.min(retry + 1, 6); setTimeout(connect, 1000 * retry); }
      };
      ws.onerror = () => ws.close();
    };
    connect();
    return () => { closed = true; ws && ws.close(); };
  }, []);
  return connected;
}

export const fmtBytes = (b) => {
  if (b == null) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0; let v = Number(b);
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
};

export const fmtUptime = (sec) => {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${m}m ${sec % 60}s`;
};

export const fmtTime = (iso) => iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
export const fmtClock = (iso) => iso ? new Date(iso).toLocaleTimeString([], { hour12: false }) : '—';
export const daysLeft = (iso) => Math.ceil((new Date(iso) - Date.now()) / 86400000);
