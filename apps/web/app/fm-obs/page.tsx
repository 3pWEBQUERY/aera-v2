'use client';
import type { Overlay, Signal } from '@aera/core/fm';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
type Live = { label: string; count: number }[];
export default function Page() {
  const [data, set] = useState<{ event: Signal; style: Overlay; live?: Live } | null>(null);
  useEffect(() => {
    const token = location.hash.slice(1);
    let active = true,
      timer = 0,
      until = 0;
    const poll = async () => {
      try {
        const response = await api<{
          event: Signal | null;
          style: Overlay;
          live?: Live;
          clear?: boolean;
          clearQuote?: boolean;
        }>('POST', '/fm/stream', { token });
        if (!active) return;
        if (response.clear) {
          until = 0;
          set(null);
        } else if (response.event) {
          until = Date.now() + response.style.duration * 1000;
          set({ event: response.event, style: response.style, live: response.live });
        } else if (response.live || response.clearQuote)
          set((current) =>
            current
              ? {
                  ...current,
                  live: response.live,
                  event: response.clearQuote
                    ? { ...current.event, quote: undefined, name: undefined }
                    : current.event,
                }
              : null,
          );
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) {
          set(null);
          return;
        }
      }
      if (active) {
        if (Date.now() >= until) set(null);
        timer = window.setTimeout(poll, 1100);
      }
    };
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  return (
    <main id="inhalt" className="fm-obs" data-position={data?.style.position} aria-live="polite">
      {data && (
        <article style={{ backgroundColor: data.style.color }}>
          <small>OVATEO · {data.event.day}</small>
          <h1>{data.event.title}</h1>
          <p>{data.event.text}</p>
          {data.live?.map((x) => (
            <p key={x.label}>
              {x.label} · {x.count}
            </p>
          ))}
          {data.event.quote && (
            <blockquote>
              {data.event.name} · {data.event.quote}
            </blockquote>
          )}
        </article>
      )}
    </main>
  );
}
