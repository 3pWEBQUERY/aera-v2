'use client';
import { formatLocale } from '@aera/core/translation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { withQuery } from '@/lib/community';
import { bars, isWeekly, PERIOD_DAYS, type PeriodDays } from '@/lib/stats';
import type { ForumAnalytics } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { BarChart } from './chart';
import { Shell } from './shell';
import { Figures, Shares, useNumbers } from './stats';

const METRICS = ['active_members', 'new_threads', 'replies'] as const;
type Metric = (typeof METRICS)[number];

/** «3 Stunden», in der grössten Einheit, die noch passt. */
function useSpan() {
  const locale = formatLocale(useLocale());
  return (seconds: number) => {
    const [unit, size] = (
      [
        ['day', 86_400],
        ['hour', 3600],
        ['minute', 60],
      ] as const
    ).find(([, size]) => seconds >= size * 1.5) ?? ['minute', 60];
    return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(
      Math.max(1, Math.round(seconds / size)),
    );
  };
}

/** Wie es in den Foren läuft: Aktive, Themen, Antwortzeit und wer Mitglied bleibt (FO-20). */
export function ForumStats({
  days,
  now,
  before,
  forums,
  chosen,
}: {
  days: PeriodDays;
  now: ForumAnalytics;
  before: ForumAnalytics;
  forums: { id: string; name: string }[];
  chosen?: string;
}) {
  const { stats: t, forumStudio } = useMessages();
  const s = forumStudio.stats;
  const { number, percent } = useNumbers();
  const span = useSpan();
  const router = useRouter();
  const [metric, setMetric] = useState<Metric>('active_members');
  const weekly = isWeekly(days);
  const path = (next: { days?: number; forum?: string }) => {
    const { days: n, forum } = { days, forum: chosen, ...next };
    return withQuery('/studio/forum/auswertung', { tage: n === 30 ? null : String(n), forum });
  };
  // Eine Person an zwei Tagen ist trotzdem nur eine. Darum gibt es Aktive nur je Tag, nie je Woche summiert.
  const metrics = METRICS.filter((key) => !weekly || key !== 'active_members');
  const shown = metrics.includes(metric) ? metric : metrics[0]!;
  const series = now.series.flatMap((row) =>
    METRICS.map((key) => ({ day: row.day, metric: key, value: row[key] })),
  );
  const { retention } = now;
  return (
    <Shell view="forum" title={s.title} back={{ href: '/studio/forum', label: s.back }}>
      <div className="stats-choice">
        <nav className="segments fit" aria-label={t.period}>
          {PERIOD_DAYS.map((n) => (
            <Link key={n} href={path({ days: n })} aria-current={n === days ? 'page' : undefined}>
              {t.periods[n]}
            </Link>
          ))}
        </nav>
        {forums.length > 1 && (
          <select
            aria-label={s.which}
            value={chosen ?? ''}
            onChange={({ target }) => router.push(path({ forum: target.value || undefined }))}
          >
            <option value="">{s.every}</option>
            {forums.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>
      <Figures
        title={t.numbers}
        numbers={[
          [s.active, number(now.active_members), s.activeNote(number(before.active_members))],
          [s.threads, number(now.new_threads), t.before(number(before.new_threads))],
          [s.replies, number(now.replies), t.before(number(before.replies))],
          [
            s.answer,
            now.answer_seconds === null ? '–' : span(now.answer_seconds),
            now.answer_seconds === null
              ? s.answerNone
              : before.answer_seconds === null
                ? s.answerNote
                : `${s.answerNote}, ${t.before(span(before.answer_seconds))}`,
          ],
          [
            s.share,
            now.answered_bps === null ? '–' : percent(now.answered_bps),
            now.answered_bps === null ? s.shareNone : s.shareNote(now.asked),
          ],
        ]}
      />
      <section className="panel" aria-labelledby="chart-title">
        <div className="topline">
          <h2 id="chart-title">
            {t.chart} <small>{weekly ? t.perWeek : t.perDay}</small>
          </h2>
          <div className="segments scroll" role="group" aria-labelledby="chart-title">
            {metrics.map((key) => (
              <button key={key} type="button" aria-pressed={key === shown} onClick={() => setMetric(key)}>
                {s.metrics[key]}
              </button>
            ))}
          </div>
        </div>
        <BarChart
          key={`${shown} ${days} ${chosen}`}
          bars={bars({ ...now, series }, shown)}
          weekly={weekly}
          label={`${s.metrics[shown]} ${weekly ? t.perWeek : t.perDay}`}
          unit={1}
          format={number}
        />
      </section>
      <div className="halves">
        {!chosen && forums.length > 1 && (
          <Shares
            title={s.perForum}
            none={t.chartNone}
            rows={now.forums.map((forum) => ({
              key: forum.id,
              name: forum.name,
              value: number(forum.active_members),
              size: forum.active_members,
              href: path({ forum: forum.id }),
            }))}
          />
        )}
        <Shares
          title={s.retention}
          none={s.retentionNone}
          note={retention ? `${s.retentionText} ${s.retentionNote}` : undefined}
          most={10_000}
          rows={
            retention
              ? (['active', 'others'] as const).map((key) => ({
                  key,
                  name: s.groups[key](retention[key].members),
                  value: percent(retention[key].stayed_bps),
                  size: retention[key].stayed_bps,
                }))
              : []
          }
        />
      </div>
    </Shell>
  );
}
