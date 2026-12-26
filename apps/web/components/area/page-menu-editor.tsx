'use client';
import {
  MENU_MAX,
  MENU_TARGETS,
  MENU_TITLE_MAX,
  pageMenu,
  type MenuTarget,
  type PageMenu,
} from '@aera/core/page';
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { ApiError } from '@/lib/api';
import { menuTabs, savedMenu, type MenuSection } from '@/lib/page-menu';
import type { Section } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import type { SiteSection } from '../page-parts';
import { SectionTabs } from '../section-tabs';
import { Sheet } from './sheet';
import s from './page-menu.module.css';

type Save = (menu: PageMenu | undefined, hidden: boolean) => Promise<void>;
type Row = PageMenu[number] & { id: string };
type Choice = { kind: MenuTarget; title: string };

export function PageMenuBar({
  sections,
  visible,
  wishlist,
  banner,
  save,
}: {
  sections: Section[];
  visible: SiteSection[];
  wishlist: boolean;
  banner: boolean;
  save: Save;
}) {
  const messages = useMessages();
  const t = messages.area;
  const [editing, setEditing] = useState(false);
  const menu = savedMenu(sections);
  const hidden = !!sections.find((section) => section.kind === 'header')?.content.menu_hidden;
  const targets: MenuSection[] = [];
  if (visible.includes('goal')) targets.push({ kind: 'goal', title: messages.goals.section });
  if (wishlist) targets.push({ kind: 'wishlist', title: messages.wishes.title });
  for (const { kind, content, is_visible } of sections) {
    if (kind !== 'header' && is_visible) targets.push({ kind, title: content.title || t.sections[kind] });
  }
  if (visible.includes('recommendations'))
    targets.push({ kind: 'recommendations', title: messages.siteGrowth.recommendations });
  const items = hidden ? [] : menuTabs(menu, targets, t.tabStart, banner);
  const edit = (
    <button type="button" className="btn small" onClick={() => setEditing(true)}>
      <Icon name="edit" size={16} />
      {t.pageMenu.edit}
    </button>
  );
  return (
    <>
      {items.length ? <SectionTabs items={items} edit={edit} /> : <div className={s.entry}>{edit}</div>}
      {editing && (
        <MenuEditor
          menu={menu}
          hidden={hidden}
          targets={targets}
          visible={visible}
          banner={banner}
          save={save}
          close={() => setEditing(false)}
        />
      )}
    </>
  );
}

function MenuEditor({
  menu,
  hidden,
  targets,
  visible,
  banner,
  save,
  close,
}: {
  menu?: PageMenu;
  hidden: boolean;
  targets: MenuSection[];
  visible: SiteSection[];
  banner: boolean;
  save: Save;
  close: () => void;
}) {
  const messages = useMessages();
  const area = messages.area;
  const t = area.pageMenu;
  const choices: Choice[] = MENU_TARGETS.map((kind) => {
    switch (kind) {
      case 'start':
        return { kind, title: area.tabStart };
      case 'goal':
        return { kind, title: messages.goals.section };
      case 'recommendations':
        return { kind, title: messages.siteGrowth.recommendations };
      case 'wishlist':
        return { kind, title: messages.wishes.title };
      default:
        return { kind, title: targets.find((x) => x.kind === kind)?.title || area.sections[kind] };
    }
  });
  const defaults = (): Row[] => [
    { id: 'start', kind: 'start' },
    ...targets.flatMap(({ kind }) => (kind === 'header' ? [] : [{ id: kind, kind }])),
  ];
  const [rows, setRows] = useState<Row[]>(
    () =>
      menu?.map((item, i) => ({ ...item, id: item.kind === 'link' ? 'link-' + i : item.kind })) ?? defaults(),
  );
  const [automatic, setAutomatic] = useState(menu === undefined && banner);
  const [hide, setHide] = useState(hidden);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const focus = useRef(false);
  const available = choices.filter(({ kind }) => !rows.some((row) => row.kind === kind));
  const source = (row: Row) =>
    row.kind === 'link' ? t.link : choices.find((item) => item.kind === row.kind)!.title;
  const title = (row: Row) => row.title?.trim() || source(row);
  const active = (row: Row) =>
    row.kind === 'link' ||
    row.kind === 'start' ||
    (visible.includes(row.kind) && targets.some((item) => item.kind === row.kind));
  const preview = hide || (automatic && !banner) ? [] : rows.filter(active);

  useLayoutEffect(() => {
    if (!focus.current) return;
    focus.current = false;
    const field = list.current?.lastElementChild?.querySelector('input');
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: 'center' });
  }, [rows]);

  function change(next: Row[], reset = false) {
    setRows(next);
    if (reset) setHide(false);
    setAutomatic(reset);
    setDirty(true);
    setError('');
  }
  function append(row: Row) {
    focus.current = true;
    change([...rows, row]);
  }
  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= rows.length) return;
    const next = rows.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  }
  function targetAt(y: number) {
    const elements = Array.from(list.current!.children);
    const index = elements.findIndex((element) => y <= element.getBoundingClientRect().bottom);
    return index < 0 ? elements.length - 1 : index;
  }
  function dragOver(event: PointerEvent<HTMLSpanElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const scroller = list.current!.closest<HTMLElement>('.sheet-body')!;
    const pane = list.current!.parentElement!;
    const scroll = pane.scrollHeight > pane.clientHeight ? pane : scroller;
    const bounds = scroll.getBoundingClientRect();
    const y = event.clientY;
    if (y < bounds.top + 48) scroll.scrollTop -= 14;
    else if (y > bounds.bottom - 48) scroll.scrollTop += 14;
    const to = targetAt(y);
    setDrag((current) => current && { ...current, to });
  }

  return (
    <Sheet
      title={t.edit}
      dirty={dirty}
      onClose={() => {
        if (!pending) close();
      }}
      onSubmit={async (form) => {
        if (pending || !form.reportValidity()) return;
        const parsed = pageMenu.safeParse(
          rows.map((row) =>
            row.kind === 'link'
              ? { kind: row.kind, title: row.title, url: row.url }
              : { kind: row.kind, ...(row.title?.trim() && { title: row.title.trim() }) },
          ),
        );
        if (!parsed.success) {
          const index = parsed.error.issues[0]?.path[0];
          if (typeof index === 'number')
            list.current?.children[index]?.querySelector<HTMLInputElement>('input[type="url"]')?.focus();
          setError(t.invalid);
          return;
        }
        setPending(true);
        try {
          await save(automatic ? undefined : parsed.data, hide);
          close();
        } catch (err) {
          setError(err instanceof ApiError && err.code === 'page_changed' ? t.changed : area.unsaved);
          setPending(false);
        }
      }}
      side={
        <>
          <div className={s.group}>
            <h3>{t.preview}</h3>
            <div className={s.preview} aria-live="polite">
              {preview.length ? (
                preview.map((row) => (
                  <span key={row.id}>
                    {title(row)}
                    {row.kind === 'link' && <Icon name="external" size={14} />}
                  </span>
                ))
              ) : (
                <small>{t.empty}</small>
              )}
            </div>
          </div>
          <div className={s.group}>
            <h3>{t.sections}</h3>
            <p>{t.visibility}</p>
            <div className={s.choices}>
              {available.map(({ kind, title }) => (
                <button
                  type="button"
                  key={kind}
                  disabled={pending || rows.length >= MENU_MAX}
                  onClick={() => append({ id: kind, kind })}
                >
                  {title}
                  <Icon name="plus" size={18} />
                </button>
              ))}
              {!available.length && <small>{t.all}</small>}
            </div>
          </div>
          <div className={s.actions}>
            <button
              type="button"
              className="btn small"
              disabled={pending}
              onClick={() => change(defaults(), true)}
            >
              <Icon name="undo" size={16} />
              {t.reset}
            </button>
            <label className="check">
              <input
                type="checkbox"
                checked={hide}
                disabled={pending}
                onChange={(e) => {
                  setHide(e.target.checked);
                  setDirty(true);
                }}
              />
              {t.hide}
            </label>
          </div>
        </>
      }
      footer={
        <>
          {error && (
            <p role="alert" className="err">
              {error}
            </p>
          )}
          <button
            type="button"
            className="btn"
            disabled={pending}
            onClick={(e) => e.currentTarget.closest('dialog')?.requestClose()}
          >
            {area.cancel}
          </button>
          <button className="btn primary" disabled={pending}>
            {pending ? area.saving : area.save}
          </button>
        </>
      }
    >
      <div className={s.group}>
        <div className={s.heading}>
          <h3>{t.items}</h3>
          <button
            type="button"
            className="btn small"
            disabled={pending || rows.length >= MENU_MAX}
            onClick={() => append({ id: crypto.randomUUID(), kind: 'link', title: '', url: '' })}
          >
            <Icon name="plus" size={16} />
            {t.add}
          </button>
        </div>
        <p>{t.hint}</p>
      </div>
      <ol className={s.list} ref={list} aria-label={t.items}>
        {rows.map((row, i) => {
          const label = source(row);
          const name = title(row);
          const update = (value: Row) => change(rows.map((item) => (item === row ? value : item)));
          return (
            <li
              key={row.id}
              className={s.row}
              data-dragging={drag?.from === i || undefined}
              data-drop={drag?.to === i && drag.from !== i ? (drag.from > i ? 'before' : 'after') : undefined}
            >
              <span
                className={s.handle}
                aria-hidden="true"
                title={t.move}
                onPointerDown={(e) => {
                  if (pending || !e.isPrimary || e.button !== 0) return;
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag({ from: i, to: i });
                }}
                onPointerMove={dragOver}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) move(i, targetAt(e.clientY));
                  setDrag(null);
                }}
                onLostPointerCapture={() => setDrag(null)}
              >
                <Icon name="grip" size={22} />
              </span>
              <div className={s.fields}>
                <label>
                  <span>
                    {row.kind === 'link' ? t.title : label}
                    {!active(row) && <small>{t.inactive}</small>}
                  </span>
                  <input
                    disabled={pending}
                    required={row.kind === 'link'}
                    maxLength={MENU_TITLE_MAX}
                    placeholder={label}
                    value={row.title ?? ''}
                    onChange={(e) => update({ ...row, title: e.target.value })}
                  />
                </label>
                {row.kind === 'link' && (
                  <label>
                    <span>{t.url}</span>
                    <input
                      type="url"
                      placeholder="https://"
                      autoCapitalize="none"
                      required
                      maxLength={1600}
                      disabled={pending}
                      value={row.url}
                      onChange={(e) => update({ ...row, url: e.target.value })}
                    />
                  </label>
                )}
              </div>
              <div className={s.tools}>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={area.up(name)}
                  disabled={pending || i === 0}
                  onClick={() => move(i, i - 1)}
                >
                  <Icon name="up" size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={area.down(name)}
                  disabled={pending || i === rows.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <Icon name="down" size={18} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={area.remove(name)}
                  disabled={pending}
                  onClick={() => change(rows.filter((item) => item !== row))}
                >
                  <Icon name="trash" size={17} />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {!rows.length && <p>{t.empty}</p>}
    </Sheet>
  );
}
