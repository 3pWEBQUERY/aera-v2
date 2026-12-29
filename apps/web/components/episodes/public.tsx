'use client';
import { useState, useEffect, useRef } from 'react';
import {
  destination,
  atTime,
  clock,
  type Summary,
  type Reading,
  type Step,
  type Offer,
} from '@aera/core/episodes';
import type { ContentLayout } from '@aera/core/website';
import { api } from '@/lib/api';
import { mediaPath } from '@/lib/images';
import { useLocale } from '../i18n';
import { useHydrated } from '../use-hydrated';
import { ContentList } from '../website/content';
import { SliderSection } from '../website/slider';
import { Planner } from './planner';
import type { SavedGuide } from '@aera/core/ecosystem';
import { formats } from './formats';
import { Price, useSignal, useSeconds } from './signal';
import styles from './episodes.module.css';

function Spotlight({ handle, id }: { handle: string; id: string }) {
  const signal = useSignal(handle);
  const left = useSeconds(signal?.until ?? null);
  const de = useLocale() === 'de';
  return signal?.id === id &&
    signal.offer &&
    left > 0 &&
    signal.offer.left !== 0 &&
    !signal.offer.restricted ? (
    <a href={signal.url} className={styles.spot}>
      {signal.offer.image && <img className={styles.thumb} src={signal.offer.image} alt="" />}
      <span>
        <small>● LIVE · {clock(left)}</small>
        <b>{signal.offer.name}</b>
        <Price offer={signal.offer} />
      </span>
      <strong>{de ? 'Ansehen' : 'View'} ↗</strong>
    </a>
  ) : null;
}

export function EpisodeList({
  items,
  handle,
  home,
  layout,
}: {
  items: Summary[];
  handle: string;
  home: string;
  layout?: ContentLayout;
}) {
  const de = useLocale() === 'de';
  const ready = useHydrated();
  const [field, set] = useState('');
  const [all, expand] = useState(false);
  const names = formats(de);
  const fields = [...new Set(items.map((x) => x.field))];
  const showing = items.filter((x) => !field || x.field === field);
  const live = items.find((x) => x.live);
  const label = fields.length === 1 ? names[fields[0]!].series : de ? 'Serien' : 'Series';
  const limit = layout?.view === 'grid' ? Math.max(3, layout.cols ?? 2) : 3;
  const collapsible = layout?.view !== 'slider' && showing.length > limit;
  const links = (collapsible && !all ? showing.slice(0, limit) : showing).map((x) => (
    <a key={x.id} className={styles.entry} href={home.replace(/\/$/, '') + '/serie/' + x.id}>
      {x.cover && <img className={styles.thumb} alt="" src={mediaPath(x.cover)} />}
      <span>
        <small>
          {x.live ? '● LIVE · ' : ''}
          {names[x.field].name}
        </small>
        <b>{x.title}</b>
        {x.sponsor && (
          <small>
            {de ? 'Werbung' : 'Ad'} · <bdi>{x.sponsor}</bdi>
          </small>
        )}
      </span>
      <strong>↗</strong>
    </a>
  ));
  return (
    <section className={styles.list}>
      <SliderSection
        enabled={layout?.sliderNav === 'title'}
        heading={
          <div className={styles.row}>
            <h2>{label}</h2>
            {fields.length > 1 && (
              <select
                disabled={!ready}
                aria-label="Format"
                value={field}
                onChange={(e) => set(e.target.value)}
              >
                <option value="">{de ? 'Alle' : 'All'}</option>
                {fields.map((k) => (
                  <option key={k} value={k}>
                    {names[k].name}
                  </option>
                ))}
              </select>
            )}
          </div>
        }
      >
        {live && <Spotlight handle={handle} id={live.id} />}
        {layout ? (
          <ContentList layout={layout} label={label} className={styles.entries} key={field}>
            {links}
          </ContentList>
        ) : (
          links
        )}
      </SliderSection>
      {collapsible && (
        <button disabled={!ready} className="btn quiet" onClick={() => expand(!all)}>
          {all
            ? de
              ? 'Weniger'
              : 'Fewer'
            : (de ? 'Alle Folgen' : 'All episodes') + ' (' + showing.length + ')'}
        </button>
      )}
    </section>
  );
}
function Timer({ seconds }: { seconds: number }) {
  const de = useLocale() === 'de';
  const ready = useHydrated();
  const [end, set] = useState<string | null>(null);
  const remaining = useSeconds(end);
  return (
    <button
      disabled={!ready}
      className="btn"
      onClick={() => set(end ? null : new Date(Date.now() + seconds * 1000).toISOString())}
    >
      {end
        ? remaining
          ? clock(remaining) + ' · Stop'
          : de
            ? 'Fertig · Zurücksetzen'
            : 'Done · Reset'
        : '▶ ' + clock(seconds)}
    </button>
  );
}

function Journey({ steps }: { steps: Step[] }) {
  const de = useLocale() === 'de';
  const stops = steps.flatMap(({ location, title }, i) =>
    location ? [{ title, i, lat: location[0], lon: location[1] }] : [],
  );
  if (!stops.length) return null;
  const lat = stops.map((s) => s.lat);
  const lon = stops.map((s) => s.lon);
  const midY = (Math.max(...lat) + Math.min(...lat)) / 2,
    midX = (Math.max(...lon) + Math.min(...lon)) / 2;
  const dx = Math.cos((midY * Math.PI) / 180);
  const scale = Math.min(
    538 / Math.max(0.001, (Math.max(...lon) - Math.min(...lon)) * dx),
    210 / Math.max(0.001, Math.max(...lat) - Math.min(...lat)),
  );
  const points = stops.map((s) => ({
    ...s,
    x: 300 + (s.lon - midX) * dx * scale,
    y: 136 - (s.lat - midY) * scale,
  }));
  return (
    <div className={styles.journey}>
      <svg
        viewBox="0 0 600 272"
        role="group"
        aria-label={de ? 'Reiseroute · Norden oben' : 'Route · north up'}
      >
        <polyline
          fill="none"
          stroke="currentColor"
          strokeDasharray="5,6"
          strokeWidth="2"
          points={points.map((p) => [p.x, p.y].join(',')).join(' ')}
        />
        {points.map((p) => (
          <a key={p.i} href={'#stop-' + p.i} aria-label={p.title}>
            <circle cx={p.x} cy={p.y} r={18} fill="var(--brand)" />
            <text x={p.x} y={p.y + 6} textAnchor="middle" fontSize="17" fill="var(--on-brand)">
              {p.i + 1}
            </text>
          </a>
        ))}
      </svg>
      <div className={styles.actions}>
        {points.map((p) => (
          <a key={p.i} href={'#stop-' + p.i}>
            {p.i + 1}. {p.title}
          </a>
        ))}
      </div>
    </div>
  );
}
function Comparison({ photos }: { photos: Step[] }) {
  const de = useLocale() === 'de';
  const [first, setFirst] = useState(0);
  const [last, setLast] = useState(photos.length - 1);
  const [position, move] = useState(50);
  if (photos.length < 2) return null;
  function picker(left: boolean) {
    return (
      <label>
        {left ? (de ? 'Links' : 'Left') : de ? 'Rechts' : 'Right'}
        <select
          value={left ? first : last}
          onChange={(e) => (left ? setFirst : setLast)(Number(e.target.value))}
        >
          {photos.map((p, i) => (
            <option value={i} key={i} disabled={i === (left ? last : first)}>
              {p.title}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <details className={styles.sub}>
      <summary>{de ? 'Bilder vergleichen' : 'Compare images'}</summary>
      <div className={styles.stack}>
        <div className={styles.columns}>
          {picker(true)}
          {picker(false)}
        </div>
        <div className={styles.compare}>
          <img loading="lazy" src={mediaPath(photos[last]!.image!)} alt={photos[last]!.title} />
          <img
            loading="lazy"
            style={{ clipPath: 'inset(0 ' + (100 - position) + '% 0 0)' }}
            src={mediaPath(photos[first]!.image!)}
            alt={photos[first]!.title}
          />
          <span style={{ left: position + '%' }} />
        </div>
        <input
          type="range"
          min={0}
          max={100}
          aria-label={de ? 'Bildvergleich verschieben' : 'Move image divider'}
          value={position}
          onChange={(e) => move(Number(e.target.value))}
        />
      </div>
    </details>
  );
}
function Guide({
  data,
  pass,
  login,
  onSaved,
  offers,
  link,
}: {
  data: Reading;
  pass: string;
  login: string | null;
  onSaved: (saved: SavedGuide) => void;
  offers: Offer[];
  link: (offer: Offer) => React.ReactNode;
}) {
  const { episode: item, progress } = data;
  const c = item.content;
  const de = useLocale() === 'de';
  const ready = useHydrated();
  const [servings, setServings] = useState(progress?.servings ?? c.servings);
  const [done, setDone] = useState<number[]>(progress?.done ?? []);
  const f = formats(de)[c.field];
  const key = 'ovateo-steps-' + item.id;
  const gallery = ['art', 'photo'].includes(c.field);
  const [image, zoom] = useState<Step | null>(null);
  const recipe = c.field === 'cooking';
  const [mode, filter] = useState(false);
  const [phase, choose] = useState('');
  const phases: Record<string, string> = de
    ? { planned: 'Geplant', building: 'In Arbeit', done: 'Veröffentlicht' }
    : { planned: 'Planned', building: 'In progress', done: 'Released' };
  useEffect(() => {
    if (!login) {
      // Nur die beim Anmelden mitgebrachte Auswahl verwenden. Niemals einen Kontostand ersetzen.
      const match = /^#plan=(\d{1,10})\.(\d{1,2})((?:\.\d{1,2}){0,40})$/.exec(location.hash);
      if (match) {
        history.replaceState(history.state, '', location.pathname + location.search);
        if (!progress && Number(match[1]) === item.version) {
          const portions = Number(match[2]);
          const selected = match[3]!.split('.').slice(1).map(Number);
          if (portions >= 1 && portions <= 50 && selected.every((i) => i < c.steps.length)) {
            setServings(portions);
            setDone([...new Set(selected)]);
          }
        }
      }
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (Array.isArray(saved))
        setDone(saved.filter((i) => Number.isInteger(i) && i >= 0 && i < c.steps.length));
    } catch {
      /* Private browsing may disable persistence. */
    }
  }, [key, login, c.steps.length, item.version, progress]);
  function toggle(i: number) {
    const list = done.includes(i) ? done.filter((n) => n !== i) : [...done, i];
    setDone(list);
    if (!login) return;
    try {
      localStorage.setItem(key, JSON.stringify(list));
    } catch {
      /* Keep session progress. */
    }
  }
  const planner = (
    <Planner data={data} done={done} servings={servings} pass={pass} login={login} onSaved={onSaved} />
  );
  if (!c.steps.length) return <section className={styles.stack}>{planner}</section>;
  const remaining = c.steps.filter((_, i) => !done.includes(i));
  const duration = remaining.reduce((sum, s) => sum + s.seconds, 0);
  const next = remaining[0];
  return (
    <section id="mitmachen" className={styles.stack}>
      <div className={styles.row}>
        <h2>{recipe ? (de ? 'Einkaufsliste' : 'Shopping list') : f.series}</h2>
        <span>
          {done.length} / {c.steps.length}
        </span>
      </div>
      {c.field === 'fitness' && duration > 0 && (
        <strong>
          {de ? 'Verbleibende Trainingszeit' : 'Remaining exercise time'} · {clock(duration)}
        </strong>
      )}
      {next && ['podcast', 'music', 'gaming'].includes(c.field) && c.replay && (
        <a href={atTime(c.replay, next.seconds)} target="_blank" rel="noopener noreferrer">
          {de ? 'Weitermachen bei' : 'Continue at'} {clock(next.seconds)} · {next.title} ↗
        </a>
      )}
      {(gallery || c.field === 'beauty') && <Comparison photos={c.steps.filter((s) => s.image)} />}
      {c.field === 'travel' && !mode && <Journey steps={c.steps} />}
      {c.field === 'dev' && (
        <label>
          {de ? 'Projektstatus' : 'Project status'}
          <select disabled={!ready} value={phase} onChange={(e) => choose(e.target.value)}>
            <option value="">{de ? 'Alle' : 'All'}</option>
            {Object.entries(phases).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      <progress
        aria-label={de ? 'Dein Fortschritt' : 'Your progress'}
        value={done.length}
        max={c.steps.length}
      />
      <div className={styles.actions}>
        {recipe && (
          <label>
            {de ? 'Portionen' : 'Servings'}
            <select disabled={!ready} value={servings} onChange={(e) => setServings(Number(e.target.value))}>
              {Array.from({ length: 50 }, (_, i) => (
                <option key={i}>{i + 1}</option>
              ))}
            </select>
          </label>
        )}
        <button disabled={!ready} className="btn" aria-pressed={mode} onClick={() => filter(!mode)}>
          {mode ? (de ? 'Alle anzeigen' : 'Show all') : de ? 'Nur offene' : 'Remaining only'}
        </button>
        <button disabled={!ready} className="btn quiet" onClick={() => window.print()}>
          {de ? 'Drucken' : 'Print'}
        </button>
      </div>
      <div className={gallery ? styles.gallery : styles.stack}>
        {c.steps.map((s, i) =>
          (mode && done.includes(i)) || (phase && phase !== (s.phase ?? 'planned')) ? null : (
            <article id={'stop-' + i} key={i} className={styles.step}>
              {s.image && (
                <button disabled={!ready} className={styles.zoom} onClick={() => zoom(s)}>
                  <img src={mediaPath(s.image)} alt={s.title} loading="lazy" />
                </button>
              )}
              <div className={styles.stack}>
                <div className={styles.row}>
                  <small>
                    {f.unit} · {String(i + 1).padStart(2, '0')}
                  </small>
                  {s.amount > 0 && (
                    <strong>
                      {Number((s.amount * (recipe ? servings / c.servings : 1)).toFixed(2)).toLocaleString(
                        de ? 'de-DE' : 'en-US',
                      )}{' '}
                      {s.unit}
                    </strong>
                  )}
                </div>
                <label className={styles.check}>
                  <input
                    disabled={!ready}
                    type="checkbox"
                    checked={done.includes(i)}
                    onChange={() => toggle(i)}
                  />
                  <b>{s.title}</b>
                </label>
                {c.field === 'dev' && <strong>{phases[s.phase ?? 'planned']}</strong>}
                {s.note && <p>{s.note}</p>}
                {offers.filter((o) => o.id === s.product).map(link)}
                {s.location && c.field === 'travel' && (
                  <a
                    href={
                      'https://www.openstreetmap.org/?mlat=' +
                      s.location[0] +
                      '&mlon=' +
                      s.location[1] +
                      '#map=14/' +
                      s.location.join('/')
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    OpenStreetMap ↗
                  </a>
                )}
                <div className={styles.actions}>
                  {s.link && (
                    <a href={s.link} target="_blank" rel="noopener noreferrer">
                      {f.link} ↗
                    </a>
                  )}
                  {s.seconds > 0 && c.field === 'fitness' ? (
                    <Timer seconds={s.seconds} />
                  ) : (
                    c.replay &&
                    ['music', 'podcast', 'gaming'].includes(c.field) && (
                      <a href={atTime(c.replay, s.seconds)} target="_blank" rel="noopener noreferrer">
                        ▶ {clock(s.seconds)}
                      </a>
                    )
                  )}
                </div>
              </div>
            </article>
          ),
        )}
      </div>
      {planner}
      {image?.image && (
        <dialog
          className={styles.zoomed}
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          onClose={() => zoom(null)}
        >
          <img src={mediaPath(image.image)} alt={image.title} />
          <button className="btn" onClick={() => zoom(null)}>
            {de ? 'Schliessen' : 'Close'}
          </button>
        </dialog>
      )}
    </section>
  );
}

function SponsorCredit({ item, de }: { item: Reading['episode']; de: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const { credit, id } = item;
  const since = credit?.since;
  function count(event: 'view' | 'click') {
    if (
      !since ||
      navigator.doNotTrack === '1' ||
      ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl)
    )
      return;
    void api('POST', '/episodes/credit', { episode: id, since, event }, {}, true).catch(() => {});
  }
  useEffect(() => {
    const element = ref.current;
    if (!element || !since || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.5)) {
          observer.disconnect();
          count('view');
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [id, since]);
  return (
    <strong ref={ref}>
      {de ? 'Bezahlte Partnerschaft mit ' : 'Paid partnership with '}
      <bdi>{item.sponsor}</bdi>
      {credit?.destination && (
        <>
          {' '}
          ·{' '}
          <a
            href={credit.destination}
            target="_blank"
            rel="sponsored noopener noreferrer"
            onClick={() => count('click')}
          >
            {new URL(credit.destination).host} ↗
          </a>
        </>
      )}
    </strong>
  );
}

export function EpisodePage({
  initial,
  pass,
  handle,
  home,
  login,
  others,
}: {
  initial: Reading;
  pass: string;
  handle: string;
  home: string;
  login: string | null;
  others: Summary[];
}) {
  const de = useLocale() === 'de';
  const ready = useHydrated();
  const [data, set] = useState(initial);
  const [error, fail] = useState(false);
  const [busy, pending] = useState(false);
  const { episode: item, offers, extra, choice } = data;
  const c = item.content;
  const votes = item.votes.reduce((a, b) => a + b, 0);
  const path = '/episodes/read?' + new URLSearchParams({ handle, id: item.id });
  const related = others.filter((s) => s.field === c.field && s.id !== item.id);
  useEffect(() => {
    if (busy || item.ended) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = () => {
      if (document.hidden) {
        timer = setTimeout(load, 8000);
        return;
      }
      void api<Reading>('GET', path)
        .then((d) => {
          if (!stop) {
            set(d);
            fail(false);
          }
        })
        .catch(() => {
          if (!stop) fail(true);
        })
        .finally(() => {
          if (!stop) timer = setTimeout(load, item.live ? 6000 : 20000);
        });
    };
    timer = setTimeout(load, item.live ? 6000 : 20000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [path, busy, item.live, item.ended]);
  async function vote(n: number) {
    pending(true);
    fail(false);
    try {
      await api('POST', '/episodes/vote', { id: item.id, version: item.version, choice: n });
      set(await api<Reading>('GET', path));
    } catch {
      fail(true);
    } finally {
      pending(false);
    }
  }
  function offerLink(o: Offer) {
    return (
      <a className={styles.entry} key={o.id} href={destination(data.home, o, item.id, item.live)}>
        {o.image && <img src={o.image} alt="" className={styles.thumb} />}
        <span>
          <b>{o.name}</b>
          <Price offer={o} />
        </span>
        <strong>↗</strong>
      </a>
    );
  }
  return (
    <div className={styles.reader}>
      <a href={home}>← {data.creator}</a>
      <header className={styles.stack}>
        <small>
          {item.live ? '● LIVE · ' : ''}
          {formats(de)[c.field].name} / {formats(de)[c.field].series}
        </small>
        {item.sponsor && <SponsorCredit item={item} de={de} />}
        <h1>{c.title}</h1>
        {c.cover && <img className={styles.cover} src={mediaPath(c.cover)} alt="" />}
        {c.intro && <p>{c.intro}</p>}
        {c.replay && (
          <a className="bbtn" href={c.replay} target="_blank" rel="noopener noreferrer">
            ▶ {de ? 'Aufzeichnung ansehen' : 'Watch replay'}
          </a>
        )}
      </header>
      {item.live && <Spotlight handle={handle} id={item.id} />}
      {!!offers.length && (
        <section className={styles.list}>
          <h2>{de ? 'In dieser Folge' : 'In this episode'}</h2>
          {item.moments.map((m, i) => {
            const o = offers.find((o) => o.id === m.id);
            return o && c.replay ? (
              <a key={i} href={atTime(c.replay, m.second)} target="_blank" rel="noopener noreferrer">
                ▶ {clock(m.second)} · {o.name}
              </a>
            ) : null;
          })}
          {c.offers.map((id) => offers.find((o) => o.id === id)).map((o) => o && offerLink(o))}
        </section>
      )}
      <Guide
        key={JSON.stringify([item.id, c.field, c.steps, c.servings, !!login])}
        data={data}
        offers={offers}
        link={offerLink}
        login={login}
        pass={pass}
        onSaved={(saved) =>
          set((old) => ({
            ...old,
            progress: saved,
            challenge: old.challenge
              ? {
                  ...old.challenge,
                  count: Math.max(
                    0,
                    old.challenge.count + Number(!!saved.completed_at) - Number(!!old.progress?.completed_at),
                  ),
                }
              : null,
          }))
        }
      />
      {extra && (
        <a className="bbtn" href={data.home + '/beitrag/' + extra}>
          {de ? 'Zum ergänzenden Beitrag' : 'Open related post'} ↗
        </a>
      )}
      {c.question && (
        <section id="abstimmung" className={styles.card}>
          <small>
            {c.closed ? (de ? 'Abgeschlossen' : 'Voting closed') : de ? 'Abstimmung' : 'Poll'} · {votes}{' '}
            {de ? (votes === 1 ? 'Stimme' : 'Stimmen') : votes === 1 ? 'vote' : 'votes'}
          </small>
          <h2>{c.question}</h2>
          {c.choices.map((answer, i) => {
            const share = votes ? Math.round((100 * (item.votes[i] ?? 0)) / votes) : 0;
            return (
              <button
                key={i}
                className={styles.vote}
                disabled={!ready || busy || c.closed || !!login}
                aria-pressed={choice === i}
                onClick={() => void vote(i)}
              >
                <i style={{ width: share + '%' }} />
                <b>
                  {choice === i ? '✓ ' : ''}
                  {answer}
                </b>
                <span>{share}%</span>
              </button>
            );
          })}
          {login && !c.closed && <a href={login}>{de ? 'Zum Abstimmen anmelden' : 'Sign in to vote'}</a>}
        </section>
      )}
      {error && (
        <a role="alert" href={home + '/serie/' + item.id}>
          {de ? 'Stand hat sich geändert. Folge neu laden.' : 'Something changed. Reload episode.'}
        </a>
      )}
      {!!related.length && <EpisodeList items={related} home={home} handle={handle} />}
    </div>
  );
}
