'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { hostOf, imagePath } from '@/lib/images';
import { MEMBER_HOME } from '@/lib/paths';
import { may } from '@/lib/team';
import { Brand } from '../brand';
import { initials } from '../creator-page';
import { LanguageSwitch, useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import type { SaveStatus } from '../use-autosave';
import { useArea } from './area';
import { Menu } from './menu';

export type View = 'page' | 'studio' | 'fan';
type ViewProps = {
  view: View;
  onPreview?: React.ComponentProps<typeof Link>['onNavigate'];
};
export const FAN_PATH = '/seite/ansicht';
const VIEWS = [
  ['page', '/seite'],
  ['studio', '/studio'],
  ['fan', FAN_PATH],
] as const;

export function ViewLinks({ view, onPreview }: ViewProps) {
  const t = useMessages().area;
  const names = { page: t.page, studio: t.studio, fan: t.asFan };
  return VIEWS.map(([key, href]) => (
    <Link
      key={key}
      href={href}
      aria-current={key === view ? 'page' : undefined}
      prefetch={key === 'fan' && onPreview ? false : undefined}
      onNavigate={key === 'fan' ? onPreview : undefined}
    >
      {names[key]}
    </Link>
  ));
}

/** Umschalter zwischen Seite, Studio und Ansicht als Fan (MB-3). */
export const Views = (props: ViewProps) => (
  <nav className="segments" aria-label={useMessages().area.views}>
    <ViewLinks {...props} />
  </nav>
);

/** «Erstellen» in jeder Ansicht (MB-4). */
export function CreateMenu({ primary }: { primary?: boolean }) {
  const t = useMessages().area;
  const {
    open,
    data: { user },
  } = useArea();
  const style = primary ? 'btn primary' : 'btn';
  // Das Team schreibt höchstens Beiträge; Angebote sind Sache des Inhabers.
  if (user.team)
    return may(user, 'editorial') ? (
      <button type="button" className={style} onClick={() => open({ kind: 'post' })}>
        <Icon name="plus" size={18} />
        {t.createPost[0]}
      </button>
    ) : null;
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
    <Menu
      className={style}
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
  );
}

/** Konto, Seite öffnen oder zurücknehmen, Abmelden. */
export function AccountMenu() {
  const {
    area: t,
    library: { memberArea },
    studio: { switchTeam },
  } = useMessages();
  const { data, say, act } = useArea();
  const { creator, user } = data;
  return (
    <Menu
      className="face"
      label={creator.avatar ? t.menu : `${initials(creator.name)}, ${t.menu}`}
      button={creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
    >
      <Link href="/konto">
        <Icon name="person" />
        {t.account}
      </Link>
      <LanguageSwitch className="" />
      <Link href={MEMBER_HOME}>
        <Icon name="memberships" />
        {memberArea}
      </Link>
      {user.team_count > 0 && (
        <Link href="/team">
          <Icon name="community" />
          {switchTeam}
        </Link>
      )}
      {creator.status === 'published' && (
        <a href={creator.url}>
          <Icon name="link" />
          {t.openPage}
        </a>
      )}
      {creator.status === 'published' && !user.team && (
        <button type="button" onClick={() => act(() => api('POST', '/creators/me/unpublish'), t.unpublished)}>
          <Icon name="writing" />
          {t.unpublish}
        </button>
      )}
      <button
        type="button"
        onClick={() =>
          api('POST', '/auth/sign-out').then(
            () => location.assign('/anmelden'),
            () => say(t.signOutFailed),
          )
        }
      >
        <Icon name="close" />
        {t.signOut}
      </button>
    </Menu>
  );
}

/** Kopf von Seite und Ansicht als Fan. Das Studio hat seinen eigenen Rahmen. */
export function Head({ children, ...views }: ViewProps & { children?: React.ReactNode }) {
  return (
    <header className="area-head">
      <div className="area-mast">
        <Brand />
        <Views {...views} />
        <div className="area-tools">
          <CreateMenu />
          <AccountMenu />
        </div>
      </div>
      {children}
    </header>
  );
}

/** Zeile unter dem Kopf: Stand der Seite, Adresse und der nächste Schritt dazu (MB-1, MB-8). */
export function Status({ saving, onPreview }: { saving?: SaveStatus } & Pick<ViewProps, 'onPreview'>) {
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
      {/* Ein Entwurf ist unter seiner Adresse noch nicht zu sehen. Dann führt sie zur Ansicht als Fan. */}
      {live ? (
        <a className="address" href={creator.url} target="_blank">
          {hostOf(creator.url)}
        </a>
      ) : (
        <Link className="address" href={FAN_PATH} prefetch={false} onNavigate={onPreview}>
          {hostOf(creator.url)}
        </Link>
      )}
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
