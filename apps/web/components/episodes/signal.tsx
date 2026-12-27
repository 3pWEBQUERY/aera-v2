'use client';
import type { Offer, Signal } from '@aera/core/episodes';
import { clock } from '@aera/core/episodes';
import { useEffect, useState } from 'react';
import { formatPrice } from '@/lib/money';
import { useLocale } from '../i18n';
import styles from './episodes.module.css';

export function Price({ offer: o }: { offer: Offer }) {
  const de = useLocale() === 'de';
  return (
    <span>
      {o.left === 0 ? (
        de ? (
          'Ausverkauft'
        ) : (
          'Sold out'
        )
      ) : o.restricted ? (
        de ? (
          'Zugang eingeschränkt'
        ) : (
          'Limited access'
        )
      ) : (
        <>
          {o.from ? (de ? 'Ab ' : 'From ') : ''}
          {formatPrice(o.price, o.currency)}
          {o.renewal ? (
            <>
              {de
                ? o.renewal.months === 1
                  ? ' im ersten Monat, danach '
                  : ' / Monat für ' + o.renewal.months + ' Monate, danach '
                : o.renewal.months === 1
                  ? ' first month, then '
                  : ' / month for ' + o.renewal.months + ' months, then '}
              {formatPrice(o.renewal.price, o.currency)}
            </>
          ) : null}
          {o.kind === 'tier' ? (de ? ' / Monat' : ' / month') : ''}
          {o.left !== null && (
            <>
              {' '}
              · {o.left} {de ? 'verfügbar' : 'left'}
            </>
          )}
        </>
      )}
    </span>
  );
}

const pollMs = 3000;
const timeoutMs = 5000;

// OBS und Fans lesen dieselbe öffentliche Einblendung. Auch ein nicht
// angemeldeter Browser darf sie abrufen und braucht dafür keine Sitzung.
async function readSignal(handle: string, signal: AbortSignal): Promise<Signal | null> {
  const started = Date.now();
  const response = await fetch('/v1/episodes/signal?handle=' + encodeURIComponent(handle), {
    credentials: 'omit',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) return null;
  const { signal: current }: { signal: Signal | null } = await response.json();
  if (!current?.until) return current;

  // Der Date-Header hat nur Sekundengenauigkeit. Bei grösserer Zeitabweichung
  // die Restlaufzeit ab Anfragebeginn rechnen, damit eine langsame Antwort
  // die Aktion nicht verlängert.
  const server = Date.parse(response.headers.get('date') ?? '');
  const expires = Date.parse(current.until);
  if (!Number.isFinite(expires)) return null;
  const offset = Number.isFinite(server) && Math.abs(started - server) > 1000 ? started - server : 0;
  const end = expires + offset;
  return end > Date.now() ? { ...current, until: new Date(end).toISOString() } : null;
}

export function useSignal(handle: string, enabled = true) {
  return useSource(handle, enabled, readSignal);
}

export function useSource<T>(
  handle: string,
  enabled: boolean,
  read: (handle: string, signal: AbortSignal) => Promise<T | null>,
) {
  const [last, setLast] = useState<{ handle: string; signal: T } | null>(null);
  useEffect(() => {
    setLast(null);
    if (!enabled) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let pending: AbortController | undefined;
    async function update() {
      const request = new AbortController();
      pending = request;
      const timeout = setTimeout(() => request.abort(), timeoutMs);
      try {
        const signal = await read(handle, request.signal);
        if (!stop) setLast(signal && !request.signal.aborted ? { handle, signal } : null);
      } catch {
        if (!stop) setLast(null);
      } finally {
        clearTimeout(timeout);
        if (!stop) timer = setTimeout(update, pollMs);
      }
    }
    void update();
    return () => {
      stop = true;
      clearTimeout(timer);
      pending?.abort();
    };
  }, [handle, enabled, read]);
  return enabled && last?.handle === handle ? last.signal : null;
}
export function useSeconds(until: string | null) {
  const [now, setNow] = useState<number>();
  useEffect(() => {
    if (!until) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  return until && now ? Math.max(0, Math.ceil((Date.parse(until) - now) / 1000)) : 0;
}
export function Qr({ url, className = styles.qr }: { url: string; className?: string }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    let active = true;
    void import('qrcode')
      .then((q) => q.toDataURL(url, { margin: 4, width: 480, errorCorrectionLevel: 'M' }))
      .then((src) => {
        if (active) setImage(src);
      })
      .catch(() => {
        if (active) setImage('');
      });
    return () => {
      active = false;
    };
  }, [url]);
  return image ? <img className={className} src={image} alt="QR-Code" /> : null;
}
export function Banner({ signal }: { signal: Signal | null }) {
  const seconds = useSeconds(signal?.until ?? null);
  const offer = signal?.offer;
  if (!offer || !seconds || !signal || offer.restricted || offer.left === 0) return null;
  return <OfferBanner offer={offer} url={signal.url} label={'LIVE · ' + clock(seconds)} />;
}

export function OfferBanner({ offer, url, label }: { offer: Offer; url: string; label: string }) {
  return (
    <div className={styles.banner}>
      {offer.image && <img className={styles.photo} src={offer.image} alt="" />}
      <div>
        <small>{label}</small>
        <strong>{offer.name}</strong>
        <Price offer={offer} />
      </div>
      <Qr key={url} url={url} />
    </div>
  );
}
export function Overlay({ handle }: { handle: string }) {
  const signal = useSignal(handle);
  useTransparentPage();
  return (
    <div className={styles.obs}>
      <Banner signal={signal} />
    </div>
  );
}
export function useTransparentPage() {
  useEffect(() => {
    document.documentElement.classList.add('see-through');
    return () => document.documentElement.classList.remove('see-through');
  }, []);
}
