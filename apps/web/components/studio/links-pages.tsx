'use client';
import { PLAN_LINK_PAGES } from '@aera/core/flags';
import { linkSlug } from '@aera/core/link-page';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { hostOf } from '@/lib/images';
import type { LinkPageName } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Choice } from './links-fields';

export const studioLinks = (slug: string) => `/studio/links${slug && `?seite=${slug}`}`;
/** «Tour 2027 Zürich» wird zu «tour-2027-zuerich». */
const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[äöü]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[c]!)
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');

/** Wechsel zwischen den Link-Seiten. Die erste gehört ins Profil, weitere etwa zu einer Tour oder einem Podcast. */
export function LinkPages({
  pages,
  current,
  address,
  settle,
}: {
  pages: LinkPageName[];
  current: string;
  /** Öffentliche Adresse der ersten Seite. */
  address: string;
  /** Sichert, was noch offen ist, bevor die Seite kopiert wird. */
  settle: () => Promise<unknown>;
}) {
  const t = useMessages().linkStudio.pages;
  const { data } = useArea();
  const [form, setForm] = useState<'new' | 'edit' | null>(null);
  const page = pages.find(({ slug }) => slug === current);
  return (
    <nav className="link-pages" aria-label={t.title}>
      {[{ name: t.first, slug: '' }, ...pages].map(({ name, slug }) => (
        <Link
          key={slug}
          href={studioLinks(slug)}
          className="page-chip"
          aria-current={slug === current ? 'page' : undefined}
        >
          {name}
        </Link>
      ))}
      {page && (
        <button
          type="button"
          className="icon-btn"
          aria-label={t.edit(page.name)}
          onClick={() => setForm('edit')}
        >
          <Icon name="settings" size={18} />
        </button>
      )}
      {pages.length < PLAN_LINK_PAGES[data.creator.plan] && (
        <button type="button" className="btn small quiet" onClick={() => setForm('new')}>
          <Icon name="plus" size={16} />
          {t.add}
        </button>
      )}
      {form && (
        <PageForm
          page={form === 'edit' ? page : undefined}
          current={current}
          currentName={page?.name ?? t.first}
          address={address}
          settle={settle}
          onClose={() => setForm(null)}
        />
      )}
    </nav>
  );
}

function PageForm({
  page,
  current,
  currentName,
  address,
  settle,
  onClose,
}: {
  /** Fehlt bei einer neuen Seite. */
  page?: LinkPageName;
  current: string;
  currentName: string;
  address: string;
  settle: () => Promise<unknown>;
  onClose: () => void;
}) {
  const messages = useMessages();
  const t = messages.linkStudio.pages;
  const { say } = useArea();
  const router = useRouter();
  const id = useId();
  const { run, pending, error } = useAction();
  const [name, setName] = useState(page?.name ?? '');
  /** Folgt dem Namen, bis jemand die Adresse selbst ändert. */
  const [own, setOwn] = useState(page?.slug);
  const [start, setStart] = useState<'copy' | 'empty'>('copy');
  const [wrong, setWrong] = useState<{ field: 'name' | 'slug'; text: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const slug = own ?? slugOf(name);

  function save() {
    const problem = !name.trim()
      ? ({ field: 'name', text: t.nameMissing } as const)
      : !linkSlug.safeParse(slug).success
        ? ({ field: 'slug', text: t.slugWrong } as const)
        : null;
    setWrong(problem);
    if (problem) return document.getElementById(`${id}-${problem.field}`)?.focus();
    void run('save', async () => {
      try {
        await settle();
        const saved = page
          ? await api<LinkPageName>('PATCH', `/link-pages/${page.slug}`, { name, slug })
          : await api<LinkPageName>('POST', '/link-pages', {
              name,
              slug,
              ...(start === 'copy' && { copy_from: current }),
            });
        onClose();
        say(page ? t.saved : t.added(saved.name));
        router.push(studioLinks(saved.slug));
        router.refresh();
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'slug_taken') throw err;
        setWrong({ field: 'slug', text: t.slugTaken });
        document.getElementById(`${id}-slug`)?.focus();
      }
    });
  }
  if (page && deleting)
    return (
      <Confirm
        title={t.removeTitle(page.name)}
        text={t.removeText}
        action={t.remove}
        pending={pending !== null}
        onClose={onClose}
        onConfirm={() =>
          void run('delete', async () => {
            await api('DELETE', `/link-pages/${page.slug}`);
            onClose();
            say(t.removed(page.name));
            router.push(studioLinks(''));
            router.refresh();
          })
        }
      />
    );
  const problem = (field: 'name' | 'slug') => (
    <p className="err" id={`${id}-${field}-error`} role="alert">
      {wrong?.field === field && wrong.text}
    </p>
  );
  return (
    <Dialog title={page ? t.edit(page.name) : t.add} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className="field">
          <label htmlFor={`${id}-name`}>{t.name}</label>
          <input
            id={`${id}-name`}
            autoFocus
            autoComplete="off"
            maxLength={60}
            placeholder={t.nameHint}
            value={name}
            aria-invalid={wrong?.field === 'name'}
            aria-describedby={`${id}-name-text ${id}-name-error`}
            onChange={({ target }) => {
              setName(target.value);
              setWrong(null);
            }}
          />
          <p className="sub" id={`${id}-name-text`}>
            {t.nameText}
          </p>
          {problem('name')}
        </div>
        <div className="field">
          <label htmlFor={`${id}-slug`}>{t.slug}</label>
          <input
            id={`${id}-slug`}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            maxLength={40}
            value={slug}
            aria-invalid={wrong?.field === 'slug'}
            aria-describedby={`${id}-slug-text ${id}-slug-error`}
            onChange={({ target }) => {
              setOwn(target.value.toLowerCase());
              setWrong(null);
            }}
          />
          <p className="sub" id={`${id}-slug-text`}>
            {hostOf(address)}/{slug || '…'}
            {page && page.slug !== slug && ` · ${t.slugChange}`}
          </p>
          {problem('slug')}
        </div>
        {!page && (
          <Choice
            title={t.start}
            options={{ copy: t.copy(currentName), empty: t.empty }}
            value={start}
            onChange={setStart}
          />
        )}
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          {page && (
            <button type="button" className="btn quiet" onClick={() => setDeleting(true)}>
              {t.remove}
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            {messages.area.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {page ? messages.area.save : t.create}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
