'use client';
import { LINK_TITLE_MAX, LINKS_MAX, webAddress } from '@aera/core/page';
import { useId, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { hostOf } from '@/lib/images';
import type { LinkPage, LinkSection, PostView, PublicPage } from '@/lib/types';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { LinkSite } from '../link-site';
import { useAutosave } from '../use-autosave';
import { NOWHERE, Preview } from './preview';
import { Saving } from './saving';
import { Shell } from './shell';
import { Toggle } from './toggle';

interface Row {
  key: number;
  title: string;
  url: string;
  /** Verlassen, also bereit für einen Hinweis. */
  seen: boolean;
}

/** Link-Seite für das Profil in sozialen Netzwerken (S-5). */
export function Links({
  page,
  posts,
}: {
  page: Omit<PublicPage, 'page'> & { page: LinkPage };
  posts: PostView[];
}) {
  const messages = useMessages();
  const t = messages.studio.linkPage;
  const { data, say } = useArea();
  const id = useId();
  const [sections, setSections] = useState(page.page.sections);
  const count = useRef(0);
  const newRow = (title = '', url = '', seen = false): Row => ({ key: count.current++, title, url, seen });
  const [rows, setRows] = useState<Row[]>(() =>
    (sections.find((s) => s.kind === 'links')?.content.items ?? []).map((item, key) => ({
      key: -1 - key,
      ...item,
      seen: true,
    })),
  );
  const { status, later } = useAutosave<LinkSection[]>((list) =>
    api('PATCH', '/pages/links', {
      sections: list.map(({ id, kind, is_visible, content }) => ({ id, kind, is_visible, content })),
    }),
  );

  const save = (next: LinkSection[]) => {
    setSections(next);
    later(next);
  };
  /** Auf der Seite steht nur, was Titel und Adresse hat. */
  const changeRows = (next: Row[]) => {
    setRows(next);
    const items = next.flatMap(({ title, url }) => {
      const address = webAddress(url);
      return title.trim() && address ? [{ title: title.trim(), url: address }] : [];
    });
    save(sections.map((s) => (s.kind === 'links' ? { ...s, content: { items } } : s)));
  };
  const edit = (row: Row, part: Partial<Row>) =>
    changeRows(rows.map((r) => (r === row ? { ...r, ...part } : r)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= rows.length) return;
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    changeRows(next);
  };
  const problem = ({ title, url, seen }: Row) =>
    !seen || (!title.trim() && !url.trim())
      ? ''
      : !title.trim()
        ? t.titleMissing
        : !webAddress(url)
          ? t.urlWrong
          : '';
  const address = `${data.creator.url}/links`;

  return (
    <Shell view="links" actions={<Saving status={status} />}>
      <div className="design">
        <div className="design-form">
          <section className="panel" aria-labelledby={`${id}-address`}>
            <div className="inner between">
              <div>
                <h2 id={`${id}-address`}>{hostOf(address)}</h2>
                <p className="sub">{data.creator.status === 'published' ? t.text : t.draft}</p>
              </div>
              <button
                type="button"
                className="btn small"
                onClick={() =>
                  navigator.clipboard.writeText(address).then(
                    () => say(messages.area.copied),
                    () => say(messages.area.copyFailed(address)),
                  )
                }
              >
                <Icon name="link" size={16} />
                {messages.area.copy}
              </button>
            </div>
          </section>

          <section className="panel" aria-labelledby={`${id}-links`}>
            <header>
              <h2 id={`${id}-links`}>{t.own}</h2>
              <p className="sub">{t.ownText}</p>
            </header>
            <div className="inner">
              {rows.length > 0 && (
                <ol className="link-edit">
                  {rows.map((row, i) => {
                    const error = problem(row);
                    const name = row.title.trim() || t.number(i + 1);
                    return (
                      <li key={row.key} aria-label={name}>
                        <div className="field">
                          <label htmlFor={`${id}-title-${row.key}`}>{t.title}</label>
                          <input
                            id={`${id}-title-${row.key}`}
                            maxLength={LINK_TITLE_MAX}
                            value={row.title}
                            autoFocus={row.key >= 0 && !row.seen && !row.title && !row.url}
                            onChange={({ target }) => edit(row, { title: target.value })}
                          />
                        </div>
                        <div className="field">
                          <label htmlFor={`${id}-url-${row.key}`}>{t.url}</label>
                          <input
                            id={`${id}-url-${row.key}`}
                            inputMode="url"
                            autoCapitalize="none"
                            spellCheck={false}
                            maxLength={2000}
                            value={row.url}
                            aria-invalid={Boolean(error)}
                            aria-describedby={`${id}-error-${row.key}`}
                            onChange={({ target }) => edit(row, { url: target.value })}
                            onBlur={() => edit(row, { url: webAddress(row.url) ?? row.url, seen: true })}
                          />
                        </div>
                        <span className="actions">
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={messages.area.up(name)}
                            aria-disabled={i === 0}
                            onClick={() => move(i, i - 1)}
                          >
                            <Icon name="up" size={18} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={messages.area.down(name)}
                            aria-disabled={i === rows.length - 1}
                            onClick={() => move(i, i + 1)}
                          >
                            <Icon name="down" size={18} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={messages.area.remove(name)}
                            onClick={() => {
                              changeRows(rows.filter((r) => r !== row));
                              document.getElementById(`${id}-add`)?.focus();
                            }}
                          >
                            <Icon name="trash" size={18} />
                          </button>
                        </span>
                        <p className="err" id={`${id}-error-${row.key}`} role="alert">
                          {error}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              )}
              {rows.length < LINKS_MAX && (
                <button
                  type="button"
                  id={`${id}-add`}
                  className="add-section"
                  onClick={() => setRows([...rows, newRow()])}
                >
                  <Icon name="plus" size={18} />
                  {t.add}
                </button>
              )}
            </div>
          </section>

          <section className="panel" aria-labelledby={`${id}-more`}>
            <header>
              <h2 id={`${id}-more`}>{t.more}</h2>
            </header>
            <div className="inner">
              {(['offers', 'posts'] as const).map((kind) => (
                <Toggle
                  key={kind}
                  title={t[kind][0]!}
                  text={t[kind][1]!}
                  checked={sections.some((s) => s.kind === kind && s.is_visible)}
                  onChange={(is_visible) =>
                    save(sections.map((s) => (s.kind === kind ? { ...s, is_visible } : s)))
                  }
                />
              ))}
            </div>
          </section>
        </div>
        <Preview>
          <LinkSite
            page={{ ...page, page: { ...page.page, sections: sections.filter((s) => s.is_visible) } }}
            posts={posts}
            t={messages}
            links={NOWHERE}
            preview
          />
        </Preview>
      </div>
    </Shell>
  );
}
