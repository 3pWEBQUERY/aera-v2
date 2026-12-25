'use client';
import { formatLocale } from '@aera/core/translation';
import { useId, useState } from 'react';
import { dayName } from '@/lib/post-time';
import { ticks, type Bar } from '@/lib/stats';
import { useLocale, useMessages } from '../i18n';

const short = (day: string, locale: string) =>
  new Intl.DateTimeFormat(formatLocale(locale), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(day));

/** Balken je Tag oder Woche. Zeigen, Tippen und die Pfeiltasten nennen den Wert; die Tabelle darunter nennt alle. */
export function BarChart({
  bars,
  weekly,
  label,
  unit,
  format,
  hourly,
}: {
  bars: Bar[];
  weekly: boolean;
  label: string;
  /** Kleinster Schritt der Achse: 100 für Franken in Rappen. */
  unit: number;
  format: (value: number) => string;
  /** Balken je Stunde: Beschriftung zu einem Zeitpunkt, kurz für die Achse. */
  hourly?: (at: string, brief?: boolean) => string;
}) {
  const t = useMessages().stats;
  const locale = useLocale();
  const [at, setAt] = useState<number | null>(null);
  const hint = useId();
  const lines = ticks(Math.max(...bars.map((bar) => bar.value)), unit);
  const top = lines.at(-1)!;
  const name = (day: string) =>
    hourly ? hourly(day) : weekly ? t.weekOf(short(day, locale)) : dayName(day, locale);
  const brief = (day: string) => (hourly ? hourly(day, true) : short(day, locale));
  const current = at === null ? null : bars[at];
  if (!bars.some((bar) => bar.value)) return <p className="nothing">{t.chartNone}</p>;
  return (
    <div className="chart">
      <div
        className="plot"
        role="group"
        tabIndex={0}
        aria-label={label}
        aria-describedby={hint}
        onKeyDown={(event) => {
          const last = bars.length - 1;
          const to = {
            ArrowLeft: at === null ? last : Math.max(0, at - 1),
            ArrowRight: at === null ? 0 : Math.min(last, at + 1),
            Home: 0,
            End: last,
            Escape: null,
          }[event.key];
          if (to === undefined) return;
          event.preventDefault();
          setAt(to);
        }}
        onBlur={() => setAt(null)}
        onPointerLeave={() => setAt(null)}
      >
        {lines.map((value) => (
          <span className="grid-line" key={value} style={{ bottom: `${(value / top) * 100}%` }}>
            <small>{format(value)}</small>
          </span>
        ))}
        <div className="columns">
          {bars.map((bar, i) => (
            <span
              key={bar.day}
              className={i === at ? 'on' : undefined}
              onPointerEnter={() => setAt(i)}
              onPointerDown={() => setAt(i)}
            >
              <i style={{ height: `${(Math.max(0, bar.value) / top) * 100}%` }} />
            </span>
          ))}
        </div>
        <div
          className="tip"
          role="status"
          hidden={!current}
          style={{ '--at': ((at ?? 0) + 0.5) / bars.length } as React.CSSProperties}
        >
          {current && (
            <>
              <strong>{format(current.value)}</strong>
              <small>{name(current.day)}</small>
            </>
          )}
        </div>
      </div>
      <div className="axis" aria-hidden="true">
        <small>{brief(bars[0]!.day)}</small>
        <small>{brief(bars[Math.floor(bars.length / 2)]!.day)}</small>
        <small>{brief(bars.at(-1)!.day)}</small>
      </div>
      <p className="vh" id={hint}>
        {t.chartHint}
      </p>
      <details>
        <summary>{t.table}</summary>
        <div className="table-box" tabIndex={0} role="region" aria-label={t.table}>
          <table>
            <thead>
              <tr>
                <th scope="col">{t.date}</th>
                <th scope="col">{label}</th>
              </tr>
            </thead>
            <tbody>
              {bars.map((bar) => (
                <tr key={bar.day}>
                  <th scope="row">{name(bar.day)}</th>
                  <td>{format(bar.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
