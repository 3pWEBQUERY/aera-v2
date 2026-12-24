import { useId } from 'react';
import type { HighlightOverview } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';

const LOW = 0.1;

/** Die freien Minuten im Monat als Ring. Er leert sich mit jedem Video. */
export function HighlightMinutes({ usage }: { usage: HighlightOverview['usage'] }) {
  const t = useMessages().highlights;
  const locale = useLocale();
  const gradient = useId();
  const free = Math.max(0, usage.limit_minutes - usage.used_minutes);
  const share = free / usage.limit_minutes;
  const count = free.toLocaleString(locale);
  const all = usage.limit_minutes.toLocaleString(locale);
  // Der Monat wechselt für alle um Mitternacht UTC.
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(usage.resets_at),
  );
  return (
    <div className="hl-minutes" data-low={share < LOW || undefined}>
      <div
        className="hl-ring"
        role="meter"
        aria-label={t.minutes}
        aria-valuemin={0}
        aria-valuemax={usage.limit_minutes}
        aria-valuenow={free}
        aria-valuetext={t.left(count, all)}
      >
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" />
            <stop offset="1" />
          </linearGradient>
          <circle cx="60" cy="60" r="53" />
          {free > 0 && (
            <circle
              cx="60"
              cy="60"
              r="53"
              pathLength="100"
              stroke={`url(#${gradient})`}
              strokeDasharray={`${share * 100} 100`}
            />
          )}
        </svg>
        <span aria-hidden="true">
          <strong>{count}</strong>
          <small>{t.minutesFree}</small>
        </span>
      </div>
      <p>
        <strong>{t.perMonth(all)}</strong>
        <small>{t.refill(day)}</small>
      </p>
    </div>
  );
}
