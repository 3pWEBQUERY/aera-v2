import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { Frame, Section, Magazine } from '@aera/core/fm';
import { foldName, register, type Route } from '@/lib/fm-analysis';
import { useMessages } from '../i18n';
import { useHydrated } from '../use-hydrated';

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

function Finder({ frames, route }: { frames: Frame[]; route: Route }) {
  const { fm: t } = useMessages();
  const [search, set] = useState('');
  const hydrated = useHydrated();
  const [only, restrict] = useState(false);
  const { marked } = usePlayerMarks();
  const input = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  function open() {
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
  const [ready, load] = useState(false);
  const people = ready
    ? register(frames)
        .filter(
          ({ player: p }) =>
            (!only || marked.has(p.id)) &&
            foldName([p.name, p.position, p.group, p.id].join(' ')).includes(foldName(search)),
        )
        .sort(
          (a, b) =>
            Number(marked.has(b.player.id)) - Number(marked.has(a.player.id)) ||
            b.frame.episode - a.frame.episode ||
            a.player.name.localeCompare(b.player.name, t.intl),
        )
    : [];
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
      <dialog ref={dialog} className="fm-popup" aria-label={t.findFootballer} onClose={() => load(false)}>
        <div className="fm-stack">
          <div className="fm-line">
            <h2>{t.findFootballer}</h2>
            <button className="btn small" type="button" onClick={() => dialog.current?.close()}>
              {t.closeFM}
            </button>
          </div>
          <input
            ref={input}
            type="search"
            aria-label={t.findFootballer}
            placeholder={t.findFootballer}
            onFocus={() => load(true)}
            value={search}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing)
                dialog.current?.querySelector<HTMLAnchorElement>('.fm-line a')?.click();
            }}
          />
          <label className="fm-check">
            <input type="checkbox" checked={only} onChange={(e) => restrict(e.target.checked)} />★{' '}
            {t.watchPlayers}
          </label>
          <small role="status">
            {Math.min(50, people.length)} {t.labelOf} {people.length} · {frames[0]!.day} –{' '}
            {frames.at(-1)!.day}
          </small>
          <div>
            {people.slice(0, 50).map(({ player: p, frame }) => {
              const target = frame.editorial.sections.includes('profiles')
                ? route('profiles', p.id, frame)
                : route('squad', '', frame) + '&findPlayer=' + encodeURIComponent(p.id);
              return (
                <div className="fm-line" key={p.id}>
                  <Face player={p} frame={frame} />
                  <a href={target}>
                    <strong>{p.name}</strong>
                    <br />
                    <small>{[p.position, p.group, '#' + p.id, frame.day].filter(Boolean).join(' · ')}</small>
                  </a>
                  <Star player={p} />
                </div>
              );
            })}
          </div>
          {frames.at(-1)!.editorial.sections.includes('squad') && (
            <a href={route('squad') + '&teamFilter=old&findPlayer=' + encodeURIComponent(search)}>
              {t.labelFormerPlayers} →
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
