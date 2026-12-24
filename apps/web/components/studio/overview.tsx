'use client';
import { addDays } from '@aera/core/time';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { formatPrice } from '@/lib/money';
import { dayName, shortDay } from '@/lib/post-time';
import { change, levelTicks, ticks } from '@/lib/stats';
import type { PostDraft, StudioOverview } from '@/lib/types';
import { useArea } from '../area/area';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { Thumb } from './post-parts';
import { useNumbers } from './stats';

export interface DayPost {
  day: string;
  post: PostDraft;
}
type Metric = 'revenue' | 'members' | 'views';
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Kurve mit waagrechter Tangente an jedem Hoch und Tief, damit sie nie über einen Wert hinausschiesst. */
function curve(points: [number, number][]) {
  const slope = points.map((p, i) => {
    const before = p[1] - (points[i - 1] ?? p)[1];
    const after = (points[i + 1] ?? p)[1] - p[1];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return points
    .map(([x, y], i) => {
      if (!i) return `M${x},${y}`;
      const [px, py] = points[i - 1]!;
      const third = (x - px) / 3;
      return `C${px + third},${py + slope[i - 1]! / 3} ${x - third},${y - slope[i]! / 3} ${x},${y}`;
    })
    .join(' ');
}

/** Umsatz, aktive Mitglieder und Aufrufe mit der Vorperiode und den Beiträgen des Zeitraums (ST-2). */
export function Trends({ overview, posts }: { overview: StudioOverview; posts: DayPost[] | null }) {
  const t = useMessages().studio.board;
  const { data } = useArea();
  const { number, percent } = useNumbers();
  const { days, revenue, members, post_views: views, from } = overview;
  const [metric, setMetric] = useState<Metric>(revenue ? 'revenue' : views ? 'views' : 'members');
  const [compare, setCompare] = useState(true);
  const [pins, setPins] = useState(true);
  const [chosen, setChosen] = useState(data.creator.default_currency);
  const sales = revenue?.find((r) => r.currency === chosen) ?? revenue?.[0];
  const currency = sales?.currency ?? chosen;
  const values: Record<Metric, number[] | null> = {
    revenue: revenue && (sales?.values ?? members.map(() => 0)),
    members,
    views,
  };
  const format = (key: Metric, value: number) =>
    key === 'revenue' ? formatPrice(value, currency) : number(value);
  const shown = (['revenue', 'members', 'views'] as const).filter((key) => values[key]);
  const showPins = pins && Boolean(posts);
  const line = metric === 'members';
  return (
    <section className="trends" aria-label={t.label(days)}>
      <div className="metrics">
        {shown.map((key) => {
          const all = values[key]!;
          const [before, now] = [all.slice(0, days), all.slice(days)];
          const [last, value] = key === 'members' ? [before.at(-1)!, now.at(-1)!] : [sum(before), sum(now)];
          const delta = change(value, last);
          const [unit, amount] =
            key === 'revenue' ? format(key, value).split('\u00a0') : [null, number(value)];
          const share = delta === null ? '' : percent(Math.abs(delta));
          return (
            <button
              key={key}
              type="button"
              className="metric"
              aria-pressed={key === metric}
              onClick={() => setMetric(key)}
            >
              <span className="metric-name">
                <span className="long">{t.metrics[key]}</span>
                <span className="short">
                  {t.brief[key]}
                  {key === 'revenue' && ` (${currency})`}
                </span>
              </span>
              <span className="metric-value">
                <span className="amount">
                  {unit && <span className="unit">{unit}&nbsp;</span>}
                  {amount}
                </span>
                {delta !== null && (
                  <span
                    className={`gain ${delta < 0 ? 'down' : delta ? '' : 'same'}`}
                    title={t.change(`${delta < 0 ? '−' : '+'}${share}`, format(key, last))}
                  >
                    {delta !== 0 && <Icon name="external" size={14} />}
                    {delta < 0 && <span className="vh">−</span>}
                    {share}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <Graph
        key={`${metric} ${days} ${currency}`}
        first={addDays(from, days)}
        now={values[metric]!.slice(days)}
        before={compare ? values[metric]!.slice(0, days) : null}
        metric={metric}
        posts={showPins ? posts! : []}
        marked={showPins}
        format={(value) => format(metric, value)}
      />
      <div className="legend">
        <span className={`legend-key ${line || !showPins ? 'full' : ''} ${line ? 'line' : ''}`}>
          <span className="long">{t.current(days)}</span>
          <span className="short">{t.now}</span>
        </span>
        {!line && showPins && <span className="legend-key full">{t.postDay}</span>}
        <button
          type="button"
          className={`legend-key was ${line ? 'line' : ''}`}
          aria-pressed={compare}
          title={t.beforeHint}
          onClick={() => setCompare(!compare)}
        >
          {t.before}
        </button>
        <span className="legend-end">
          {metric === 'revenue' && (revenue?.length ?? 0) > 1 && (
            <select
              aria-label={t.currency}
              value={currency}
              onChange={({ target }) => setChosen(target.value)}
            >
              {revenue!.map((r) => (
                <option key={r.currency}>{r.currency}</option>
              ))}
            </select>
          )}
          {posts && (
            <button
              type="button"
              className="pin-switch"
              aria-pressed={pins}
              title={t.postsHint}
              onClick={() => setPins(!pins)}
            >
              <span aria-hidden="true">
                <Icon name="ok" size={12} />
              </span>
              {t.posts}
            </button>
          )}
        </span>
      </div>
    </section>
  );
}

function Graph({
  first,
  now,
  before,
  metric,
  posts,
  marked,
  format,
}: {
  /** Tag des ersten Werts. */
  first: string;
  now: number[];
  before: number[] | null;
  metric: Metric;
  posts: DayPost[];
  /** Tage mit Beitrag heben sich ab. */
  marked: boolean;
  format: (value: number) => string;
}) {
  const { stats, studio, area } = useMessages();
  const t = studio.board;
  const locale = useLocale();
  const hint = useId();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [at, setAt] = useState<number | null>(null);
  /** Der Zeiger liegt auf dem Bild eines Beitrags. */
  const [pinned, setPinned] = useState(false);
  const [list, setList] = useState<DayPost[] | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const count = now.length;
  const line = metric === 'members';
  const every = [...now, ...(before ?? [])];
  const lines = line ? levelTicks(every) : ticks(Math.max(...every), metric === 'revenue' ? 100 : 1, 4);
  const [floor, top] = [lines[0]!, lines.at(-1)!];
  // Nach einer Rückerstattung kann ein Tag im Minus liegen.
  const y = (value: number) => (Math.max(0, value - floor) / (top - floor)) * 100;
  const x = (i: number) => ((i + 0.5) / count) * 100;
  const day = (i: number) => addDays(first, i);
  const short = (i: number) => shortDay(day(i), 'UTC', locale);
  const slot = width / count;
  const bar = Math.max(2, Math.min(20, slot * 0.64));
  const path = (values: number[]) => curve(values.map((v, i) => [x(i), 100 - y(v)]));
  const shown = (width < 330 ? 3 : width < 440 ? 4 : width < 560 ? 5 : 7) - 1;
  const dates = Array.from({ length: shown + 1 }, (_, i) => Math.round((i * (count - 1)) / shown));

  const byDay = now.map((_, i) => posts.filter((entry) => entry.day === day(i)));
  // Wo Bilder sich überdecken würden, bleibt nur das erste stehen.
  let last = -Infinity;
  const pins = byDay.flatMap((group, i) => {
    const px = (x(i) / 100) * width;
    if (!group.length || px - last < (width < 560 ? 42 : 54)) return [];
    last = px;
    return [{ group, i }];
  });
  const point = (i: number | null, pin = false) => {
    setAt(i);
    setPinned(pin);
  };
  const hit = at === null || !pinned ? null : byDay[at]!;
  return (
    <div className="graph" ref={box}>
      <div
        className="graph-plot"
        role="group"
        tabIndex={0}
        aria-label={t.perDay(t.metrics[metric])}
        aria-describedby={hint}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget && event.key !== 'Escape') return;
          const end = count - 1;
          const to = {
            ArrowLeft: at === null ? end : Math.max(0, at - 1),
            ArrowRight: at === null ? 0 : Math.min(end, at + 1),
            Home: 0,
            End: end,
            Escape: null,
          }[event.key];
          if (to === undefined) return;
          event.preventDefault();
          point(to);
        }}
        onBlur={() => point(null)}
        onPointerLeave={() => point(null)}
      >
        {lines.map((value) => (
          <span className="grid-line" key={value} style={{ bottom: `${y(value)}%` }}>
            <small>{metric === 'revenue' ? format(value).split('\u00a0')[1] : format(value)}</small>
          </span>
        ))}
        {line && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path className="fill" d={`${path(now)}L${x(count - 1)},100H${x(0)}Z`} />
            {before && <path className="was" d={path(before)} />}
            <path className="trace" d={path(now)} />
          </svg>
        )}
        <div className="graph-days">
          {now.map((value, i) => (
            <span
              key={i}
              className={i === at ? 'on' : undefined}
              onPointerEnter={() => point(i)}
              onPointerDown={() => point(i)}
            >
              {line ? (
                i === at && <b className="spot" style={{ bottom: `${y(value)}%` }} />
              ) : (
                <>
                  <i
                    className={!marked || byDay[i]!.length ? 'full' : undefined}
                    style={{ height: `${y(value)}%`, width: bar }}
                  />
                  {before && (
                    <b
                      className="was"
                      style={{ bottom: `${y(before[i]!)}%`, width: Math.min(slot * 0.92, bar + 5) }}
                    />
                  )}
                </>
              )}
            </span>
          ))}
        </div>
        {!every.some(Boolean) && <p className="graph-none">{t.none}</p>}
        {pins.map(({ group, i }) => {
          const { post } = group[0]!;
          const label = `${short(i)}: ${group.map((entry) => entry.post.title || area.untitled).join(', ')}`;
          const props = {
            className: 'pin',
            'aria-label': label,
            style: { left: `${x(i)}%`, bottom: `${y(now[i]!)}%` },
            onPointerEnter: () => point(i, true),
            onFocus: () => point(i, true),
          };
          const cover = <Thumb post={post} />;
          return group.length > 1 ? (
            <button key={i} type="button" aria-haspopup="dialog" onClick={() => setList(group)} {...props}>
              {cover}
              <span className="pin-count" aria-hidden="true">
                {group.length}
              </span>
            </button>
          ) : (
            <Link key={i} href={`/studio/auswertungen/${post.id}`} {...props}>
              {cover}
            </Link>
          );
        })}
        <div
          className="graph-tip"
          role="status"
          hidden={at === null}
          data-left={at !== null && x(at) > 60 ? '' : undefined}
          style={at === null ? undefined : { left: `${x(at)}%`, bottom: `${Math.min(70, y(now[at]!))}%` }}
        >
          {at !== null && (
            <>
              {dayName(day(at), locale)}
              <strong>
                {hit?.length
                  ? hit.length > 1
                    ? studio.dayCount(hit.length)
                    : hit[0]!.post.title || area.untitled
                  : format(now[at]!)}
              </strong>
              {hit?.length ? (
                <span>{t.value[metric](format(now[at]!))}</span>
              ) : (
                before && (
                  <span>
                    {t.before} {format(before[at]!)}
                  </span>
                )
              )}
            </>
          )}
        </div>
      </div>
      <div className="graph-dates" aria-hidden="true">
        {dates.map((i, n) => (
          <small
            key={i}
            className={n === 0 ? 'first' : n === shown ? 'last' : undefined}
            style={n === 0 || n === shown ? undefined : { left: `${x(i)}%` }}
          >
            {short(i)}
          </small>
        ))}
      </div>
      <p className="vh" id={hint}>
        {stats.chartHint}
      </p>
      {list && (
        <Dialog title={t.postsOf(dayName(list[0]!.day, locale))} onClose={() => setList(null)}>
          <ul>
            {list.map(({ post }) => (
              <li key={post.id}>
                <Link className="post-open" href={`/studio/auswertungen/${post.id}`}>
                  <Thumb post={post} />
                  <span className="post-info">
                    <strong>{post.title || area.untitled}</strong>
                    <small>{studio.type[post.type]}</small>
                  </span>
                  <Icon name="right" size={16} />
                </Link>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
    </div>
  );
}
