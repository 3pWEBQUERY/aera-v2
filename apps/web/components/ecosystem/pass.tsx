'use client';
import { useState } from 'react';
import type { FanPass, PassEntry, PassItem } from '@aera/core/ecosystem';
import { api } from '@/lib/api';
import { formatLocale } from '@aera/core/translation';
import type { PassCopy } from '@/messages/fan-pass';
import { useLocale, useMessages } from '../i18n';
import { useHydrated } from '../use-hydrated';
import styles from './ecosystem.module.css';

function Shopping({ recipes, copy }: { recipes: PassEntry[]; copy: PassCopy }) {
  const locale = formatLocale(useLocale());
  const [excluded, exclude] = useState<string[]>([]);
  const amounts = new Map<string, { title: string; unit: string; amount: number }>();
  for (const r of recipes) {
    if (excluded.includes(r.id)) continue;
    for (const s of r.ingredients ?? []) {
      const key = JSON.stringify([s.title.toLowerCase(), s.unit, s.amount > 0]);
      amounts.set(key, { ...s, amount: (amounts.get(key)?.amount ?? 0) + s.amount });
    }
  }
  return (
    <section className={styles.box}>
      <div className={styles.row}>
        <h2>{copy.shopping}</h2>
        <button className="btn" onClick={() => window.print()}>
          {copy.print}
        </button>
      </div>
      <p>{copy.select}</p>
      {recipes.map((r) => (
        <label key={r.id} className={styles.check}>
          <input
            type="checkbox"
            checked={!excluded.includes(r.id)}
            onChange={(e) =>
              exclude(e.target.checked ? excluded.filter((x) => x !== r.id) : [...excluded, r.id])
            }
          />
          {r.title} · {r.servings} {copy.servings}
        </label>
      ))}
      <ul className={styles.rows}>
        {Array.from(amounts, ([key, s]) => (
          <li key={key}>
            <span>{s.title}</span>
            <b>
              {s.amount > 0 ? Number(s.amount.toFixed(2)).toLocaleString(locale) : ''} {s.unit}
            </b>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PersonalPass({
  initial,
  copy,
  name,
  timeZone,
}: {
  initial: FanPass;
  copy: PassCopy;
  name: string | null;
  timeZone: string;
}) {
  const locale = formatLocale(useLocale());
  const messages = useMessages();
  const ready = useHydrated();
  const [saved, setSaved] = useState(initial.saved);
  const [tab, select] = useState(() => {
    if (initial.saved.length) return 'plan';
    if (initial.memberships.length || initial.tickets.length || initial.library.length) return 'access';
    if (initial.rewards.length || initial.streaks.length) return 'rewards';
    return initial.history.length ? 'history' : 'plan';
  });
  const [busy, pending] = useState(false);
  const [error, fail] = useState(false);
  const { memberships, library, tickets, rewards, history, streaks } = initial;
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeZone: value.length === 10 ? 'UTC' : timeZone,
    }).format(new Date(value));
  const planned = [...saved].sort(
    (a, b) =>
      Number(!!a.completed_at) - Number(!!b.completed_at) ||
      (a.planned_on ?? '~').localeCompare(b.planned_on ?? '~'),
  );
  const completed = saved.filter((x) => x.completed_at);
  const recipes = planned.filter((r) => r.ingredients?.length);
  const tabs = [
    ['plan', copy.plan],
    ['access', copy.access],
    ['rewards', copy.milestones],
    ['history', copy.activity],
  ] as const;
  const labels = {
    ...messages.onboarding.types,
    photo: messages.onboarding.types.photography,
    cooking: copy.cooking,
    beauty: copy.beauty,
    travel: copy.travel,
    dev: copy.dev,
  };
  const empty = (title: string) => (
    <div className={styles.box}>
      <p>{title}</p>
      <div>
        <a className="btn" href="/entdecken">
          {messages.member.discover} ↗
        </a>
      </div>
    </div>
  );
  async function remove(item: PassEntry) {
    if (!window.confirm(copy.forget)) return;
    pending(true);
    fail(false);
    try {
      await api('POST', '/episodes/forget', { id: item.id, revision: item.revision });
      setSaved((current) => current.filter((x) => x.id !== item.id));
    } catch {
      fail(true);
    } finally {
      pending(false);
    }
  }
  function list(title: string, rows: PassItem[], kind = '') {
    if (!rows.length) return null;
    return (
      <section className={styles.box}>
        <h2>{title}</h2>
        <ul className={styles.rows}>
          {rows.map((item) => (
            <li key={item.id}>
              <a className={styles.grow} href={item.url}>
                <small>
                  {item.creator}
                  {kind === 'history'
                    ? item.detail
                      ? ' · ' + copy.vote + ' · ' + item.detail
                      : ' · ' + copy.waitlist
                    : ''}
                </small>
                <strong>
                  {kind === 'reward' && item.detail === 'post'
                    ? copy.post
                    : kind === 'reward' && item.detail === 'product'
                      ? copy.unlocked
                      : item.title}
                </strong>
              </a>
              <small>
                {item.months
                  ? new Intl.NumberFormat(locale, {
                      style: 'unit',
                      unit: 'month',
                      unitDisplay: 'long',
                    }).format(item.months) + ' · '
                  : ''}
                {kind === 'ticket'
                  ? new Intl.DateTimeFormat(locale, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                      timeZone,
                    }).format(new Date(item.date))
                  : kind === 'history' && item.detail
                    ? ''
                    : date(item.date)}
              </small>
            </li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <div className={styles.stack}>
      <div className={styles.pass}>
        <div className={styles.row}>
          <strong>Ovateo</strong>
          <span>FAN PASS</span>
        </div>
        <h2>{name || copy.mine}</h2>
        <div className={styles.counts}>
          {[
            [memberships.length, messages.library.memberships],
            [saved.length, copy.saved],
            [completed.length, messages.shop.completed],
          ].map(([n, label]) => (
            <div key={label}>
              <b>{n}</b>
              {label}
            </div>
          ))}
        </div>
      </div>
      <nav className={styles.tabs} aria-label="Fan Pass">
        {tabs.map(([key, title]) => (
          <button key={key} disabled={!ready} aria-pressed={key === tab} onClick={() => select(key)}>
            {title}
          </button>
        ))}
      </nav>
      {tab === 'plan' && (
        <>
          {!planned.length && empty(copy.first)}
          {error && <p role="alert">{copy.failed}</p>}
          {planned.map((item) => (
            <article className={styles.box} key={item.id}>
              <div className={styles.row}>
                <small>
                  {item.creator} · {labels[item.field]}
                </small>
                <b>
                  {item.live
                    ? '● ' + copy.live
                    : item.completed_at
                      ? messages.shop.completed
                      : item.planned_on
                        ? date(item.planned_on)
                        : ''}
                </b>
              </div>
              <h2>
                <a href={item.url}>{item.title}</a>
              </h2>
              {item.sponsor && (
                <small>
                  {copy.sponsor + ' '}
                  <bdi>{item.sponsor}</bdi>
                </small>
              )}
              {item.changed ? (
                <p>{copy.changed}</p>
              ) : (
                item.steps > 0 && (
                  <div className={styles.row}>
                    <progress aria-label={item.title} max={item.steps} value={item.done.length} />
                    <span>
                      {item.done.length} / {item.steps}
                    </span>
                  </div>
                )
              )}
              {item.note && <p className={styles.copy}>{item.note}</p>}
              <div className={styles.row}>
                <a className="btn" href={item.url}>
                  {item.done.length && !item.completed_at ? copy.resume : copy.episode} ↗
                </a>
                <button className="btn quiet" disabled={busy} onClick={() => remove(item)}>
                  {messages.shop.remove}
                </button>
              </div>
            </article>
          ))}
          {!!recipes.length && <Shopping recipes={recipes} copy={copy} />}
        </>
      )}
      {tab === 'access' && (
        <>
          {list(messages.library.memberships, memberships)}
          {list(copy.tickets, tickets, 'ticket')}
          {list(copy.products, library)}
          {!(tickets.length + library.length + memberships.length) && empty(copy.noAccess)}
        </>
      )}
      {tab === 'rewards' && (
        <>
          {streaks.length > 0 && (
            <section className={styles.box}>
              <h2>{copy.length}</h2>
              <ul className={styles.rows}>
                {streaks.map((row) => (
                  <li key={row.id}>
                    <strong>{row.creator}</strong>
                    <span>
                      {row.months === 0
                        ? copy.recent
                        : new Intl.NumberFormat(locale, {
                            style: 'unit',
                            unit: 'month',
                            unitDisplay: 'long',
                          }).format(row.months)}
                      {row.paused ? ' · ' + copy.paused : ''}
                    </span>
                  </li>
                ))}
              </ul>
              <small>{copy.exclude}</small>
            </section>
          )}
          {list(copy.rewards, rewards, 'reward')}
          {list(
            copy.finished,
            completed
              .map((x) => ({ ...x, date: x.completed_at! }))
              .sort((a, b) => b.date.localeCompare(a.date)),
          )}
          {!(completed.length + rewards.length + streaks.length) && empty(copy.noRewards)}
        </>
      )}
      {tab === 'history' && (list(copy.votes, history, 'history') ?? empty(copy.noVotes))}
    </div>
  );
}
