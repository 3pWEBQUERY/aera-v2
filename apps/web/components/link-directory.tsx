'use client';

import type { LinkBlockKind } from '@aera/core/link-page';
import { useEffect, useState, type ReactNode } from 'react';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { TierSlider } from './membership-tiers';

export interface DirectoryEntry {
  id: string;
  label: string;
  keywords?: string;
  content: ReactNode;
  save?: boolean;
}
export interface DirectoryGroup {
  kind: LinkBlockKind | 'shop';
  id: string;
  title?: string;
  half?: boolean;
  entries: DirectoryEntry[];
}

type Filter = 'all' | 'offers' | 'shop' | 'posts' | 'saved';
const normal = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const identity = (group: DirectoryGroup, entry: DirectoryEntry) => group.id + '/' + entry.id;

/** Nur Kennungen pro Seite im Browser ablegen. Gesperrte Ziele bleiben auch bei der Suche auf dem Server. */
export function LinkDirectory({
  groups,
  pageId,
  tools,
  grid,
  preview,
}: {
  groups: DirectoryGroup[];
  pageId: string;
  tools: boolean;
  grid: boolean;
  preview?: boolean;
}) {
  const {
    linkStudio: { hub: t },
    area,
    site,
  } = useMessages();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [saved, setSaved] = useState<string[]>([]);
  const [temporary, setTemporary] = useState(false);
  const storage = 'ovateo.links.' + pageId;
  const canSave = tools && groups.some((group) => group.entries.some((entry) => entry.save));
  const canFind =
    tools &&
    (groups.reduce((sum, group) => sum + group.entries.length, 0) >= 4 ||
      groups.some((group) => group.kind === 'folder'));
  useEffect(() => {
    if (!canSave || preview) return;
    const restore = () => {
      try {
        const value: unknown = JSON.parse(localStorage.getItem(storage) ?? '[]');
        if (Array.isArray(value)) setSaved(value.filter((item): item is string => typeof item === 'string'));
      } catch {
        setTemporary(true);
      }
    };
    restore();
    const sync = (event: StorageEvent) => {
      if (event.key === storage || event.key === null) restore();
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [storage, canSave, preview]);
  const toggle = (key: string) => {
    const next = saved.includes(key) ? saved.filter((id) => id !== key) : [...saved, key];
    setSaved(next);
    if (preview) return;
    try {
      if (next.length) localStorage.setItem(storage, JSON.stringify(next));
      else localStorage.removeItem(storage);
    } catch {
      setTemporary(true);
    }
  };
  const pinned = new Set(saved);
  const count = groups.reduce(
    (sum, group) =>
      sum + group.entries.filter((entry) => entry.save && pinned.has(identity(group, entry))).length,
    0,
  );
  const tabs: Filter[] = ['all'];
  if (groups.length > 1 && groups.some((group) => group.kind === 'offers')) tabs.push('offers');
  if (groups.length > 1 && groups.some((group) => group.kind === 'shop')) tabs.push('shop');
  if (groups.length > 1 && groups.some((group) => group.kind === 'posts')) tabs.push('posts');
  if (canSave) tabs.push('saved');
  const words = normal(query.trim()).split(/\s+/).filter(Boolean);
  const filtered = Boolean(words.length) || filter !== 'all';
  const matches = groups.map((group) => {
    const entries = group.entries.filter((entry) => {
      if (filter === 'saved' && !(entry.save && pinned.has(identity(group, entry)))) return false;
      if (filter !== 'saved' && filter !== 'all' && group.kind !== filter) return false;
      if (!words.length) return true;
      const text = normal([group.title, entry.label, entry.keywords].join(' '));
      return words.every((word) => text.includes(word));
    });
    return { group, entries };
  });
  const found = matches.some(({ entries }) => entries.length);
  const reset = () => {
    setQuery('');
    setFilter('all');
  };
  return (
    <>
      {(canFind || canSave) && (
        <div className="link-discover">
          {canFind && (
            <label className="link-find">
              <Icon name="search" size={18} />
              <input
                type="search"
                aria-label={t.search}
                placeholder={t.search}
                maxLength={100}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          )}
          {tabs.length > 1 && (
            <div className="link-filters">
              {tabs.map((key) => (
                <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                  {key === 'saved' && <Icon name="bookmark" size={16} />}
                  {key === 'saved' || key === 'all'
                    ? t[key]
                    : key === 'shop'
                      ? site.shop
                      : area.sections[key]}
                  {key === 'saved' && count > 0 && <span>{count}</span>}
                </button>
              ))}
            </div>
          )}
          {temporary && saved.length > 0 && <small role="status">{t.session}</small>}
        </div>
      )}
      {!found && filtered && (
        <div className="link-empty" role="status">
          <Icon name={filter === 'saved' ? 'bookmark' : 'search'} />
          <p>{filter === 'saved' && !count ? t.first : t.empty}</p>
          <button className="btn small" type="button" onClick={reset}>
            {t.clear}
          </button>
        </div>
      )}
      {matches.map(({ group, entries }) => {
        const { kind, id, title } = group;
        const cards = grid && (kind === 'shop' || kind === 'posts') && entries.length > 1;
        const rows = (kind === 'offers' ? entries : group.entries).map((entry) => {
          const key = identity(group, entry);
          const active = pinned.has(key);
          const visible = entries.includes(entry);
          // In der grossen Vorschau sind Filter, Vergleiche und Listen bedienbar, externe Aktionen bleiben gesperrt.
          const content =
            preview && !['compare', 'quotes', 'faq'].includes(kind) ? (
              <div className="link-static" inert>
                {entry.content}
              </div>
            ) : (
              entry.content
            );
          if (!canSave || !entry.save)
            return (
              <div className="link-unit" key={key} hidden={!visible}>
                {content}
              </div>
            );
          const action = active ? t.forget : t.save;
          return (
            <div key={key} className="link-unit with-save" hidden={!visible}>
              {content}
              <button
                type="button"
                className="link-save"
                aria-label={action + ' · ' + entry.label}
                title={action}
                aria-pressed={active}
                onClick={() => toggle(key)}
              >
                <Icon name="bookmark" size={18} />
              </button>
            </div>
          );
        });
        return (
          <section
            key={kind + id}
            data-block={id}
            hidden={!entries.length}
            className={group.half && !filtered ? 'half' : 'block-' + kind}
          >
            {kind === 'folder' ? (
              <details className="link-tile link-folder" key={String(filtered)} open={filtered}>
                <summary>
                  <Icon name="collections" size={20} />
                  <span>{title}</span>
                  <small>{entries.length}</small>
                  <Icon name="down" size={18} />
                </summary>
                <div className="link-entries">{rows}</div>
              </details>
            ) : (
              <>
                {title && (
                  <h2 className="link-group-title">
                    {title} <span>{entries.length}</span>
                  </h2>
                )}
                {kind === 'offers' ? (
                  rows.length > 2 ? (
                    <TierSlider label={title} key={entries.map((entry) => entry.id).join('/')}>
                      {rows}
                    </TierSlider>
                  ) : (
                    <div className="tier-track">{rows}</div>
                  )
                ) : (
                  <div className={cards ? 'link-entries adaptive' : 'link-entries'}>{rows}</div>
                )}
              </>
            )}
          </section>
        );
      })}
    </>
  );
}

export function Comparison({ before, after }: { before: ReactNode; after: ReactNode }) {
  const {
    linkStudio: { hub: t, kinds },
  } = useMessages();
  const [value, setValue] = useState(50);
  return (
    <div className="link-comparison" style={{ '--split': value + '%' } as React.CSSProperties}>
      {after}
      <div>{before}</div>
      <span>{t.before}</span>
      <span>{t.after}</span>
      <i aria-hidden="true">
        <Icon name="left" size={16} />
        <Icon name="right" size={16} />
      </i>
      <input
        type="range"
        min={0}
        max={100}
        value={value}
        aria-label={kinds.compare[0]}
        aria-valuetext={t.before + ' ' + value + '%, ' + t.after + ' ' + (100 - value) + '%'}
        onChange={(event) => setValue(Number(event.target.value))}
      />
    </div>
  );
}

export function Testimonials({ items }: { items: { quote: string; author: string }[] }) {
  const t = useMessages().linkStudio.hub;
  const [index, setIndex] = useState(0);
  const current = Math.min(index, items.length - 1);
  const item = items[current];
  if (!item) return null;
  return (
    <div className="link-tile link-quotes">
      <Icon name="quote" size={28} />
      <figure aria-live="polite" aria-atomic="true">
        <blockquote>{item.quote}</blockquote>
        <figcaption>{item.author}</figcaption>
      </figure>
      {items.length > 1 && (
        <div>
          <button
            type="button"
            aria-label={t.previous}
            onClick={() => setIndex((current + items.length - 1) % items.length)}
          >
            <Icon name="left" size={18} />
          </button>
          <span>
            {current + 1} / {items.length}
          </span>
          <button type="button" aria-label={t.next} onClick={() => setIndex((current + 1) % items.length)}>
            <Icon name="right" size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
