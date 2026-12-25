'use client';
import { formatLocale } from '@aera/core/translation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { VideoUsage as Usage } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';

const PARTS = 20;

/** Belegter Platz und kostenloses Abspielen gegen die Grenze des Tarifs (S-7). */
export function VideoUsage() {
  const t = useMessages().studio.videos;
  const locale = useLocale();
  const [usage, setUsage] = useState<Usage | 'failed' | null>(null);
  useEffect(() => {
    api<Usage>('GET', '/creators/me/video-usage').then(setUsage, () => setUsage('failed'));
  }, []);
  const number = (value: number) => new Intl.NumberFormat(formatLocale(locale)).format(value);
  const line = (name: string, used: number, limit: number, text: string) => {
    const part = Math.min(1, used / limit);
    const amount = t.of(number(used), number(limit));
    return (
      <li>
        <div className="grow">
          <span className="between">
            <strong>{name}</strong>
            <span>{amount}</span>
          </span>
          <div className="meter" role="img" aria-label={`${name}: ${amount}`}>
            {Array.from({ length: PARTS }, (_, i) => (
              <i key={i} className={i < Math.ceil(part * PARTS) ? 'on' : undefined} />
            ))}
          </div>
          <small>{text}</small>
        </div>
      </li>
    );
  };
  return (
    <section className="panel" aria-labelledby="settings-videos">
      <header>
        <h2 id="settings-videos">{t.title}</h2>
        <p className="sub">{t.text}</p>
      </header>
      {usage === 'failed' ? (
        <p className="err inner" role="alert">
          {t.failed}
        </p>
      ) : !usage ? (
        <p className="sub inner" role="status">
          {t.loading}
        </p>
      ) : (
        <ul className="rows inner-rows">
          {line(t.stored, usage.stored_minutes, usage.storage_limit_minutes, t.storedText)}
          {line(
            t.free,
            usage.free_minutes_this_month,
            usage.free_limit_minutes,
            usage.free_minutes_this_month >= usage.free_limit_minutes ? t.paused : t.freeText,
          )}
          <li className="between">
            <div>
              <strong>{t.paid}</strong>
              <small>{t.paidText}</small>
            </div>
            <span>{t.minutes(number(usage.paid_minutes_this_month))}</span>
          </li>
        </ul>
      )}
    </section>
  );
}
