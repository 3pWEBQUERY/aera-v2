'use client';
import { POST_TITLE_MAX } from '@aera/core/page';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { Page, StudioChoice } from '@/lib/types';
import { errorText } from '@/messages';
import { useMessages } from '../i18n';

interface Catalog<T> extends Page<T> {
  first?: T[];
  input: string;
  loading: boolean;
  error: string;
}

/** Die erste Seite kommt aus dem Studio oder wird erst beim Öffnen der Auswahl angefordert. */
export function useCatalog<T extends { id: string }>(path: string, first?: Page<T>) {
  function start(input: string): Catalog<T> {
    const local = first && !input.trim();
    return {
      first: first?.items,
      items: local ? first.items : [],
      next_cursor: local ? first.next_cursor : null,
      input,
      loading: !local,
      error: '',
    };
  }
  const [state, setState] = useState(() => start(''));
  // Nach dem Speichern ist auch eine nachgeladene Zeile möglicherweise veraltet.
  if (state.first !== first?.items) setState(start(state.input));

  useEffect(() => {
    if (!state.loading) return;
    const query = state.input.trim();
    const cursor = state.next_cursor;
    const params = new URLSearchParams({ limit: '25' });
    if (query) params.set('query', query);
    if (cursor) params.set('cursor', cursor);
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        try {
          const url = path + (path.includes('?') ? '&' : '?') + params;
          const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
          const page = await api<Page<T>>('GET', url, undefined, undefined, false, signal);
          if (controller.signal.aborted) return;
          const items = new Map(state.items.map((item) => [item.id, item]));
          for (const item of page.items) items.set(item.id, item);
          setState({ ...state, items: [...items.values()], next_cursor: page.next_cursor, loading: false });
        } catch (error) {
          if (!controller.signal.aborted)
            setState({
              ...state,
              loading: false,
              error: error instanceof ApiError ? error.code : 'internal_error',
            });
        }
      },
      query && !cursor ? 250 : 0,
    );
    // Auch eine bereits abgeschickte Anfrage darf eine neuere Suche nicht überschreiben.
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [state, path]);

  return {
    ...state,
    search: (input: string) => setState(start(input)),
    more: () => {
      if (!state.loading) setState({ ...state, loading: true, error: '' });
    },
  };
}

type Controls = ReturnType<typeof useCatalog>;

export function CatalogSearch({ list, label }: { list: Controls; label: string }) {
  const { studio } = useMessages();
  if (list.first && !list.input && !list.next_cursor && list.items.length === 0) return null;
  const title = `${label} · ${studio.searchAction}`;
  return (
    <div className="field">
      <input
        type="search"
        autoComplete="off"
        aria-label={title}
        placeholder={title}
        maxLength={POST_TITLE_MAX}
        value={list.input}
        onChange={(event) => list.search(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault();
        }}
      />
    </div>
  );
}

export function CatalogMore({ list }: { list: Controls }) {
  const messages = useMessages();
  const { find, studio } = messages;
  const query = list.input.trim();
  const status = list.loading
    ? find.searching
    : !list.error && !list.items.length
      ? query
        ? find.none(query)
        : !list.first
          ? find.found(0, false)
          : ''
      : '';
  return (
    <>
      {status && (
        <p className="sub" role="status">
          {status}
        </p>
      )}
      {list.error && (
        <p className="err" role="alert">
          {errorText(messages, list.error)}
        </p>
      )}
      {(list.next_cursor || list.error) && (
        <button type="button" className="btn small more" aria-disabled={list.loading} onClick={list.more}>
          {list.error ? find.retry : studio.shortLinks.more}
        </button>
      )}
    </>
  );
}

/** Die Auswahl bleibt sichtbar und wird mitgespeichert, auch wenn der Suchbegriff wechselt. */
export function TargetSelect({
  scope,
  id,
  label,
  value,
  onChange,
  selected,
  invalid,
  hint,
}: {
  scope: 'post' | 'purchase' | 'access';
  id: string;
  label: string;
  value: string;
  onChange: (value: string, item?: StudioChoice) => void;
  selected?: StudioChoice;
  invalid?: boolean;
  hint?: string;
}) {
  const { members, area, automations, studio } = useMessages();
  const list = useCatalog<StudioChoice>(`/studio/choices?scope=${scope}`);
  const [picked, setPicked] = useState(selected);
  const option = (item: StudioChoice) => (scope === 'post' ? `/beitrag/${item.slug}` : item.id);
  const items =
    picked && !list.items.some((item) => item.id === picked.id) ? [picked, ...list.items] : list.items;
  return (
    <>
      <CatalogSearch list={list} label={scope === 'post' ? studio.posts : label} />
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        name={scope === 'post' ? 'target_path' : undefined}
        value={value}
        aria-invalid={invalid}
        aria-describedby={hint}
        onChange={(event) => {
          const value = event.target.value;
          const item = items.find((item) => option(item) === value);
          setPicked(item);
          onChange(value, item);
        }}
      >
        {scope === 'post' ? (
          <>
            <option value="/">{studio.shortLinks.home}</option>
            <option value="/links">{studio.links}</option>
          </>
        ) : (
          <option value="">{scope === 'purchase' ? automations.anyItem : members.accessChoose}</option>
        )}
        {(['tier', 'product', 'post'] as const).map((kind) => {
          const group = items.filter((item) => item.kind === kind);
          return (
            group.length > 0 && (
              <optgroup key={kind} label={scope === 'post' ? studio.posts : members.kinds[kind]}>
                {group.map((item) => (
                  <option key={item.id} value={option(item)}>
                    {item.title || area.untitled}
                  </option>
                ))}
              </optgroup>
            )
          );
        })}
        {scope !== 'post' && value && !items.some((item) => item.id === value) && (
          <option value={value}>{automations.gone}</option>
        )}
      </select>
      <CatalogMore list={list} />
    </>
  );
}
