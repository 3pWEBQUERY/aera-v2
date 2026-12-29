'use client';
import { formatLocale } from '@aera/core/translation';
import Link from 'next/link';
import { useState } from 'react';
import type { PeriodDays } from '@/lib/stats';
import type { AnalyticsSummary, Cohort, NamedMoney, PostDraft, PostStats } from '@/lib/types';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { AnalyticsBoard } from './analytics-board';
import { Cohorts } from './cohorts';
import { useSum } from './member-parts';
import { Shell } from './shell';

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
  const { payments, wishes, stats: t, assistant } = useMessages();
  const numbers = useNumbers();
  const sum = useSum();
  const source = useSource();
  const { data } = useArea();
  const [chosen, setChosen] = useState<string>();
  const currencies = [
    ...new Set(
      [now, before].flatMap((period) =>
        period.series.flatMap((point) => (point.currency ? [point.currency] : [])),
      ),
    ),
  ];
  const preferred = data.creator.default_currency;
  const sales = now.revenue_by_kind.flatMap((row) => row.amount.map((amount) => amount.currency));
  const available = sales.length ? sales : currencies;
  const currency =
    chosen && currencies.includes(chosen)
      ? chosen
      : available.includes(preferred)
        ? preferred
        : (available[0] ?? preferred);
  const counted = now.visits_by_source.length > 0 || before.visits_by_source.length > 0;
  const money = (rows: NamedMoney[], name: (row: NamedMoney) => string, href?: (key: string) => string) =>
    rows.map((row) => ({
      key: row.key,
      name: name(row),
      value: sum(row.amount),
      size: row.amount.find((a) => a.currency === currency)?.amount_minor ?? 0,
      href: href?.(row.key),
    }));
  const counts = (rows: { key: string; count: number }[], name: (key: string) => string) =>
    rows.map((row) => ({
      key: row.key,
      name: name(row.key),
      value: numbers.number(row.count),
      size: row.count,
    }));
  const kinds = payments.kind as Record<string, string>;
  const reasons = t.reason as Record<string, string>;
  return (
    <Shell
      view="stats"
      actions={
        !data.user.team && (
          <>
            <Link className="btn small" href="/studio/assistent#prognose">
              {assistant.forecast}
            </Link>
            <Link className="btn small" href="/studio/angebote/tests">
              {assistant.test}
            </Link>
          </>
        )
      }
    >
      <AnalyticsBoard
        key={data.user.id + data.creator.id}
        numbers={numbers}
        days={days}
        now={now}
        before={before}
        currencies={currencies}
        currency={currency}
        onCurrency={setChosen}
      />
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
      {!data.user.team && (
        <Link className="btn small" href="/studio/wunschliste">
          {wishes.support} ↗
        </Link>
      )}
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
