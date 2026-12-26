'use client';
import { formatLocale } from '@aera/core/translation';
import { useId, useMemo, useState } from 'react';
import { dayName, postDate } from '@/lib/post-time';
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
  mode,
  comparison,
  unavailable,
}: {
  mode?: 'line' | 'bars';
  comparison?: Bar[];
  unavailable?: string;
  bars: Bar[];
  weekly: boolean;
  label: string;
  /** Kleinster Schritt der Achse: 100 für Franken in Rappen. */
  unit: number;
  format: (value: number) => string;
  /** Balken je Stunde: Beschriftung zu einem Zeitpunkt, kurz für die Achse. */
  hourly?: (at: string, brief?: boolean) => string;
}) {
  const {
    stats: t,
    studio: { board },
  } = useMessages();
  const locale = useLocale();
  const [at, setAt] = useState<number | null>(null);
  const hint = useId();
  const gradient = useId();
  const max = Math.max(0, ...bars.map((bar) => bar.value), ...(comparison ?? []).map((bar) => bar.value));
  const lines = ticks(max, mode && max > 0 && max < unit ? 1 : unit);
  const top = lines.at(-1)!;
  // Pfeiltasten und Mausbewegungen ändern nur die Markierung. Die Tabelle bleibt gleich.
  const rows = useMemo(() => {
    const name = (day: string) => {
      if (hourly) return hourly(day);
      if (!mode) return weekly ? t.weekOf(short(day, locale)) : dayName(day, locale);
      const date = postDate(day, 'UTC', locale);
      return weekly ? t.weekOf(date) : date;
    };
    const describe = (bar: Bar) => ({ date: name(bar.day), value: format(bar.value) });
    return bars.map((bar, i) => ({
      day: bar.day,
      date: name(bar.day),
      value: unavailable ? '–' : format(bar.value),
      prior: comparison?.[i] ? describe(comparison[i]!) : undefined,
    }));
  }, [bars, comparison, format, hourly, locale, mode, t, unavailable, weekly]);
  const brief = (day: string) => (hourly ? hourly(day, true) : short(day, locale));
  const current = at === null ? null : rows[at];
  const prior = current?.prior;
  if (!bars.length || (!mode && !max)) return <p className="nothing">{t.chartNone}</p>;
  const path = (rows: Bar[]) =>
    rows
      .map(
        ({ value }, i) =>
          `${i ? 'L' : 'M'}${((i + 0.5) * 1000) / rows.length},${200 - (Math.max(0, value) / top) * 200}`,
      )
      .join(' ');
  const daily = mode && bars.length === 7;
  const labels = daily
    ? bars
    : mode
      ? [
          bars[0]!,
          bars[Math.floor(bars.length / 4)]!,
          bars[Math.floor(bars.length / 2)]!,
          bars[Math.floor((3 * bars.length) / 4)]!,
          bars.at(-1)!,
        ]
      : [bars[0]!, bars[Math.floor(bars.length / 2)]!, bars.at(-1)!];
  const line = mode === 'line' && !unavailable && max > 0 ? path(bars) : null;
  return (
    <div
      className="chart"
      style={
        mode
          ? ({
              '--axis-width': `${Math.max(5, ...lines.map((n) => format(n).length)) + 2}ch`,
            } as React.CSSProperties)
          : undefined
      }
    >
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
        {mode && max > 0 && (
          <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true" fill="none">
            {line && (
              <>
                <defs>
                  <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                    <stop stopColor="var(--accent)" stopOpacity=".2" />
                    <stop offset="1" stopColor="var(--accent)" stopOpacity=".015" />
                  </linearGradient>
                </defs>
                <path
                  fill={`url(#${gradient})`}
                  d={`${line} L${1000 - 500 / bars.length},200 L${500 / bars.length},200 Z`}
                />
              </>
            )}
            {comparison && (
              <path
                d={path(comparison)}
                stroke="var(--secondary)"
                style={mode === 'bars' ? { filter: 'drop-shadow(0 1px 1px var(--surface))' } : undefined}
                strokeWidth="1.6"
                strokeDasharray="5 5"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {line && (
              <path
                d={line}
                stroke="var(--accent)"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
        )}
        {mode && !max && <p>{unavailable ?? t.chartNone}</p>}
        <div className="columns">
          {bars.map((bar, i) => (
            <span
              key={bar.day}
              className={i === at ? 'on' : undefined}
              onPointerEnter={() => setAt(i)}
              onPointerDown={() => setAt(i)}
            >
              {mode === 'line' ? (
                at === i &&
                !unavailable && <b style={{ bottom: `${(Math.max(0, bar.value) / top) * 100}%` }} />
              ) : (
                <i style={{ height: `${(Math.max(0, bar.value) / top) * 100}%` }} />
              )}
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
              <strong>{current.value}</strong>
              <small>{current.date}</small>
              {prior && (
                <>
                  <strong>{prior.value}</strong>
                  <small>{prior.date}</small>
                </>
              )}
            </>
          )}
        </div>
      </div>
      <div className="axis" aria-hidden="true" data-week={daily || undefined}>
        {labels.map((bar, i) => (
          <small key={i}>{brief(bar.day)}</small>
        ))}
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
                {comparison && <th scope="col">{board.before}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.day}>
                  <th scope="row">{row.date}</th>
                  <td>{row.value}</td>
                  {row.prior && (
                    <td>
                      {row.prior.date} · {row.prior.value}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
