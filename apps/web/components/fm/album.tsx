import { useState, useSyncExternalStore } from 'react';
import { positionUnit, type Frame, type Player } from '@aera/core/fm';
import type { Route } from '@/lib/fm-analysis';
import { fields, strongest, type Figures, type Scorebook } from '@/lib/fm-scorebook';
import { useMessages } from '../i18n';
import { clubName } from './common';
import { useClubArt } from './photography';
import { useReadingFilter } from './reading';
import {
  attrName,
  fieldName,
  formatNumber,
  Portrait,
  printDate,
  serial,
  sourceName,
  teamName,
} from './player-print';

const subscribe = (notify: () => void) => {
  window.addEventListener('storage', notify);
  window.addEventListener('fm-album', notify);
  return () => {
    window.removeEventListener('storage', notify);
    window.removeEventListener('fm-album', notify);
  };
};
function useAlbum(key: string) {
  const [temporary, set] = useState<{ key: string; list: string[] }>();
  const stored = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key) ?? '';
      } catch {
        return '';
      }
    },
    () => '',
  );
  const local = temporary?.key === key;
  let saved: unknown;
  try {
    saved = JSON.parse(stored || '[]');
  } catch {
    saved = [];
  }
  const ids = new Set<string>(
    local ? temporary.list : Array.isArray(saved) ? saved.filter((v) => typeof v === 'string') : [],
  );
  function collect(id: string) {
    const copy = new Set(ids);
    if (!copy.delete(id)) copy.add(id);
    const list = [...copy];
    try {
      if (list.length) localStorage.setItem(key, JSON.stringify(list));
      else localStorage.removeItem(key);
      set(undefined);
      window.dispatchEvent(new Event('fm-album'));
    } catch {
      set({ key, list });
    }
  }
  return { ids, collect, local };
}
function Collectible({
  p,
  f,
  number,
  row,
  route,
  owned,
  collect,
}: {
  p: Player;
  f: Frame;
  number: number;
  row?: Figures;
  route: Route;
  owned: boolean;
  collect: () => void;
}) {
  const { fm: t } = useMessages();
  const [back, flip] = useState(false);
  const crest = useClubArt(f);
  const best = strongest(p);
  const href = f.editorial.sections.includes('profiles')
    ? route('profiles', p.id, f)
    : route('squad', '', f) + '&findPlayer=' + encodeURIComponent(p.id);
  return (
    <article
      className="fm-sticker fm-foil"
      data-unit={positionUnit(p)}
      data-collected={owned}
      aria-label={p.name}
    >
      <div className="fm-foil-panel" data-back={back}>
        <header>
          <b>№ {serial(number)}</b>
          <span>{f.season}</span>
          <b>{p.position || '—'}</b>
        </header>
        {back ? (
          <div className="fm-card-reverse">
            <div className="fm-autograph">
              <strong>{p.name}</strong>
              <small>
                {[
                  p.born && printDate(p.born, t),
                  p.nation,
                  p.height && p.height + ' cm',
                  teamName(p.group, t),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </div>
            {row && (
              <>
                <b>{sourceName(row.kind, t)}</b>
                <dl>
                  {fields.map((k) => (
                    <div key={k}>
                      <dt>{fieldName(k, t)}</dt>
                      <dd>{formatNumber(row[k], t)}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
            {best.length > 0 && (
              <>
                <b>{t.roleTopFM}</b>
                <dl>
                  {best.slice(0, 3).map((k) => (
                    <div key={k}>
                      <dt>{attrName(k, t)}</dt>
                      <dd>{p.attributes![k]}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
            <a href={href}>{t.viewPlayerFM} ↗</a>
          </div>
        ) : (
          <a className="fm-card-front" href={href}>
            <figure>
              <Portrait p={p} f={f} />
              {crest && <img className="fm-foil-crest" src={crest.src} alt={crest.alt} loading="lazy" />}
              <span className="fm-rosette" aria-hidden="true">
                {owned ? '★' : '✦'}
              </span>
            </figure>
            <section>
              <small>{clubName(f.data)}</small>
              <strong>{p.name}</strong>
            </section>
            <footer>
              {best.length ? (
                best.slice(0, 3).map((k) => (
                  <span key={k}>
                    <b>{p.attributes![k]}</b>
                    {attrName(k, t)}
                  </span>
                ))
              ) : (
                <span>{[p.nation, teamName(p.group, t), p.role].filter(Boolean).join(' · ') || f.day}</span>
              )}
            </footer>
          </a>
        )}
      </div>
      <div className="fm-foil-buttons">
        <button
          type="button"
          onClick={collect}
          aria-pressed={owned}
          aria-label={(owned ? t.ownedFM : t.collectFM) + ' · ' + p.name}
        >
          <span aria-hidden="true">{owned ? '✓' : '＋'}</span> {owned ? t.ownedFM : t.collectFM}
        </button>
        <button
          type="button"
          onClick={() => flip(!back)}
          aria-pressed={back}
          aria-label={(back ? t.frontFM : t.flipFM) + ' · ' + p.name}
        >
          <span aria-hidden="true">↻</span> {back ? t.frontFM : t.flipFM}
        </button>
      </div>
    </article>
  );
}
export function StickerSheet({
  players,
  f,
  route,
  book,
  source,
  stats,
}: {
  players: Player[];
  f: Frame;
  route: Route;
  book: string;
  source: string;
  stats: Scorebook;
}) {
  const { fm: t } = useMessages();
  const [max, more] = useState(24);
  const [filter, choose] = useReadingFilter('albumView');
  const key = 'fm:album:' + JSON.stringify([book, f.data.club, f.season]);
  const { ids, collect, local } = useAlbum(key);
  const numbers = new Map(f.data.players.map((p, i) => [p.id, i]));
  const count = f.data.players.filter((p) => ids.has(p.id)).length;
  const shown = players.filter((p) =>
    filter === 'owned' ? ids.has(p.id) : filter === 'missing' ? !ids.has(p.id) : true,
  );
  return (
    <section className="fm-stack">
      <div className="fm-album-head">
        <div>
          <small className="fm-kicker">{t.albumFM}</small>
          <h3>
            {clubName(f.data)} · {f.season}
          </h3>
        </div>
        <div>
          <strong aria-live="polite">
            {count} / {numbers.size}
          </strong>
          <progress aria-label={t.albumFM} value={count} max={numbers.size || 1} />
        </div>
        <div className="fm-row">
          {[
            ['', t.all],
            ['owned', t.ownedFM],
            ['missing', t.missingCardsFM],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="btn small"
              aria-pressed={filter === id}
              onClick={() => choose(id!)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {local && <p role="status">{t.albumTempFM}</p>}
      {!shown.length && <p>{t.missing}</p>}
      <div className="fm-stickers fm-album">
        {shown.slice(0, max).map((p) => (
          <Collectible
            key={p.id}
            p={p}
            f={f}
            route={route}
            number={numbers.get(p.id)!}
            row={stats.read(p.id, source)}
            owned={ids.has(p.id)}
            collect={() => collect(p.id)}
          />
        ))}
      </div>
      {shown.length > max && (
        <button type="button" className="btn" onClick={() => more(max + 24)}>
          + {Math.min(24, shown.length - max)} · {t.keeperBook}
        </button>
      )}
    </section>
  );
}
