'use client';
import type { Offer, Signal } from '@aera/core/episodes';
import { clock } from '@aera/core/episodes';
import { useEffect, useState } from 'react';
import { formatPrice } from '@/lib/money';
import { api } from '@/lib/api';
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

/** Never leave the last promotion on air after connection loss or expiry. */
export function useSignal(handle: string, enabled = true) {
  const [signal, setSignal] = useState<Signal | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let stale: ReturnType<typeof setTimeout>;
    async function update() {
      try {
        const next = await api<{ signal: Signal | null }>(
          'GET',
          '/episodes/signal?handle=' + encodeURIComponent(handle),
        );
        if (!stop) {
          setSignal(next.signal);
          clearTimeout(stale);
          stale = setTimeout(() => setSignal(null), 9000);
        }
      } catch {
        if (!stop) setSignal(null);
      }
      if (!stop) timer = setTimeout(update, 3000);
    }
    void update();
    return () => {
      stop = true;
      clearTimeout(timer);
      clearTimeout(stale);
    };
  }, [handle, enabled]);
  return enabled ? signal : null;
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
function Qr({ url }: { url: string }) {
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
  return image ? <img className={styles.qr} src={image} alt="QR-Code" /> : null;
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
  useEffect(() => {
    document.documentElement.classList.add('see-through');
    return () => document.documentElement.classList.remove('see-through');
  }, []);
  return (
    <div className={styles.obs}>
      <Banner signal={signal} />
    </div>
  );
}
