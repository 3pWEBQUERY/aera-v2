'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import { Brand } from '../brand';
import { initials } from '../creator-page';
import { useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { useAction } from '../use-action';
import type { SaveStatus } from '../use-autosave';
import { useArea } from './area';
import { Menu } from './menu';

export type View = 'page' | 'studio' | 'fan';
const VIEWS = [
  ['page', '/seite'],
  ['studio', '/studio'],
  ['fan', '/seite/ansicht'],
] as const;

export const hostOf = (url: string) => url.replace(/^https?:\/\//, '');

/** Kopf aller drei Ansichten mit Umschalter und «Erstellen» (MB-3, MB-4). */
export function Head({ view, children }: { view: View; children?: React.ReactNode }) {
  const t = useMessages().area;
  const { data, open, say, refresh } = useArea();
  const { creator } = data;
  const { run, error } = useAction();
  const names = { page: t.page, studio: t.studio, fan: t.asFan };
  const option = (icon: IconName, [name, hint]: string[], onClick: () => void) => (
    <button type="button" onClick={onClick}>
      <Icon name={icon} />
      <span>
        <strong>{name}</strong>
        <small>{hint}</small>
      </span>
    </button>
  );
  return (
    <header className="area-head">
      <div className="area-mast">
        <Brand />
        <nav className="segments" aria-label={t.views}>
          {VIEWS.map(([key, href]) => (
            <Link key={key} href={href} aria-current={key === view ? 'page' : undefined}>
              {names[key]}
            </Link>
          ))}
        </nav>
        <div className="area-tools">
          <Menu
            className="btn"
            button={
              <>
                <Icon name="plus" size={18} />
                {t.create}
              </>
            }
          >
            {option('writing', t.createPost, () => open({ kind: 'post' }))}
            {option('memberships', t.createTier, () => open({ kind: 'tier' }))}
            {option('shop', t.createProduct, () => open({ kind: 'product' }))}
          </Menu>
          <Menu
            className="face"
            label={creator.avatar ? t.menu : `${initials(creator.name)}, ${t.menu}`}
            button={creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
          >
            <Link href="/konto">
              <Icon name="person" />
              {t.account}
            </Link>
            {creator.status === 'published' && (
              <>
                <a href={creator.url}>
                  <Icon name="link" />
                  {t.openPage}
                </a>
                <button
                  type="button"
                  onClick={() =>
                    run('unpublish', async () => {
                      await api('POST', '/creators/me/unpublish');
                      say(t.unpublished);
                      refresh();
                    })
                  }
                >
                  <Icon name="writing" />
                  {t.unpublish}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() =>
                run('out', async () => {
                  await api('POST', '/auth/sign-out');
                  location.assign('/anmelden');
                })
              }
            >
              <Icon name="close" />
              {t.signOut}
            </button>
          </Menu>
        </div>
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {children}
    </header>
  );
}

/** Zeile unter dem Kopf: Stand der Seite, Adresse und der nächste Schritt dazu (MB-1, MB-8). */
export function Status({ saving }: { saving?: SaveStatus }) {
  const t = useMessages().area;
  const { data, open, say } = useArea();
  const { creator, state } = data;
  const missing = state.checklist.filter((i) => i.required && !i.done && i.key !== 'publish_page').length;
  const live = creator.status === 'published';
  return (
    <div className="strip bottom">
      <span className={live ? 'tag' : 'tag warn'}>
        {live ? t.live : creator.status === 'suspended' ? t.suspended : t.draft}
      </span>
      <span className="address">{hostOf(creator.url)}</span>
      <span className={saving === 'error' ? 'save-note err' : 'save-note'} role="status">
        {saving === 'error' ? t.unsaved : saving === 'saving' ? t.saving : saving ? t.saved : ''}
      </span>
      {live ? (
        <button
          type="button"
          className="btn small"
          onClick={() =>
            navigator.clipboard.writeText(creator.url).then(
              () => say(t.copied),
              () => say(t.copyFailed(creator.url)),
            )
          }
        >
          <Icon name="link" size={16} />
          {t.copy}
        </button>
      ) : (
        creator.status === 'draft' && (
          <>
            <span className="left">{t.missing(missing)}</span>
            <button
              type="button"
              className={missing ? 'btn small' : 'btn small primary'}
              onClick={() => open({ kind: 'publish' })}
            >
              {t.publish}
            </button>
          </>
        )
      )}
    </div>
  );
}
