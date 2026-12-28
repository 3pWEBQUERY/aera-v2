import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { Frame, Section, Magazine } from '@aera/core/fm';
import { foldName, register, type Route } from '@/lib/fm-analysis';
import { useMessages } from '../i18n';
import { useHydrated } from '../use-hydrated';

import { Icon } from '../icons';
import { printDate, teamName } from './common';
import { Face } from './photography';

type Page =
  'atlas' | 'yearbook' | 'playerIndex' | Section | 'datacenter' | 'development' | 'quiz' | 'manager';
const groups: { label: 'journey' | 'season' | 'analysisFM' | 'club' | 'community'; pages: Page[] }[] = [
  {
    label: 'journey',
    pages: ['cover', 'journey', 'atlas', 'playerIndex', 'yearbook', 'honours', 'archive', 'lineup'],
  },
  { label: 'season', pages: ['season', 'matches', 'transfers', 'manager'] },
  { label: 'analysisFM', pages: ['squad', 'profiles', 'datacenter', 'development'] },
  { label: 'club', pages: ['club', 'world', 'paper'] },
  { label: 'community', pages: ['community', 'quiz', 'sponsors', 'market', 'board'] },
];
const shortcuts: Page[] = [
  'cover',
  'journey',
  'season',
  'matches',
  'squad',
  'datacenter',
  'development',
  'club',
  'community',
];

const Marks = createContext<{ marked: Set<string>; toggle: (id: string) => void }>({
  marked: new Set(),
  toggle: () => {},
});
export const usePlayerMarks = () => useContext(Marks);
const subscribe = (fn: () => void) => {
  window.addEventListener('storage', fn);
  window.addEventListener('fm-marks', fn);
  return () => {
    window.removeEventListener('storage', fn);
    window.removeEventListener('fm-marks', fn);
  };
};
export function PlayerMarks({ book, children }: { book: string; children: ReactNode }) {
  const key = 'fm:players:' + book;
  const [temporary, set] = useState<string>();
  const saved = useSyncExternalStore(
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
  // Only opaque player IDs are saved. Resolve names against the current projection each time.
  const marked = new Set((temporary ?? saved).split(',').filter(Boolean));
  const toggle = (id: string) => {
    const ids = new Set(marked);
    if (!ids.delete(id)) ids.add(id);
    const value = [...ids].join(',');
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
      set(undefined);
      window.dispatchEvent(new Event('fm-marks'));
    } catch {
      set(value);
    }
  };
  return <Marks.Provider value={{ marked, toggle }}>{children}</Marks.Provider>;
}
export function Star({ player }: { player: { id: string; name: string } }) {
  const { fm: t } = useMessages();
  const { marked, toggle } = usePlayerMarks();
  return (
    <button
      type="button"
      className="fm-star"
      aria-pressed={marked.has(player.id)}
      aria-label={t.watchPlayers + ' · ' + player.name + ' #' + player.id}
      title={t.watchPlayers}
      onClick={() => toggle(player.id)}
    >
      {marked.has(player.id) ? '★' : '☆'}
    </button>
  );
}

const searchPageSize = 50;

function Finder({ frames, route }: { frames: Frame[]; route: Route }) {
  const { fm: t } = useMessages();
  const [search, set] = useState('');
  const hydrated = useHydrated();
  const [only, restrict] = useState(false);
  const [ready, load] = useState(false);
  const [limit, setLimit] = useState(searchPageSize);
  const { marked } = usePlayerMarks();
  const input = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  function open() {
    load(true);
    setLimit(searchPageSize);
    dialog.current?.showModal();
    input.current?.focus();
    input.current?.select();
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.key !== '/' ||
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open]') ||
        (e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.closest('input,select,textarea,[role="textbox"]')))
      )
        return;
      e.preventDefault();
      open();
    }
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  const roster = useMemo(() => {
    if (!ready) return [];
    const names = new Intl.Collator(t.intl);
    return register(frames)
      .map(({ player, frame }) => {
        const group = teamName(player.group, t);
        const index = foldName([player.name, player.position, group, '#' + player.id].join(' '));
        return { player, frame, group, index };
      })
      .sort(
        (a, b) =>
          Number(marked.has(b.player.id)) - Number(marked.has(a.player.id)) ||
          b.frame.episode - a.frame.episode ||
          names.compare(a.player.name, b.player.name),
      );
  }, [ready, frames, marked, t]);
  const query = foldName(search);
  const people = roster.filter(
    ({ player, index }) => (!only || marked.has(player.id)) && index.includes(query),
  );
  const firstDay = frames[0]!.day;
  const last = frames.at(-1)!;
  const visible = people.slice(0, limit);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (limit > searchPageSize) list.current?.querySelectorAll('a')[limit - searchPageSize]?.focus();
  }, [limit]);

  function filter(value: string, favorites: boolean) {
    set(value);
    restrict(favorites);
    setLimit(searchPageSize);
    list.current?.scrollTo(0, 0);
  }
  return (
    <>
      <button
        type="button"
        className="btn small"
        disabled={!hydrated}
        aria-keyshortcuts="/"
        aria-label={t.findFootballer}
        onClick={open}
      >
        {t.findFootballer} <kbd>/</kbd>
      </button>
      <dialog
        ref={dialog}
        className="fm-popup fm-finder"
        aria-label={t.findFootballer}
        onClose={(event) => {
          // A queued close event can arrive after the shortcut has reopened the dialog.
          if (!event.currentTarget.open) load(false);
        }}
      >
        <div className="fm-finder-head">
          <h2>{t.findFootballer}</h2>
          <button
            type="button"
            aria-label={t.closeFM}
            title={t.closeFM}
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" size={22} />
          </button>
          <div className="fm-finder-field">
            <Icon name="search" />
            <input
              ref={input}
              type="search"
              aria-label={t.findFootballer}
              placeholder={t.playerSearchHint}
              value={search}
              onChange={(e) => filter(e.target.value, only)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                const first = list.current?.querySelector('a');
                if (e.key === 'Enter') first?.click();
                if (e.key === 'ArrowDown' && first) {
                  e.preventDefault();
                  first.focus();
                }
              }}
            />
          </div>
        </div>
        <div className="fm-finder-tools">
          <label title={t.watchPlayers}>
            <input
              type="checkbox"
              checked={only}
              onChange={(e) => filter(search, e.target.checked)}
              aria-label={t.watchPlayers}
            />
            <span aria-hidden="true">{only ? '★' : '☆'}</span>
            {t.myPlayers}
          </label>
          <small role="status">
            {visible.length < people.length
              ? [visible.length, t.labelOf, people.length].join(' ')
              : people.length + ' ' + (people.length === 1 ? t.player : t.importPlayers)}
          </small>
        </div>
        <ul className="fm-finder-list" ref={list}>
          {visible.map(({ player: p, frame, group }) => {
            const target = frame.editorial.sections.includes('profiles')
              ? route('profiles', p.id, frame)
              : route('squad', '', frame) + '&findPlayer=' + encodeURIComponent(p.id);
            return (
              <li key={p.id} className="fm-finder-row">
                <a href={target}>
                  <Face player={p} frame={frame} />
                  <span className="fm-finder-name">
                    <strong>{p.name}</strong>
                    {(p.position || group) && (
                      <small>
                        {p.position && <b>{p.position}</b>}
                        {group}
                      </small>
                    )}
                    <small className="fm-finder-record">
                      <span>#{p.id}</span>
                      {frame.day !== last.day && (
                        <time dateTime={frame.day} title={t.untilNow}>
                          {printDate(frame.day, t)}
                        </time>
                      )}
                    </small>
                  </span>
                </a>
                <Star player={p} />
              </li>
            );
          })}
          {people.length > limit && (
            <li className="fm-finder-more">
              <button className="btn small" type="button" onClick={() => setLimit(limit + searchPageSize)}>
                {t.morePlayers} <Icon name="down" size={16} />
              </button>
            </li>
          )}
          {ready && !people.length && (
            <li className="fm-finder-empty">
              <strong>{t.noPlayerMatches}</strong>
              {(only || search) && (
                <button
                  className="btn small"
                  type="button"
                  onClick={() => {
                    filter('', false);
                    input.current?.focus();
                  }}
                >
                  {t.allPlayersFM}
                </button>
              )}
            </li>
          )}
        </ul>
        <div className="fm-finder-foot">
          <small>
            <Icon name="calendar" size={16} />
            {firstDay === last.day
              ? printDate(last.day, t)
              : printDate(firstDay, t) + ' – ' + printDate(last.day, t)}
          </small>
          {last.editorial.sections.includes('squad') && (
            <a href={route('squad') + '&teamFilter=old&findPlayer=' + encodeURIComponent(search)}>
              {t.labelFormerPlayers} <Icon name="right" size={16} />
            </a>
          )}
        </div>
      </dialog>
    </>
  );
}
function ReadingTheme() {
  const { account: t } = useMessages();
  const [mode, setMode] = useState('auto');
  useEffect(() => {
    const root = document.documentElement;
    const original = root.dataset.theme ?? 'auto';
    let initial = original;
    try {
      initial = sessionStorage.getItem('fm:theme') ?? original;
    } catch {
      /* session storage is optional */
    }
    if (['auto', 'light', 'dark'].includes(initial)) root.dataset.theme = initial;
    setMode(root.dataset.theme ?? original);
    return () => {
      root.dataset.theme = original;
    };
  }, []);
  return (
    <select
      aria-label={t.colors}
      value={mode}
      onChange={(e) => {
        const value = e.target.value;
        setMode(value);
        document.documentElement.dataset.theme = value;
        try {
          sessionStorage.setItem('fm:theme', value);
        } catch {
          /* keep the choice for this view */
        }
      }}
    >
      {(['auto', 'light', 'dark'] as const).map((k) => (
        <option key={k} value={k}>
          {t.modes[k]}
        </option>
      ))}
    </select>
  );
}

export function ReaderTools({ frames, route }: { frames: Frame[]; route: Route }) {
  const sections = frames.at(-1)!.editorial.sections;
  return (
    <div className="fm-reader-tools">
      {(sections.includes('squad') || sections.includes('profiles')) && (
        <Finder frames={frames} route={route} />
      )}
      <ReadingTheme />
    </div>
  );
}
type NavProps = { tabs: Page[]; selected: Page; route: Route };
export function Contents({ tabs, selected, route }: NavProps) {
  const { fm: t } = useMessages();
  const menu = useRef<HTMLDialogElement>(null);
  const link = (p: Page) => (
    <a href={route(p)} key={p} aria-current={selected === p ? 'page' : undefined}>
      {t[p]}
    </a>
  );
  return (
    <>
      <nav className="fm-tabs fm-reader-tabs" aria-label={t.title}>
        <button type="button" aria-haspopup="dialog" onClick={() => menu.current?.showModal()}>
          ☰ {t.contentsFM}
        </button>
        {tabs.filter((p) => shortcuts.includes(p) || selected === p).map(link)}
      </nav>
      <dialog ref={menu} className="fm-popup fm-toc" aria-label={t.contentsFM}>
        <div className="fm-line">
          <h2>{t.contentsFM}</h2>
          <button type="button" className="btn small" onClick={() => menu.current?.close()}>
            {t.closeFM}
          </button>
        </div>
        <div className="fm-grid">
          {groups.map((group) => {
            const entries = group.pages.filter((k) => tabs.includes(k));
            return entries.length ? (
              <section key={group.label}>
                <h3>{t[group.label]}</h3>
                {entries.map(link)}
              </section>
            ) : null;
          })}
        </div>
      </dialog>
    </>
  );
}
export function FlipSection({ tabs, selected, route }: NavProps) {
  const { fm: t } = useMessages();
  const i = tabs.indexOf(selected),
    before = tabs[i - 1],
    after = tabs[i + 1];
  return (
    <nav aria-label={t.fields} className="fm-line">
      {before && <a href={route(before)}>← {t[before]}</a>}
      {after && <a href={route(after)}>{t[after]} →</a>}
    </nav>
  );
}
export function TurnPage({
  v,
  f,
  route,
  children,
  selected,
  detail,
}: {
  v: Magazine;
  f: Frame;
  route: Route;
  children: ReactNode;
  selected: Page;
  detail: string;
}) {
  const { fm: t } = useMessages();
  const prev = v.index[v.index.findIndex((x) => x.id === f.id) - 1],
    next = v.nextLineage;
  const player = selected === 'profiles' ? detail : '';
  return (
    <div className="fm-turn">
      {prev && (
        <a aria-label={t.beforeIssue} title={prev.day} href={route(selected, player, prev)}>
          ←
        </a>
      )}
      {children}
      {next && (
        <a aria-label={t.afterIssue} href={route(selected, player, { lineage: next })}>
          →
        </a>
      )}
    </div>
  );
}
