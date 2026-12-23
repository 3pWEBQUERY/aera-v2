'use client';
import type { RealtimeEvent } from '@aera/core/realtime';
import { useEffect, useRef } from 'react';

/** `resume`: Die Verbindung war weg oder das Fenster im Hintergrund, es kann etwas fehlen. `read`: hier gelesen. */
export type LiveEvent = RealtimeEvent | { type: 'resume' | 'read' };
type Listener = (event: LiveEvent) => void;

const FIRST_RETRY = 1000;
const LAST_RETRY = 60_000;
const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let retry = FIRST_RETRY;
let lost = false;

/** Meldet etwas an die anderen Teile derselben Seite. */
export const announce = (event: LiveEvent) => listeners.forEach((listener) => listener(event));

function connect() {
  clearTimeout(timer);
  if (socket) return;
  const current = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/v1/realtime`);
  socket = current;
  current.onopen = () => {
    retry = FIRST_RETRY;
    if (lost) announce({ type: 'resume' });
    lost = false;
  };
  current.onmessage = ({ data }) => announce(JSON.parse(String(data)));
  current.onclose = () => {
    if (socket !== current) return;
    socket = null;
    lost = true;
    if (!listeners.size) return;
    // Zufall verteilt den Ansturm, wenn die API neu startet.
    timer = setTimeout(connect, retry * (0.5 + Math.random() / 2));
    retry = Math.min(retry * 2, LAST_RETRY);
  };
}

const onVisible = () => {
  if (document.visibilityState !== 'visible') return;
  if (!socket) connect();
  announce({ type: 'resume' });
};

/** Hört auf Meldungen des Servers. Alle Teile einer Seite teilen sich eine Verbindung. */
export function useRealtime(listener: Listener, active = true) {
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  });
  useEffect(() => {
    if (!active) return;
    const relay: Listener = (event) => latest.current(event);
    if (!listeners.size) document.addEventListener('visibilitychange', onVisible);
    listeners.add(relay);
    connect();
    return () => {
      listeners.delete(relay);
      if (listeners.size) return;
      document.removeEventListener('visibilitychange', onVisible);
      clearTimeout(timer);
      const old = socket;
      socket = null;
      lost = false;
      old?.close();
    };
  }, [active]);
}
