'use client';
import {
  LINK_BLOCKS,
  LINK_BLOCKS_MAX,
  networkOf,
  SINGLE_BLOCKS,
  type LinkBlockKind,
} from '@aera/core/link-page';
import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import { imagePath } from '@/lib/images';
import {
  addAddress,
  blockStates,
  blockTitle,
  newBlock,
  toContent,
  type Draft,
  type DraftBlock,
} from '@/lib/link-blocks';
import { addFound, removeFound } from '@/lib/link-import';
import type { LinkPageStats } from '@/lib/types';
import type { Messages } from '@/messages';
import { useArea } from '../area/area';
import { Sheet } from '../area/sheet';
import { initials } from '../creator-page';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { SocialIcon } from '../social-icons';
import { BlockForm, type DraftChange } from './links-form';
import { ImportLinks } from './links-import';

export const BLOCK_ICONS: Record<LinkBlockKind, IconName> = {
  header: 'person',
  spotlight: 'picture',
  folder: 'collections',
  quotes: 'quote',
  compare: 'crop',
  link: 'link',
  socials: 'community',
  embed: 'play',
  heading: 'heading',
  text: 'text',
  pictures: 'art',
  follow: 'bell',
  offers: 'memberships',
  posts: 'posts',
  dates: 'calendar',
  countdown: 'clock',
  code: 'percent',
  faq: 'help',
  contact: 'phone',
  form: 'inbox',
  booking: 'calendar',
};
const TONES = { incomplete: 'warn', locked: 'calm', planned: 'plan', over: 'warn' } as const;
/** Womit ein neuer Baustein beginnt, damit gleich das erste Feld dasteht. */
const STARTS: Partial<Record<LinkBlockKind, (t: Messages['linkStudio']) => Draft>> = {
  folder: () => ({ items: [{ id: crypto.randomUUID() }] }),
  quotes: () => ({ items: [{}] }),
  compare: () => ({ items: [{}, {}] }),
  socials: () => ({ items: [{ network: 'instagram', url: '' }] }),
  dates: () => ({ items: [{ title: '', date: '' }] }),
  faq: () => ({ items: [{ question: '', answer: '' }] }),
  form: (t) => ({ title: t.formTitle }),
  // Übliche Zeiten, damit der Kalender gleich buchbar ist.
  booking: (t) => ({
    title: t.bookingTitle,
    items: ['1', '2', '3', '4', '5'].map((weekday) => ({ weekday, from: '09:00', to: '17:00' })),
  }),
};

/** Bausteine der Link-Seite: ordnen, ein- und ausblenden, bearbeiten, hinzufügen. */
export function LinkBlocks({
  blocks,
  historyTools,
  revision,
  stats,
  onChange,
}: {
  blocks: DraftBlock[];
  historyTools: React.ReactNode;
  revision: number;
  stats: LinkPageStats;
  onChange: (change: (now: DraftBlock[]) => DraftBlock[]) => void;
}) {
  const messages = useMessages();
  const t = messages.linkStudio;
  const { data, say } = useArea();
  const { creator } = data;
  const [open, setOpen] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  // Die Vorschau zeigt, woran jemand arbeitet; die Seite selbst bleibt stehen.
  useEffect(() => {
    const frame = document.querySelector('.design-page');
    const shown = open && frame?.querySelector(`[data-block="${open}"]`);
    if (!frame || !shown) return;
    const top = shown.getBoundingClientRect().top - frame.getBoundingClientRect().top;
    frame.scrollTo({ top: frame.scrollTop + top - frame.clientHeight / 3, behavior: 'smooth' });
  }, [open, blocks.length]);

  useEffect(() => {
    if (fresh) document.getElementById('edit-' + fresh)?.scrollIntoView({ block: 'start' });
  }, [fresh]);

  const list = blocks.filter((block) => block.kind !== 'header');
  const full = blocks.length >= LINK_BLOCKS_MAX;
  const nameOf = (block: DraftBlock) =>
    blockTitle(block, messages.linkSite.networks) || t.kinds[block.kind][0]!;
  const clicks = (id: string) => stats.clicks_by_block.find((row) => row.key === id)?.count ?? 0;

  const move = (id: string, target: string | undefined) => {
    if (!target || id === target) return;
    onChange((now) => {
      const next = [...now];
      const from = next.findIndex((block) => block.id === id);
      const to = next.findIndex((block) => block.id === target);
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  };
  const edit = (id: string, change: Partial<DraftBlock>) =>
    onChange((now) => now.map((block) => (block.id === id ? { ...block, ...change } : block)));
  const editDraft = (block: DraftBlock, change: DraftChange) =>
    onChange((now) =>
      now.map((current) => {
        if (current.id !== block.id || current.kind !== block.kind) return current;
        const draft = {
          ...current.draft,
          ...(typeof change === 'function' ? change(current.draft) : change),
        };
        // Solange etwas fehlt, bleibt der letzte vollständige Stand auf der Seite.
        return { ...current, draft, content: toContent(current.kind, draft) ?? current.content };
      }),
    );
  const added = (id: string) => {
    setAdding(false);
    setFresh(id);
    setOpen(id);
  };
  function remove(block: DraftBlock) {
    const index = blocks.indexOf(block);
    onChange((now) => now.filter((other) => other.id !== block.id));
    say(t.removed(nameOf(block)), () =>
      onChange((now) =>
        now.some((other) => other.id === block.id) || now.length >= LINK_BLOCKS_MAX
          ? now
          : [...now.slice(0, index), block, ...now.slice(index)],
      ),
    );
    document.getElementById('add-block')?.focus();
  }
  function duplicate(block: DraftBlock) {
    const copy = { ...block, id: crypto.randomUUID() };
    onChange((now) => now.flatMap((other) => (other.id === block.id ? [other, copy] : [other])));
    added(copy.id);
  }

  return (
    <>
      <div className="link-edit-bar">
        <button type="button" id="add-block" className="btn primary" onClick={() => setAdding(true)}>
          <Icon name="plus" size={18} />
          {t.add}
        </button>
        <button type="button" id="import-links" className="btn small quiet" onClick={() => setMoving(true)}>
          <Icon name="download" size={18} />
          {t.move.open}
        </button>
        <div className="link-history">{historyTools}</div>
      </div>
      <div className="blocks">
        <section className="block" aria-label={t.kinds.header[0]}>
          <div className="block-head">
            <span className="icon-btn grip" />
            <span className="block-pic">
              {creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
            </span>
            <span className="block-name">
              <strong>{creator.name}</strong>
              <small>{t.profile}</small>
            </span>
            <Link className="btn small" href="/seite">
              {t.profileEdit}
            </Link>
          </div>
        </section>
        {list.map((block, i) => {
          const { id, kind, draft, is_visible } = block;
          const name = nameOf(block);
          const states = blockStates(block);
          const network = kind === 'link' && draft.url ? networkOf(draft.url) : null;
          const count = clicks(id);
          const isOpen = open === id;
          return (
            <section
              key={id}
              className={over === id && dragged !== id ? 'block over' : 'block'}
              aria-label={name}
              data-kind={kind}
              id={'edit-' + id}
              onDragOver={(event) => {
                if (!dragged) return;
                event.preventDefault();
                setOver(id);
              }}
              onDrop={() => dragged && move(dragged, id)}
            >
              <div className="block-head">
                <span
                  className="icon-btn grip"
                  draggable
                  aria-hidden="true"
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', id);
                    setDragged(id);
                  }}
                  onDragEnd={() => {
                    setDragged(null);
                    setOver(null);
                  }}
                >
                  <Icon name="grip" size={18} />
                </span>
                <button
                  type="button"
                  className="block-open"
                  aria-expanded={isOpen}
                  onClick={() => {
                    setFresh(null);
                    setOpen(isOpen ? null : id);
                  }}
                >
                  <span className="block-pic">
                    {draft.image ? (
                      <img src={imagePath(draft.image)} alt="" />
                    ) : network ? (
                      <SocialIcon network={network} size={20} />
                    ) : (
                      <Icon name={BLOCK_ICONS[kind]} />
                    )}
                  </span>
                  <span className="block-name">
                    <strong>{name}</strong>
                    {name !== t.kinds[kind][0] && <small>{t.kinds[kind][0]}</small>}
                  </span>
                  <span className="block-tags">
                    {count > 0 && <small title={t.clicksNote}>{t.clicks(count)}</small>}
                    {states.map((state) => (
                      <span key={state} className={`tag ${TONES[state]}`}>
                        {t.states[state]}
                      </span>
                    ))}
                  </span>
                </button>
                <input
                  className="switch"
                  type="checkbox"
                  role="switch"
                  aria-label={t.show(name)}
                  checked={is_visible}
                  onChange={({ target }) => edit(id, { is_visible: target.checked })}
                />
              </div>
              {isOpen && (
                <div className="block-body">
                  <BlockForm
                    key={revision}
                    block={block}
                    fresh={fresh === id}
                    onChange={(change) => editDraft(block, change)}
                    onLink={() =>
                      edit(id, {
                        kind: 'link',
                        draft: { ...draft, title: draft.title ?? '' },
                        content: toContent('link', draft),
                      })
                    }
                  />
                  <div className="block-foot">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={messages.area.up(name)}
                      aria-disabled={i === 0}
                      onClick={() => move(id, list[i - 1]?.id)}
                    >
                      <Icon name="up" size={18} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={messages.area.down(name)}
                      aria-disabled={i === list.length - 1}
                      onClick={() => move(id, list[i + 1]?.id)}
                    >
                      <Icon name="down" size={18} />
                    </button>
                    {!SINGLE_BLOCKS.includes(kind) && !full && (
                      <button type="button" className="btn small quiet" onClick={() => duplicate(block)}>
                        <Icon name="copy" size={16} />
                        {t.copy}
                      </button>
                    )}
                    <button type="button" className="btn small quiet" onClick={() => remove(block)}>
                      <Icon name="trash" size={16} />
                      {t.remove}
                    </button>
                    <button type="button" className="btn small" onClick={() => setOpen(null)}>
                      {t.done}
                    </button>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
      {moving && (
        <ImportLinks
          blocks={blocks}
          onClose={() => setMoving(false)}
          onImport={(found) => {
            onChange((now) => addFound(now, found));
            setMoving(false);
            say(t.move.done(found.length), () => onChange((now) => removeFound(now, blocks, found)));
          }}
        />
      )}
      {adding && (
        <AddBlock
          blocks={blocks}
          full={full}
          onClose={() => setAdding(false)}
          onKind={(kind) => {
            const block = newBlock(kind, STARTS[kind]?.(t));
            onChange((now) => [...now, block]);
            added(block.id);
          }}
          onAddress={(input) => {
            const result = addAddress(blocks, input);
            if (!result) return false;
            onChange(() => result.blocks);
            added(result.id);
            return true;
          }}
        />
      )}
    </>
  );
}

const categories = ['all', 'content', 'media', 'connect', 'sell'] as const;
const category: Record<Exclude<LinkBlockKind, 'header'>, Exclude<(typeof categories)[number], 'all'>> = {
  link: 'content',
  heading: 'content',
  text: 'content',
  folder: 'content',
  spotlight: 'content',
  posts: 'content',
  faq: 'content',
  embed: 'media',
  pictures: 'media',
  compare: 'media',
  follow: 'connect',
  socials: 'connect',
  contact: 'connect',
  form: 'connect',
  dates: 'connect',
  quotes: 'connect',
  offers: 'sell',
  code: 'sell',
  countdown: 'sell',
  booking: 'sell',
};
function AddBlock({
  blocks,
  full,
  onKind,
  onAddress,
  onClose,
}: {
  blocks: DraftBlock[];
  full: boolean;
  onKind: (kind: LinkBlockKind) => void;
  /** Ergibt false, wenn das keine Adresse ist. */
  onAddress: (input: string) => boolean;
  onClose: () => void;
}) {
  const messages = useMessages();
  const t = messages.linkStudio;
  const id = useId();
  const [wrong, setWrong] = useState(false);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<(typeof categories)[number]>('all');
  const kinds = LINK_BLOCKS.filter(
    (kind) =>
      kind !== 'header' &&
      (tab === 'all' || category[kind] === tab) &&
      t.kinds[kind].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  if (full)
    return (
      <Dialog title={t.add} onClose={onClose}>
        <p>{t.full}</p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {messages.area.close}
          </button>
        </div>
      </Dialog>
    );
  return (
    <Sheet
      title={t.add}
      onClose={onClose}
      onSubmit={(form) => {
        if (onAddress(String(new FormData(form).get('address')))) return;
        setWrong(true);
        document.getElementById(id)?.focus();
      }}
    >
      <div className="paste">
        <div className="field">
          <label htmlFor={id}>{t.paste}</label>
          <input
            id={id}
            name="address"
            inputMode="url"
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            maxLength={2000}
            placeholder={t.pastePlaceholder}
            aria-invalid={wrong}
            aria-describedby={`${id}-hint ${id}-error`}
            onChange={() => setWrong(false)}
          />
        </div>
        <button className="btn primary">{t.pasteAdd}</button>
        <p className="sub" id={`${id}-hint`}>
          {t.pasteHint}
        </p>
        <p className="err" id={`${id}-error`} role="alert">
          {wrong && t.urlWrong}
        </p>
      </div>
      <h3>{t.or}</h3>
      <div className="link-library">
        <label className="link-find">
          <Icon name="search" size={18} />
          <input
            type="search"
            aria-label={t.hub.find}
            placeholder={t.hub.find}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                const first = kinds.find(
                  (kind) => !SINGLE_BLOCKS.includes(kind) || !blocks.some((block) => block.kind === kind),
                );
                if (first) onKind(first);
              }
            }}
          />
        </label>
        <div className="link-filters">
          {categories.map((key) => (
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
              {t.hub[key]}
            </button>
          ))}
        </div>
      </div>
      {!kinds.length && (
        <p role="status" className="sub">
          {t.hub.empty}
        </p>
      )}
      <div className="tiles add-blocks">
        {kinds.map((kind) => {
          const taken = SINGLE_BLOCKS.includes(kind) && blocks.some((block) => block.kind === kind);
          return (
            <button
              key={kind}
              type="button"
              className="tile"
              aria-disabled={taken}
              onClick={() => !taken && onKind(kind)}
            >
              <Icon name={BLOCK_ICONS[kind]} />
              <span>
                <strong>{t.kinds[kind][0]}</strong>
                <small>{taken ? t.once : t.kinds[kind][1]}</small>
              </span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
