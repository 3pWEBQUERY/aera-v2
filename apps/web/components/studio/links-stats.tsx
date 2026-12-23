'use client';
import type { Network } from '@aera/core/link-page';
import { addDays } from '@aera/core/time';
import { useState } from 'react';
import { api } from '@/lib/api';
import { blockTitle, type DraftBlock } from '@/lib/link-blocks';
import { bars, isWeekly, PERIOD_DAYS, type PeriodDays } from '@/lib/stats';
import type { KeyCount, LinkPageStats } from '@/lib/types';
import { useMessages } from '../i18n';
import { useAction } from '../use-action';
import { BarChart } from './chart';
import { Figures, Shares, useNumbers, useSource } from './stats';

/** Aufrufe und Klicks der Link-Seite, je Baustein, Herkunft und Gerät. */
export function LinkStats({
  first,
  slug,
  blocks,
}: {
  first: LinkPageStats;
  slug: string;
  blocks: DraftBlock[];
}) {
  const messages = useMessages();
  const { linkStudio: t, stats: s } = messages;
  const { number } = useNumbers();
  const source = useSource();
  const { run, pending, error } = useAction();
  const [days, setDays] = useState<PeriodDays>(30);
  const [stats, setStats] = useState(first);
  const [metric, setMetric] = useState<'views' | 'clicks'>('views');
  const weekly = isWeekly(days);
  const names = { views: t.views, clicks: t.clicksTotal };

  const rows = (list: KeyCount[], name: (key: string) => string) =>
    list.map(({ key, count }) => ({ key, name: name(key), value: number(count), size: count }));
  const known = stats.clicks_by_block.filter(({ key }) => blocks.some((block) => block.id === key));
  const gone = stats.clicks_by_block
    .filter((row) => !known.includes(row))
    .reduce((sum, row) => sum + row.count, 0);
  const blockName = (key: string) => {
    const block = blocks.find(({ id }) => id === key);
    return block ? blockTitle(block, messages.linkSite.networks) || t.kinds[block.kind][0]! : t.gone;
  };
  return (
    <div className="link-stats" aria-busy={pending !== null}>
      <div className="segments fit" role="group" aria-label={s.period}>
        {PERIOD_DAYS.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === days}
            onClick={() =>
              void run('stats', async () => {
                const from = addDays(first.to, 1 - n);
                setStats(
                  await api<LinkPageStats>(
                    'GET',
                    `/link-page/stats?from=${from}&to=${first.to}&slug=${slug}`,
                  ),
                );
                setDays(n);
              })
            }
          >
            {s.periods[n]}
          </button>
        ))}
      </div>
      <p className="err" role="alert">
        {error}
      </p>
      <Figures
        title={s.numbers}
        numbers={[
          [t.views, number(stats.views), t.viewsNote],
          [t.clicksTotal, number(stats.clicks), t.clicksTotalNote],
          [
            t.rate,
            stats.views ? number(Math.round((stats.clicks / stats.views) * 10) / 10) : '–',
            t.rateNote,
          ],
        ]}
      />
      <section className="panel" aria-labelledby="links-chart">
        <div className="topline">
          <h2 id="links-chart">
            {s.chart} <small>{weekly ? s.perWeek : s.perDay}</small>
          </h2>
          <div className="segments" role="group" aria-labelledby="links-chart">
            {(['views', 'clicks'] as const).map((key) => (
              <button key={key} type="button" aria-pressed={key === metric} onClick={() => setMetric(key)}>
                {names[key]}
              </button>
            ))}
          </div>
        </div>
        <BarChart
          key={`${metric} ${days}`}
          bars={bars(stats, metric)}
          weekly={weekly}
          label={`${names[metric]} ${weekly ? s.perWeek : s.perDay}`}
          unit={1}
          format={number}
        />
      </section>
      <div className="halves">
        <Shares
          title={t.byBlock}
          none={t.noClicks}
          rows={rows([...known, ...(gone ? [{ key: '', count: gone }] : [])], blockName)}
        />
        <Shares title={t.bySource} none={t.noViews} rows={rows(stats.views_by_source, source)} />
        <Shares
          title={t.byDevice}
          none={t.noViews}
          rows={rows(stats.views_by_device, (key) => t.devices[key as keyof typeof t.devices] ?? key)}
        />
        {stats.clicks_by_network.length > 0 && (
          <Shares
            title={t.byNetwork}
            rows={rows(stats.clicks_by_network, (key) => messages.linkSite.networks[key as Network] ?? key)}
          />
        )}
      </div>
      <p className="sub">{t.privacy}</p>
    </div>
  );
}
