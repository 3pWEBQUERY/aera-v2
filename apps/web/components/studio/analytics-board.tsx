'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { formatPrice } from '@/lib/money';
import {
  analyticsBars,
  change,
  defaultView,
  isWeekly,
  METRICS,
  PERIOD_DAYS,
  readView,
  type Metric,
  type PeriodDays,
  type StatsView,
} from '@/lib/stats';
import type { AnalyticsSummary } from '@/lib/types';
import { useArea } from '../area/area';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { useHydrated } from '../use-hydrated';
import { BarChart } from './chart';
import { useSum } from './member-parts';
import styles from './analytics-board.module.css';

const icons: Record<Metric, IconName> = {
  revenue: 'receipt',
  visits: 'eye',
  new_members: 'person',
  mrr: 'repeat',
  active_members: 'community',
  post_views: 'posts',
  churn_bps: 'percent',
  recovered_payments: 'card',
};

function useView() {
  const { user, creator } = useArea().data;
  const key = `ovateo:stats:${user.id}:${creator.id}`;
  const hydrated = useHydrated();
  const saved = useMemo(() => {
    try {
      return hydrated ? readView(localStorage.getItem(key)) : defaultView;
    } catch {
      return defaultView;
    }
  }, [key, hydrated]);
  const [draft, setDraft] = useState<StatsView>();
  const view = draft ?? saved;
  function update(patch: Partial<StatsView>) {
    const next = { ...view, ...patch };
    setDraft(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Bei gesperrtem Browserspeicher gilt die Auswahl für die offene Seite.
    }
  }
  return { view, update };
}

function Customize({
  labels,
  visible,
  save,
  close,
}: {
  labels: Record<Metric, string>;
  visible: Metric[];
  save: (keys: Metric[]) => void;
  close: () => void;
}) {
  const { stats: t, area } = useMessages();
  const [selected, setSelected] = useState(visible);
  const move = (i: number, step: number) => {
    const next = [...selected];
    next.splice(i, 1);
    next.splice(i + step, 0, selected[i]!);
    setSelected(next);
  };
  return (
    <Dialog title={t.customize} onClose={close}>
      <p className={styles.hint}>{t.customizeHint}</p>
      <ul className={styles.options}>
        {[...selected, ...METRICS.filter((key) => !selected.includes(key))].map((key, i) => {
          const checked = i < selected.length;
          return (
            <li key={key}>
              <label>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={checked && selected.length === 1}
                  onChange={() =>
                    setSelected(checked ? selected.filter((k) => k !== key) : [...selected, key])
                  }
                />
                {labels[key]}
              </label>
              {checked && (
                <>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={!i}
                    aria-label={area.up(labels[key])}
                    onClick={() => move(i, -1)}
                  >
                    <Icon name="up" size={17} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={i === selected.length - 1}
                    aria-label={area.down(labels[key])}
                    onClick={() => move(i, 1)}
                  >
                    <Icon name="down" size={17} />
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" className={styles.reset} onClick={() => setSelected(defaultView.visible)}>
        {t.restore}
      </button>
      <div className={styles.actions}>
        <button type="button" className="btn" onClick={close}>
          {area.cancel}
        </button>
        <button type="button" className="btn primary" onClick={() => save(selected)}>
          {area.save}
        </button>
      </div>
    </Dialog>
  );
}

export function AnalyticsBoard({
  now,
  before,
  days,
  numbers: { number, percent },
  currency,
  currencies,
  onCurrency,
}: {
  now: AnalyticsSummary;
  before: AnalyticsSummary;
  days: PeriodDays;
  numbers: { number: (n: number) => string; percent: (n: number) => string };
  currency: string;
  currencies: string[];
  onCurrency: (currency: string) => void;
}) {
  const {
    stats: t,
    studio: { board },
  } = useMessages();
  const { view, update } = useView();
  const [editing, setEditing] = useState(false);
  const sum = useSum();
  const weekly = isWeekly(days);
  const labels = {
    ...t.metrics,
    mrr: t.mrr,
    recovered_payments: t.recovered,
    churn_bps: t.churn,
    active_members: board.metrics.members,
    post_views: board.metrics.views,
  };
  const price = (n: number) => formatPrice(n, currency);
  const format = (key: Metric) =>
    key === 'revenue' || key === 'mrr' ? price : key === 'churn_bps' ? percent : number;
  const values = (period: AnalyticsSummary) => {
    const totals = { revenue: 0, visits: 0, post_views: 0, active_members: 0 };
    for (const point of period.series) {
      if (point.metric === 'revenue' && point.currency === currency) totals.revenue += point.value;
      if (point.metric === 'visits' || point.metric === 'post_views') totals[point.metric] += point.value;
      if (point.metric === 'active_members') totals.active_members = point.value;
    }
    return {
      ...totals,
      mrr: period.mrr.find((v) => v.currency === currency)?.amount_minor ?? 0,
      new_members: period.new_members,
      churn_bps: period.churn_bps,
      recovered_payments: period.recovered_payments,
    };
  };
  const current = values(now);
  const prior = values(before);
  const active = view.active ?? view.visible.find((key) => current[key]) ?? view.visible[0]!;
  const previous = view.compare && prior[active] !== null;
  const period = weekly ? t.perWeek : t.perDay;
  const note = (key: Metric) => {
    if (key === 'mrr') return t.mrrNote;
    if (key === 'churn_bps') return now.churn_bps === null ? t.churnNone : t.churnNote(now.canceled_members);
    if (key === 'recovered_payments')
      return now.recovery_rate_bps === null
        ? t.recoveredNone
        : t.recoveredNote(sum(now.recovered_amount), percent(now.recovery_rate_bps));
    return t.before(format(key)(prior[key]));
  };
  return (
    <section className={styles.board} aria-label={t.numbers}>
      <div className={styles.toolbar}>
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
        <div className={styles.actions}>
          {currencies.length > 1 && (
            <div className="picks">
              <select
                aria-label={t.currency}
                value={currency}
                onChange={({ target }) => onCurrency(target.value)}
              >
                {currencies.map((key) => (
                  <option key={key}>{key}</option>
                ))}
              </select>
            </div>
          )}
          <button type="button" className="btn small" aria-haspopup="dialog" onClick={() => setEditing(true)}>
            <svg
              width="17"
              height="17"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.65"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M2 5.5h4m4 0h8M2 14.5h8m4 0h4" />
              <circle cx="8" cy="5.5" r="2" />
              <circle cx="12" cy="14.5" r="2" />
            </svg>
            {t.customize}
          </button>
        </div>
      </div>
      <div className={styles.cards} data-count={view.visible.length}>
        {view.visible.map((key) => {
          const value = current[key];
          const prev = prior[key];
          const delta = value === null || prev === null || key === 'churn_bps' ? null : change(value, prev);
          return (
            <button
              className={styles.card}
              type="button"
              key={key}
              aria-pressed={key === active}
              onClick={() => update({ active: key })}
            >
              <span className={styles.name}>
                <Icon name={icons[key]} size={17} />
                {labels[key]}
              </span>
              <span className={styles.value}>
                <strong>{value === null ? '–' : format(key)(value)}</strong>
                {delta !== null && delta !== 0 && (
                  <span className={styles.delta} data-positive={delta > 0}>
                    {delta > 0 ? '+' : ''}
                    {percent(delta)}
                  </span>
                )}
              </span>
              <small>{note(key)}</small>
            </button>
          );
        })}
      </div>
      <div className={`panel ${styles.graph}`}>
        <div className={styles.head}>
          <h2>
            {labels[active]}{' '}
            <small>
              {active === 'churn_bps'
                ? t.cumulative
                : active === 'mrr' || active === 'active_members'
                  ? weekly
                    ? t.weekEnd
                    : t.dayEnd
                  : period}
            </small>
          </h2>
          <div className={styles.actions}>
            <div className={styles.legend}>
              <span>{board.current(days)}</span>
              <label title={board.beforeHint}>
                <input
                  type="checkbox"
                  checked={previous}
                  disabled={prior[active] === null}
                  onChange={() => update({ compare: !view.compare })}
                />
                {board.before}
              </label>
            </div>
            <div className={`segments ${styles.switcher}`} role="group" aria-label={t.chart}>
              {(['line', 'bars'] as const).map((style) => {
                const title = style === 'line' ? t.lines : t.bars;
                return (
                  <button
                    key={style}
                    type="button"
                    title={title}
                    aria-label={title}
                    aria-pressed={view.style === style}
                    onClick={() => update({ style })}
                  >
                    {style === 'line' ? (
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 20 20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="m2 15 5-7 5 4 6-9" />
                      </svg>
                    ) : (
                      <Icon name="poll" size={18} />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <BarChart
          key={`${active} ${days} ${currency}`}
          bars={analyticsBars(now, active, currency)}
          comparison={previous ? analyticsBars(before, active, currency) : undefined}
          mode={view.style}
          weekly={weekly}
          unavailable={current[active] === null ? t.churnNone : undefined}
          label={`${labels[active]} ${period}`}
          unit={active === 'revenue' || active === 'mrr' ? 100 : active === 'churn_bps' ? 10 : 1}
          format={format(active)}
        />
      </div>
      {editing && (
        <Customize
          labels={labels}
          visible={view.visible}
          close={() => setEditing(false)}
          save={(visible) => {
            update({ visible, active: visible.includes(active) ? active : visible[0] });
            setEditing(false);
          }}
        />
      )}
    </section>
  );
}
