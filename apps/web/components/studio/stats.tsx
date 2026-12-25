'use client';
import { formatLocale } from '@aera/core/translation';
import Link from 'next/link';
import { useState } from 'react';
import { formatPrice } from '@/lib/money';
import { bars, isWeekly, METRICS, PERIOD_DAYS, type Metric, type PeriodDays } from '@/lib/stats';
import type { AnalyticsSummary, Cohort, Money, NamedMoney, PostDraft, PostStats } from '@/lib/types';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { BarChart } from './chart';
import { Cohorts } from './cohorts';
import { useSum } from './member-parts';
import { Shell } from './shell';

/** Summen je Währung über mehrere Zeilen. */
function total(rows: { amount: Money[] }[]): Money[] {
  const sums = new Map<string, number>();
  for (const { amount } of rows)
    for (const { currency, amount_minor } of amount)
      sums.set(currency, (sums.get(currency) ?? 0) + amount_minor);
  return [...sums].map(([currency, amount_minor]) => ({ currency, amount_minor }));
}
const count = (rows: { count: number }[]) => rows.reduce((sum, row) => sum + row.count, 0);

export function useNumbers() {
  const locale = formatLocale(useLocale());
  return {
    number: (value: number) => new Intl.NumberFormat(locale).format(value),
    percent: (bps: number) =>
      new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(bps / 10_000),
  };
}
/** Name einer Herkunft: «Direkt», «Instagram» oder die Adresse einer Website. */
export function useSource() {
  const t = useMessages().stats.source;
  return (key: string) =>
    key in t
      ? t[key as keyof typeof t]
      : key.includes('.')
        ? key
        : key.charAt(0).toUpperCase() + key.slice(1);
}

/** Umsatz, Mitgliedschaften und Aufrufe über einen Zeitraum, verglichen mit dem davor (ST-3). */
export function Stats({
  days,
  now,
  before,
  cohorts,
}: {
  days: PeriodDays;
  now: AnalyticsSummary;
  before: AnalyticsSummary;
  cohorts: Cohort[];
}) {
  const { payments, stats: t } = useMessages();
  const { number, percent } = useNumbers();
  const sum = useSum();
  const source = useSource();
  const { data } = useArea();
  const revenue = total(now.revenue_by_kind);
  const currencies = revenue.map((r) => r.currency);
  const [metric, setMetric] = useState<Metric>('revenue');
  const [chosen, setChosen] = useState(data.creator.default_currency);
  const currency = currencies.includes(chosen) ? chosen : (currencies[0] ?? chosen);
  // Ohne einen einzigen Besuch steht hier nichts dazu: Vielleicht wird noch gar nicht gezählt.
  const counted = now.visits_by_source.length > 0 || before.visits_by_source.length > 0;
  const numbers: [string, string, string][] = [
    [t.revenue, sum(revenue), t.before(sum(total(before.revenue_by_kind)))],
    [t.mrr, sum(now.mrr), t.mrrNote],
    ...(counted
      ? ([
          [t.visits, number(count(now.visits_by_source)), t.before(number(count(before.visits_by_source)))],
        ] as [string, string, string][])
      : []),
    [t.joined, number(now.new_members), t.before(number(before.new_members))],
    [
      t.churn,
      now.churn_bps === null ? '–' : percent(now.churn_bps),
      now.churn_bps === null ? t.churnNone : t.churnNote(now.canceled_members),
    ],
    [
      t.recovered,
      number(now.recovered_payments),
      now.recovery_rate_bps === null
        ? t.recoveredNone
        : t.recoveredNote(sum(now.recovered_amount), percent(now.recovery_rate_bps)),
    ],
  ];
  const money = (rows: NamedMoney[], name: (row: NamedMoney) => string, href?: (key: string) => string) =>
    rows.map((row) => ({
      key: row.key,
      name: name(row),
      value: sum(row.amount),
      size: row.amount.find((a) => a.currency === currency)?.amount_minor ?? 0,
      href: href?.(row.key),
    }));
  const counts = (rows: { key: string; count: number }[], name: (key: string) => string) =>
    rows.map((row) => ({ key: row.key, name: name(row.key), value: number(row.count), size: row.count }));
  const kinds = payments.kind as Record<string, string>;
  const reasons = t.reason as Record<string, string>;
  const weekly = isWeekly(days);
  return (
    <Shell view="stats">
      <nav className="segments fit" aria-label={t.period}>
        {PERIOD_DAYS.map((n) => (
          <Link
            key={n}
            href={n === 30 ? '/studio/auswertungen' : `/studio/auswertungen?tage=${n}`}
            aria-current={n === days ? 'page' : undefined}
          >
            {t.periods[n]}
          </Link>
        ))}
      </nav>
      <Figures title={t.numbers} numbers={numbers} />
      <section className="panel" aria-labelledby="chart-title">
        <div className="topline">
          <h2 id="chart-title">
            {t.chart} <small>{weekly ? t.perWeek : t.perDay}</small>
          </h2>
          <div className="segments scroll" role="group" aria-labelledby="chart-title">
            {METRICS.filter((key) => counted || key !== 'visits').map((key) => (
              <button key={key} type="button" aria-pressed={key === metric} onClick={() => setMetric(key)}>
                {t.metrics[key]}
              </button>
            ))}
          </div>
          {metric === 'revenue' && currencies.length > 1 && (
            <div className="picks">
              <select
                aria-label={t.currency}
                value={currency}
                onChange={({ target }) => setChosen(target.value)}
              >
                {currencies.map((key) => (
                  <option key={key}>{key}</option>
                ))}
              </select>
            </div>
          )}
        </div>
        <BarChart
          key={`${metric} ${days} ${currency}`}
          bars={bars(now, metric, currency)}
          weekly={weekly}
          label={`${t.metrics[metric]} ${weekly ? t.perWeek : t.perDay}`}
          unit={metric === 'revenue' ? 100 : 1}
          format={(value) => (metric === 'revenue' ? formatPrice(value, currency) : number(value))}
        />
      </section>
      <div className="halves">
        <Shares title={t.byKind} none={t.noSales} rows={money(now.revenue_by_kind, (r) => kinds[r.key]!)} />
        <Shares
          title={t.bySource}
          none={t.noSales}
          rows={money(now.revenue_by_source, (r) => source(r.key))}
        />
        {counted && (
          <Shares title={t.visitsBySource} none={t.noVisits} rows={counts(now.visits_by_source, source)} />
        )}
        {now.top_posts.length > 0 && (
          <Shares
            title={t.topPosts}
            rows={money(
              now.top_posts,
              (r) => r.label,
              (id) => `/studio/auswertungen/${id}`,
            )}
          />
        )}
        {now.cancellation_reasons.length > 0 && (
          <Shares title={t.reasons} rows={counts(now.cancellation_reasons, (key) => reasons[key] ?? key)} />
        )}
      </div>
      {cohorts.length > 0 && <Cohorts cohorts={cohorts} />}
    </Shell>
  );
}

export function Figures({ title, numbers }: { title: string; numbers: [string, string, string][] }) {
  return (
    <section className="panel" aria-label={title}>
      <dl className="figures thirds">
        {numbers.map(([name, value, note]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {value}
              <small>{note}</small>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Rangliste mit Balken. Die Zahl steht daneben, der Balken trägt nur den Vergleich. */
export function Shares({
  title,
  none,
  note,
  rows,
  most = Math.max(1, ...rows.map((row) => row.size)),
}: {
  title: string;
  none?: string;
  /** Erklärung unter den Balken. */
  note?: string;
  /** Wert für einen vollen Balken; ohne Angabe der grösste. */
  most?: number;
  rows: { key: string; name: string; value: string; size: number; href?: string }[];
}) {
  const id = `anteil-${title.replace(/\s+/g, '-')}`;
  return (
    <section className="panel" aria-labelledby={id}>
      <header>
        <h2 id={id}>{title}</h2>
      </header>
      {rows.length ? (
        <ul className="shares">
          {rows.slice(0, 8).map((row) => (
            <li key={row.key}>
              {row.href ? <Link href={row.href}>{row.name}</Link> : <span>{row.name}</span>}
              <b>{row.value}</b>
              <i aria-hidden="true" style={{ width: `${Math.max(0, (row.size / most) * 100)}%` }} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="nothing">{none}</p>
      )}
      {note && <p className="sub">{note}</p>}
    </section>
  );
}

/** Aufrufe, Kaufanteil, Umsatz und Herkunft eines Beitrags (V-8). */
export function PostStatsPage({ post, stats }: { post: PostDraft; stats: PostStats }) {
  const { area, stats: t } = useMessages();
  const { number, percent } = useNumbers();
  const sum = useSum();
  const source = useSource();
  const counted = stats.views > 0;
  const sells = post.prices.length > 0 || stats.purchases > 0;
  return (
    <Shell
      view="stats"
      title={post.title || area.untitled}
      back={{ href: '/studio/auswertungen', label: t.back }}
    >
      <Figures
        title={t.numbers}
        numbers={[
          [t.views, counted ? number(stats.views) : '–', counted ? t.postRange : t.notCounted],
          [t.preview, counted ? number(stats.preview_views) : '–', t.previewNote],
          ...(sells
            ? ([
                [t.purchases, number(stats.purchases), `${sum(stats.revenue)}, ${t.revenueNote}`],
                [
                  t.conversion,
                  stats.conversion_bps === null ? '–' : percent(stats.conversion_bps),
                  stats.conversion_bps === null ? t.conversionNone : t.conversionNote,
                ],
              ] as [string, string, string][])
            : []),
        ]}
      />
      <Shares
        title={t.sources}
        none={t.notCounted}
        rows={stats.sources.map((row) => ({
          key: row.source,
          name: source(row.source),
          value: number(row.views),
          size: row.views,
        }))}
      />
    </Shell>
  );
}
