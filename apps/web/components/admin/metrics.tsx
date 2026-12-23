'use client';
import Link from 'next/link';
import { useState } from 'react';
import { formatPrice } from '@/lib/money';
import { bars, isWeekly, PERIOD_DAYS, type PeriodDays } from '@/lib/stats';
import type { PlatformMetrics, User } from '@/lib/types';
import { useMessages } from '../i18n';
import { BarChart } from '../studio/chart';
import { Figures, useNumbers } from '../studio/stats';
import { moneyList } from './creators';
import { AdminShell } from './shell';

const PATH = '/admin/kennzahlen';

/** Zahlen der Plattform (A-8) und wo Creator beim Einrichten aufhören (ON-11). */
export function Metrics({
  user,
  days,
  now,
  before,
}: {
  user: User;
  days: PeriodDays;
  now: PlatformMetrics;
  before: PlatformMetrics;
}) {
  const { admin: t, stats, onboarding } = useMessages();
  const { number, percent } = useNumbers();
  const currencies = now.volume.map((amount) => amount.currency);
  const [chosen, setChosen] = useState('CHF');
  const currency = currencies.includes(chosen) ? chosen : (currencies[0] ?? chosen);
  const weekly = isWeekly(days);
  const money = (amounts: PlatformMetrics['volume']) => moneyList(amounts) || formatPrice(0);
  const started = now.onboarding[0]!.entered;
  const most = Math.max(1, ...now.onboarding.map((step) => step.entered));
  return (
    <AdminShell user={user} view="metrics">
      <nav className="segments fit" aria-label={stats.period}>
        {PERIOD_DAYS.map((n) => (
          <Link
            key={n}
            href={n === 30 ? PATH : `${PATH}?tage=${n}`}
            aria-current={n === days ? 'page' : undefined}
          >
            {stats.periods[n]}
          </Link>
        ))}
      </nav>
      <Figures
        title={stats.numbers}
        numbers={[
          [t.volume, money(now.volume), stats.before(money(before.volume))],
          [t.platformRevenue, money(now.platform_revenue), stats.before(money(before.platform_revenue))],
          [t.activeCreators, number(now.active_creators), stats.before(number(before.active_creators))],
          [t.creatorsOnline, number(now.creators_online), t.today],
          [t.creatorsWithPayout, number(now.creators_with_payout), t.today],
          [t.creatorsStarted, number(started), stats.before(number(before.onboarding[0]!.entered))],
        ]}
      />
      <p className="sub">{t.metricsNote}</p>
      <section className="panel" aria-labelledby="volume-title">
        <div className="topline">
          <h2 id="volume-title">
            {t.volume} <small>{weekly ? stats.perWeek : stats.perDay}</small>
          </h2>
          {currencies.length > 1 && (
            <div className="picks">
              <select
                aria-label={stats.currency}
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
          key={`${days} ${currency}`}
          bars={bars(now, 'volume', currency)}
          weekly={weekly}
          label={`${t.volume} ${weekly ? stats.perWeek : stats.perDay}`}
          unit={100}
          format={(value) => formatPrice(value, currency)}
        />
      </section>
      <section className="panel" aria-labelledby="funnel-title">
        <header>
          <h2 id="funnel-title">{t.funnel}</h2>
          <p className="sub">{t.funnelNote}</p>
        </header>
        {started ? (
          <>
            <ol className="shares">
              {now.onboarding.map(({ step, entered, completed, drop_off_bps }) => (
                <li key={step}>
                  <span>
                    {step}. {onboarding.steps[step - 1]}
                    {drop_off_bps > 0 && <small>{t.dropOff(percent(drop_off_bps))}</small>}
                  </span>
                  <b>{t.ofEntered(number(completed), number(entered))}</b>
                  <i aria-hidden="true" style={{ width: `${(completed / most) * 100}%` }} />
                </li>
              ))}
            </ol>
            <p className="inner sub">
              {now.median_seconds_to_draft === null
                ? t.noDraft
                : t.toDraft(Math.max(1, Math.round(now.median_seconds_to_draft / 60)))}
            </p>
          </>
        ) : (
          <p className="nothing">{t.noFunnel}</p>
        )}
      </section>
    </AdminShell>
  );
}
