'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import {
  archiveHref,
  formats,
  statuses,
  type ArchiveSelection,
  type ArchiveFacets,
} from '@/lib/post-archive';
import { Icon, type IconName } from '../icons';
import { useLocale, useMessages } from '../i18n';
import { useHydrated } from '../use-hydrated';
import { archiveLabels } from './archive-labels';
import s from './post-archive.module.css';

const icons: Record<(typeof formats)[number], IconName> = {
  text: 'text',
  image: 'picture',
  audio: 'music',
  video: 'play',
  poll: 'poll',
  file: 'file',
  link: 'link',
};

export function ArchiveTools({
  base,
  selection,
  facets,
  tiers,
  search,
  change,
  discussion,
}: {
  base: string;
  selection: ArchiveSelection;
  facets: ArchiveFacets;
  tiers: { id: string; name: string }[];
  search: string;
  change?: (next: ArchiveSelection) => void;
  discussion: boolean;
}) {
  const t = useMessages();
  const l = archiveLabels[useLocale()];
  const name = useId();
  const ready = useHydrated();
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(selection);
  const [types, setTypes] = useState<string[]>([]);
  const sorts = { ...t.postDisplay.sorts, comments: l.comments };
  const active = [
    selection.types,
    selection.status,
    selection.access,
    selection.accessible,
    selection.year,
  ].filter(Boolean).length;
  const levels = [
    ['public', l.public],
    ['follower', t.site.follower],
    ['purchase', t.site.single],
    ...tiers.map(({ id, name }) => [id, name]),
  ] as [string, string][];
  function apply(options: ArchiveSelection) {
    const next = { ...options, suche: search.trim() || undefined };
    if (change) change(next);
    else window.location.assign(archiveHref(base, next));
  }
  function group(label: string, items: ReactNode) {
    return (
      <fieldset>
        <legend>{label}</legend>
        <div className={s.options}>{items}</div>
      </fieldset>
    );
  }
  function radio(field: 'year' | 'access' | 'status', value: string, label: string, n?: number) {
    return (
      <label key={value} className={s.option}>
        <input
          type="radio"
          name={field}
          value={value}
          checked={(draft[field] ?? '') === value}
          onChange={() => setDraft({ ...draft, [field]: value || undefined })}
        />
        {label}
        {n !== undefined && <small>{n}</small>}
      </label>
    );
  }
  const years = Object.keys(facets.years).sort().reverse();
  return (
    <div className={s.tools}>
      <label className={s.sort}>
        {sorts[selection.sort]}
        <Icon name="down" size={15} />
        <select
          disabled={!ready}
          aria-label={t.postDisplay.sort}
          value={selection.sort}
          onChange={(e) => apply({ ...selection, sort: e.target.value as ArchiveSelection['sort'] })}
        >
          {Object.entries(sorts).map(([v, label]) =>
            v === 'comments' && !discussion ? null : (
              <option key={v} value={v}>
                {label}
              </option>
            ),
          )}
        </select>
      </label>
      <button
        type="button"
        disabled={!ready}
        className={s.trigger}
        aria-haspopup="dialog"
        aria-controls={name}
        data-active={!!active}
        onClick={(e) => {
          setDraft(selection);
          setTypes(selection.types?.split(',') ?? []);
          const box = e.currentTarget.getBoundingClientRect();
          const el = dialog.current!;
          el.showModal();
          const height = el.offsetHeight;
          el.style.setProperty(
            '--filter-x',
            Math.max(12, Math.min(box.right, window.innerWidth - 12) - el.offsetWidth) + 'px',
          );
          const top = box.bottom + 9;
          el.style.setProperty(
            '--filter-y',
            Math.max(
              12,
              top + height < window.innerHeight - 12
                ? top
                : box.top > height + 20
                  ? box.top - height - 9
                  : window.innerHeight - height - 12,
            ) + 'px',
          );
          el.querySelector('form')?.scrollTo(0, 0);
        }}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M3 7h4m5 0h9M3 17h9m5 0h4" />
          <circle cx="9.5" cy="7" r="2.5" />
          <circle cx="14.5" cy="17" r="2.5" />
        </svg>
        {l.filter}
        {active > 0 && <b>{active}</b>}
      </button>
      <dialog
        ref={dialog}
        id={name}
        className={s.panel}
        aria-labelledby={name + '-heading'}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            dialog.current?.close();
            apply({ ...draft, types: types.join(',') || undefined });
          }}
        >
          <div className={s.bar}>
            <strong id={name + '-heading'}>{l.title}</strong>
            <button type="button" aria-label={l.close} onClick={() => dialog.current?.close()}>
              <Icon name="close" size={20} />
            </button>
          </div>
          {group(
            l.format,
            formats
              .filter((kind) => facets.types[kind] || types.includes(kind))
              .map((kind) => (
                <label key={kind} className={s.option}>
                  <input
                    type="checkbox"
                    checked={types.includes(kind)}
                    onChange={(e) =>
                      setTypes(e.target.checked ? [...types, kind] : types.filter((v) => v !== kind))
                    }
                  />
                  <Icon name={icons[kind]} size={16} />
                  {t.postDisplay.kinds[kind]}
                  <small>{facets.types[kind] ?? 0}</small>
                </label>
              )),
          )}
          {(Object.keys(facets.status).length > 0 || draft.status) &&
            group(
              l.playback,
              <>
                {radio('status', '', l.all)}
                {statuses.map((value) => radio('status', value, l[value], facets.status[value] ?? 0))}
              </>,
            )}
          <fieldset>
            <legend>{l.access}</legend>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={!!draft.accessible}
                onChange={(e) => setDraft({ ...draft, accessible: e.target.checked ? '1' : undefined })}
              />
              {l.accessible}
            </label>
            <div className={s.options}>
              {radio('access', '', l.all)}
              {levels.map(([id, label]) =>
                facets.access[id] || draft.access === id
                  ? radio('access', id, label, facets.access[id] ?? 0)
                  : null,
              )}
            </div>
          </fieldset>
          {group(
            l.year,
            <>
              {radio('year', '', l.all)}
              {years.map((v) => radio('year', v, v, facets.years[v]))}
            </>,
          )}
          <div className={s.done}>
            <button
              type="button"
              onClick={() => {
                setTypes([]);
                setDraft({ sort: selection.sort });
              }}
            >
              {l.clear}
            </button>
            <button type="submit">{l.apply}</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
