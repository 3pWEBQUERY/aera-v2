'use client';
import { COLLECTION_TEXT_MAX, COLLECTION_TITLE_MAX } from '@aera/core/page';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { PostDraft } from '@/lib/types';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { useAction } from '../use-action';
import { useArea } from './area';
import { Confirm, Sheet } from './sheet';

/** Sammlung oder Serie mit fester Reihenfolge (I-5). */
export function CollectionEditor({ id, posts }: { id?: string; posts: PostDraft[] }) {
  const { area, studio } = useMessages();
  const t = studio.collection;
  const { data, close, say, refresh } = useArea();
  const known = data.collections.find((item) => item.id === id);
  const [kind, setKind] = useState(known?.kind ?? 'collection');
  const [title, setTitle] = useState(known?.title ?? '');
  const [text, setText] = useState(known?.description ?? '');
  const [start] = useState(known?.post_ids ?? []);
  const [ids, setIds] = useState(start);
  const [filter, setFilter] = useState('');
  const [dirty, setDirty] = useState(false);
  const [missing, setMissing] = useState(false);
  const [asking, setAsking] = useState(false);
  const { run, pending, error } = useAction();
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setDirty(true);
    };

  const name = (post: PostDraft) => post.title || area.untitled;
  const chosen = ids.flatMap((x) => posts.find((post) => post.id === x) ?? []);
  const offered = posts.filter((post) => name(post).toLowerCase().includes(filter.trim().toLowerCase()));
  const move = (i: number, to: number) => {
    const next = chosen.map((post) => post.id);
    next.splice(to, 0, ...next.splice(i, 1));
    change(setIds)(next);
    // Die Zeile wandert; der Fokus geht mit, damit sich ein Beitrag mehrmals verschieben lässt.
    setTimeout(() => {
      const row = document.getElementById(`teil-${chosen[i]!.id}`);
      const buttons = row?.querySelectorAll('button');
      buttons?.[to < i ? 0 : 1]?.focus();
    });
  };

  function submit() {
    setMissing(!title.trim());
    if (!title.trim()) return document.getElementById('collection-title')?.focus();
    void run('save', async () => {
      const body = {
        kind,
        title: title.trim(),
        description: text.trim() || null,
        // Nur wenn hier geändert: Sonst fiele ein Beitrag heraus, der inzwischen anderswo dazugekommen ist.
        post_ids: ids === start ? undefined : chosen.map((post) => post.id),
      };
      await (id ? api('PUT', `/collections/${id}`, body) : api('POST', '/collections', body));
      close();
      refresh();
      say(t.saved);
    });
  }
  const button = (icon: IconName, label: string, onClick: () => void, off = false) => (
    <button
      type="button"
      className="icon-btn"
      aria-label={label}
      aria-disabled={off}
      onClick={() => !off && onClick()}
    >
      <Icon name={icon} size={18} />
    </button>
  );
  return (
    <Sheet
      title={id ? t.edit : t.add}
      dirty={dirty}
      onSubmit={submit}
      side={
        <fieldset className="pick">
          <legend>{t.choose}</legend>
          <input
            type="search"
            aria-label={studio.search}
            placeholder={area.editor.postTitle}
            value={filter}
            // Sonst speicherte die Eingabetaste schon beim Suchen.
            onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
            onChange={({ target }) => setFilter(target.value)}
          />
          {offered.map((post) => (
            <label className="check" key={post.id}>
              <input
                type="checkbox"
                checked={ids.includes(post.id)}
                onChange={({ target }) =>
                  change(setIds)(target.checked ? [...ids, post.id] : ids.filter((x) => x !== post.id))
                }
              />
              <span>
                {name(post)}
                {post.status !== 'published' && <span className="sub"> · {studio.tag[post.status]}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      }
      footer={
        <>
          {id && (
            <button type="button" className="btn quiet start" onClick={() => setAsking(true)}>
              {t.delete}
            </button>
          )}
          <p className="err" role="alert">
            {error}
          </p>
          <button className="btn primary" aria-disabled={pending !== null}>
            {area.save}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="collection-title">{t.title}</label>
        <input
          id="collection-title"
          maxLength={COLLECTION_TITLE_MAX}
          autoComplete="off"
          value={title}
          onChange={({ target }) => {
            setMissing(false);
            change(setTitle)(target.value);
          }}
          aria-invalid={missing}
          aria-describedby="collection-title-error"
        />
        <p className="err" id="collection-title-error">
          {missing && t.titleMissing}
        </p>
      </div>
      <fieldset>
        <legend>{t.kind}</legend>
        <div className="radios">
          {(['collection', 'series'] as const).map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="collection-kind"
                checked={kind === value}
                onChange={() => change(setKind)(value)}
              />
              {t.kinds[value]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="collection-text">{t.text}</label>
        <textarea
          id="collection-text"
          rows={3}
          maxLength={COLLECTION_TEXT_MAX}
          value={text}
          onChange={({ target }) => change(setText)(target.value)}
        />
      </div>
      <section aria-label={t.order}>
        <h3>{t.order}</h3>
        {chosen.length ? (
          <ol className="ordered">
            {chosen.map((post, i) => (
              <li key={post.id} id={`teil-${post.id}`}>
                <span>
                  {kind === 'series' && `${i + 1}. `}
                  {name(post)}
                </span>
                {button('up', t.up(name(post)), () => move(i, i - 1), i === 0)}
                {button('down', t.down(name(post)), () => move(i, i + 1), i === chosen.length - 1)}
                {button('close', t.remove(name(post)), () => {
                  change(setIds)(ids.filter((x) => x !== post.id));
                  document.getElementById('collection-title')?.focus();
                })}
              </li>
            ))}
          </ol>
        ) : (
          <p className="sub">{t.empty}</p>
        )}
      </section>
      {asking && known && (
        <Confirm
          title={t.deleteTitle(known.title)}
          text={t.deleteText}
          action={t.delete}
          pending={pending !== null}
          onClose={() => setAsking(false)}
          onConfirm={() =>
            run('delete', async () => {
              await api('DELETE', `/collections/${known.id}`);
              close();
              refresh();
              say(t.deleted);
            })
          }
        />
      )}
    </Sheet>
  );
}
