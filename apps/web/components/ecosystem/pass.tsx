'use client';
import { useState } from 'react';
import type { FanPass, PassEntry, PassItem } from '@aera/core/ecosystem';
import { api } from '@/lib/api';
import { formats } from '../episodes/formats';
import { useLocale } from '../i18n';
import { useHydrated } from '../use-hydrated';
import styles from './ecosystem.module.css';

function Shopping({ recipes }: { recipes: PassEntry[] }) {
  const de = useLocale() === 'de';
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
        <h2>{de ? 'Einkaufsliste' : 'Shopping list'}</h2>
        <button className="btn" onClick={() => window.print()}>
          {de ? 'Drucken' : 'Print'}
        </button>
      </div>
      <p>
        {de
          ? 'Wähle Rezepte aus. Die Liste addiert offene Zutaten für deine gespeicherten Portionen.'
          : 'Select recipes to combine remaining ingredients for your saved serving sizes.'}
      </p>
      {recipes.map((r) => (
        <label key={r.id} className={styles.check}>
          <input
            type="checkbox"
            checked={!excluded.includes(r.id)}
            onChange={(e) =>
              exclude(e.target.checked ? excluded.filter((x) => x !== r.id) : [...excluded, r.id])
            }
          />
          {r.title} · {r.servings} {de ? 'Portionen' : 'servings'}
        </label>
      ))}
      <ul className={styles.rows}>
        {Array.from(amounts, ([key, s]) => (
          <li key={key}>
            <span>{s.title}</span>
            <b>
              {s.amount > 0 ? Number(s.amount.toFixed(2)).toLocaleString(de ? 'de-DE' : 'en-US') : ''}{' '}
              {s.unit}
            </b>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PersonalPass({
  initial,
  name,
  timeZone,
}: {
  initial: FanPass;
  name: string | null;
  timeZone: string;
}) {
  const de = useLocale() === 'de';
  const ready = useHydrated();
  const [saved, setSaved] = useState(initial.saved);
  const [tab, select] = useState('plan');
  const [busy, pending] = useState(false);
  const [error, fail] = useState(false);
  const { memberships, library, tickets, rewards, history, streaks } = initial;
  const date = (value: string) =>
    new Intl.DateTimeFormat(de ? 'de-CH' : 'en-GB', {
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
    ['plan', de ? 'Mein Plan' : 'Planner'],
    ['access', de ? 'Zugänge & Tickets' : 'Access & tickets'],
    ['rewards', de ? 'Erfolge' : 'Milestones'],
    ['history', de ? 'Aktivität' : 'Activity'],
  ] as const;
  const labels = formats(de);
  const empty = (title: string) => (
    <div className={styles.box}>
      <p>{title}</p>
      <div>
        <a className="btn" href="/entdecken">
          {de ? 'Creator entdecken' : 'Discover creators'} ↗
        </a>
      </div>
    </div>
  );
  async function remove(item: PassEntry) {
    if (
      !window.confirm(
        de
          ? 'Diese Folge samt Fortschritt, Datum und Notiz aus dem Fan-Pass entfernen?'
          : 'Remove this episode, progress, date and note from your Fan Pass?',
      )
    )
      return;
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
                      ? (de ? ' · Meine Stimme · ' : ' · My vote · ') + item.detail
                      : de
                        ? ' · Warteliste'
                        : ' · Waitlist'
                    : ''}
                </small>
                <strong>
                  {kind === 'reward' && item.detail === 'post'
                    ? de
                      ? 'Exklusiver Beitrag'
                      : 'Exclusive post'
                    : kind === 'reward' && item.detail === 'product'
                      ? de
                        ? 'Produkt freigeschaltet'
                        : 'Product unlocked'
                      : item.title}
                </strong>
              </a>
              <small>
                {item.months
                  ? new Intl.NumberFormat(de ? 'de' : 'en', {
                      style: 'unit',
                      unit: 'month',
                      unitDisplay: 'long',
                    }).format(item.months) + ' · '
                  : ''}
                {kind === 'ticket'
                  ? new Intl.DateTimeFormat(de ? 'de-CH' : 'en-GB', {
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
        <h2>{name || (de ? 'Mein Fan-Pass' : 'My Fan Pass')}</h2>
        <div className={styles.counts}>
          {[
            [memberships.length, de ? 'Mitgliedschaften' : 'Memberships'],
            [saved.length, de ? 'Gespeichert' : 'Saved'],
            [completed.length, de ? 'Abgeschlossen' : 'Completed'],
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
          {!planned.length &&
            empty(
              de
                ? 'Speichere eine Folge auf einer Creator-Seite. Hier findest du dann deine Termine, privaten Notizen und offenen Schritte.'
                : 'Save an episode on a creator page to see your dates, private notes and remaining steps here.',
            )}
          {error && (
            <p role="alert">
              {de ? 'Entfernen fehlgeschlagen. Bitte neu laden.' : 'Could not remove. Please reload.'}
            </p>
          )}
          {planned.map((item) => (
            <article className={styles.box} key={item.id}>
              <div className={styles.row}>
                <small>
                  {item.creator} · {labels[item.field].name}
                </small>
                <b>
                  {item.live
                    ? '● LIVE'
                    : item.completed_at
                      ? de
                        ? 'Abgeschlossen'
                        : 'Completed'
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
                  {de ? 'Bezahlte Partnerschaft mit ' : 'Paid partnership with '}
                  <bdi>{item.sponsor}</bdi>
                </small>
              )}
              {item.changed ? (
                <p>
                  {de
                    ? 'Anleitung geändert. Prüfe die neuen Schritte.'
                    : 'Guide updated. Review the new steps.'}
                </p>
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
                  {item.done.length && !item.completed_at
                    ? de
                      ? 'Fortsetzen'
                      : 'Continue'
                    : de
                      ? 'Folge öffnen'
                      : 'Open episode'}{' '}
                  ↗
                </a>
                <button className="btn quiet" disabled={busy} onClick={() => remove(item)}>
                  {de ? 'Entfernen' : 'Remove'}
                </button>
              </div>
            </article>
          ))}
          {!!recipes.length && <Shopping recipes={recipes} />}
        </>
      )}
      {tab === 'access' && (
        <>
          {list(de ? 'Mitgliedschaften' : 'Memberships', memberships)}
          {list(de ? 'Termine & Tickets' : 'Bookings & tickets', tickets, 'ticket')}
          {list(de ? 'Produkte & Kurse' : 'Products & courses', library)}
          {!(tickets.length + library.length + memberships.length) &&
            empty(
              de
                ? 'Hier erscheinen deine Mitgliedschaften, Buchungen und freigeschalteten Produkte und Kurse.'
                : 'Your memberships, bookings, products and courses will appear here.',
            )}
        </>
      )}
      {tab === 'rewards' && (
        <>
          {streaks.length > 0 && (
            <section className={styles.box}>
              <h2>{de ? 'Mitgliedsdauer' : 'Membership length'}</h2>
              <ul className={styles.rows}>
                {streaks.map((row) => (
                  <li key={row.id}>
                    <strong>{row.creator}</strong>
                    <span>
                      {row.months === 0
                        ? de
                          ? 'Unter einem Monat'
                          : 'Less than a month'
                        : new Intl.NumberFormat(de ? 'de' : 'en', {
                            style: 'unit',
                            unit: 'month',
                            unitDisplay: 'long',
                          }).format(row.months)}
                      {row.paused ? (de ? ' · Pausiert' : ' · Paused') : ''}
                    </span>
                  </li>
                ))}
              </ul>
              <small>{de ? 'Pausen zählen nicht zur Mitgliedsdauer.' : 'Time on pause is excluded.'}</small>
            </section>
          )}
          {list(de ? 'Treueprämien' : 'Loyalty rewards', rewards, 'reward')}
          {list(
            de ? 'Abgeschlossene Folgen' : 'Completed guides',
            completed
              .map((x) => ({ ...x, date: x.completed_at! }))
              .sort((a, b) => b.date.localeCompare(a.date)),
          )}
          {!(completed.length + rewards.length + streaks.length) &&
            empty(
              de
                ? 'Schliesse eine Anleitung ab oder sammle Treueprämien bei deinen Creatorn.'
                : 'Complete a guide or earn loyalty rewards from your creators.',
            )}
        </>
      )}
      {tab === 'history' &&
        (list(de ? 'Abstimmungen & Wartelisten' : 'Polls & waitlists', history, 'history') ??
          empty(
            de
              ? 'Deine Stimmen bei Folgen und bestätigte Wartelisten erscheinen hier.'
              : 'Episode votes and confirmed waitlists will appear here.',
          ))}
    </div>
  );
}
