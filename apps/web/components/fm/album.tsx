import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api, ApiError } from '@/lib/api';
import type { Album } from '@aera/core/fm';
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
function localIds(value: string) {
  try {
    const ids: unknown = JSON.parse(value || '[]');
    if (Array.isArray(ids)) return new Set(ids.filter((id): id is string => typeof id === 'string'));
  } catch {
    /* A damaged local album is never sent to an account. */
  }
  return new Set<string>();
}
function useDeviceAlbum(key: string) {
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
  const ids = local ? new Set(temporary.list) : localIds(stored);
  function imported(accepted: string[]) {
    // Keep cards from a different edition as well as concurrent additions in other tabs.
    try {
      const rest = localIds(localStorage.getItem(key) ?? '');
      for (const id of accepted) rest.delete(id);
      if (rest.size) localStorage.setItem(key, JSON.stringify([...rest]));
      else localStorage.removeItem(key);
      window.dispatchEvent(new Event('fm-album'));
    } catch {
      /* A repeated import is idempotent. */
    }
  }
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
  return { ids, collect, local, imported };
}

// Remount per account and edition. Never use a previous owner's data as an
// offline fallback or replace the complete album with a browser's copy.
function useAccountAlbum(owner: string | undefined, book: string, stand: string) {
  const [album, setAlbum] = useState<Album>();
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const version = useRef(0);
  const sync = useCallback(
    async (change?: { players: string[]; collect: boolean }) => {
      if (!owner || pending.current) return;
      const revision = ++version.current;
      if (change) {
        pending.current = true;
        setSaving(true);
      }
      try {
        const response = change
          ? await api<Album>(
              'POST',
              '/fm/album',
              { owner, book, stand, ...change },
              undefined,
              change.players.length === 1,
            )
          : await api<Album>('GET', '/fm/album?' + new URLSearchParams({ book, stand }));
        if (revision !== version.current) return;
        if (response?.owner !== owner || !Array.isArray(response.players))
          throw new ApiError(403, 'account_changed');
        setAlbum(response);
        setError(false);
        return response;
      } catch (e) {
        if (revision !== version.current) return;
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) setAlbum(undefined);
        setError(true);
      } finally {
        if (change) {
          pending.current = false;
          setSaving(false);
        }
      }
    },
    [owner, book, stand],
  );
  useEffect(() => {
    if (!owner) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void sync();
    };
    void sync();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      version.current++;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [owner, sync]);
  return { album, error, saving, sync };
}
function Collectible({
  p,
  f,
  number,
  row,
  route,
  owned,
  disabled,
  collect,
}: {
  p: Player;
  f: Frame;
  number: number;
  row?: Figures;
  route: Route;
  owned: boolean;
  disabled: boolean;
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
          disabled={disabled}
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
  account,
  login,
  players,
  f,
  route,
  book,
  source,
  stats,
}: {
  account?: string;
  login?: string;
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
  const device = useDeviceAlbum(key);
  const { album, error, sync, saving } = useAccountAlbum(account, book, f.id);
  const ready = !account || !!album;
  const ids = account ? new Set(album?.players) : device.ids;
  const disabled = !!account && (saving || error || !album?.editable);
  const localCards = account ? f.data.players.filter((p) => device.ids.has(p.id)).map((p) => p.id) : [];
  async function migrate() {
    const result = await sync({ players: localCards, collect: true });
    if (result) {
      const received = new Set(result.players);
      device.imported(localCards.filter((id) => received.has(id)));
    }
  }
  function collect(id: string) {
    if (!account) return device.collect(id);
    void sync({ players: [id], collect: !ids.has(id) });
  }
  const title = account ? t.cloudAlbumFM : t.albumFM;
  const numbers = new Map(f.data.players.map((p, i) => [p.id, i]));
  const count = f.data.players.filter((p) => ids.has(p.id)).length;
  const shown = players.filter((p) =>
    filter === 'owned' ? ids.has(p.id) : filter === 'missing' ? !ids.has(p.id) : true,
  );
  return (
    <section className="fm-stack">
      <div className="fm-album-head">
        <div>
          <small className="fm-kicker">{title}</small>
          <h3>
            {clubName(f.data)} · {f.season}
          </h3>
        </div>
        <div>
          <strong aria-live="polite">
            {ready ? count : '–'} / {numbers.size}
          </strong>
          <progress aria-label={title} value={ready ? count : undefined} max={numbers.size || 1} />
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
      {account ? (
        <>
          <div className="fm-album-sync">
            <span role="status">
              {error
                ? t.albumErrorFM
                : saving
                  ? t.albumWritingFM
                  : !album
                    ? t.albumCheckingFM
                    : album.editable
                      ? t.syncedCardsFM
                      : t.albumReadOnlyFM}
            </span>
            <button type="button" className="btn small" disabled={saving} onClick={() => void sync()}>
              {t.albumRefreshFM}
            </button>
          </div>
          {localCards.length > 0 && album?.editable && (
            <div className="fm-album-sync fm-album-import">
              <span>
                {t.importingFM} · <b>{localCards.length}</b>
              </span>
              <button
                type="button"
                className="btn primary small"
                disabled={disabled}
                onClick={() => void migrate()}
              >
                {t.importCardsFM}
              </button>
            </div>
          )}
        </>
      ) : (
        login && (
          <div className="fm-album-sync">
            <span>{t.syncAlbumFM}</span>
            <a href={login} className="btn small">
              {t.login} ↗
            </a>
          </div>
        )
      )}
      {!account && device.local && <p role="status">{t.albumTempFM}</p>}
      {ready && !shown.length && <p>{t.missing}</p>}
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
            disabled={disabled}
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
