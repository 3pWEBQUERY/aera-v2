'use client';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { MEMBER_HOME } from '@/lib/paths';
import { Menu } from './area/menu';
import { BetaBadge } from './beta-badge';
import { Brand } from './brand';
import type { FanView } from './fan-shell';
import { LanguageSwitch, useMessages } from './i18n';
import { Icon, type IconName } from './icons';
import { useUnread } from './inbox/use-unread';
import { useAction } from './use-action';
import { useHydrated } from './use-hydrated';

type Destination = Exclude<FanView, 'notices'>;
const links: Record<Destination, [string, IconName]> = {
  home: [MEMBER_HOME, 'home'],
  discover: ['/entdecken', 'discover'],
  library: ['/bibliothek', 'library'],
  inbox: ['/postfach', 'inbox'],
  memberships: ['/mitgliedschaften', 'memberships'],
  purchases: ['/kaeufe', 'receipt'],
  pass: ['/fan-pass', 'card'],
  football: ['/mein-heft', 'target'],
  requests: ['/anfragen', 'smile'],
  calls: ['/calls', 'camera'],
  partnerships: ['/kooperationen', 'community'],
  refer: ['/empfehlen', 'share'],
  account: ['/konto', 'person'],
};
const primary: Destination[] = ['home', 'discover', 'library', 'inbox'];
const creators: Destination[] = ['requests', 'calls', 'partnerships', 'refer'];

function SignOut() {
  const { account } = useMessages();
  const { run, pending, error } = useAction();
  return (
    <>
      <button
        type="button"
        className="icon-btn fan-sign-out"
        aria-label={account.signOut}
        title={account.signOut}
        aria-disabled={pending !== null}
        onClick={() =>
          run('out', async () => {
            await api('POST', '/auth/sign-out');
            location.replace('/anmelden');
          })
        }
      >
        <Icon name="signOut" />
      </button>
      <p className="err" role="alert">
        {error}
      </p>
    </>
  );
}

export function FanNavigation({
  view,
  name,
  avatar,
  workspace,
  football,
  unread,
  partnerships,
  children,
}: {
  view: FanView;
  name: string;
  avatar: ReactNode;
  workspace: ReactNode;
  football: boolean;
  unread: boolean;
  partnerships: boolean;
  children: ReactNode;
}) {
  const { library, fm, studio, area, inbox } = useMessages();
  const t = { ...library, pass: 'Fan-Pass', football: fm.mine };
  const hasMail = useUnread('fan', unread);
  const mine: Destination[] = ['memberships', 'purchases', 'pass'];
  if (football) mine.push('football');
  const groups = { mine, withCreators: creators };
  type Group = keyof typeof groups;
  const [expanded, setExpanded] = useState<Group | null>(
    creators.some((key) => key === view) ? 'withCreators' : 'mine',
  );
  const id = useId();
  const ready = useHydrated();
  const [more, setMore] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const sheet = dialog.current;
    if (!sheet) return;
    sheet.showModal();
    const desktop = matchMedia('(min-width: 1021px)');
    const close = () => sheet.close();
    desktop.addEventListener('change', close);
    return () => {
      desktop.removeEventListener('change', close);
      sheet.close();
    };
  }, [more]);

  const news = (
    <i className="news">
      <span className="vh">{inbox.unread}</span>
    </i>
  );
  function link(key: Destination, detail = false) {
    const [href, icon] = links[key];
    const updated = (key === 'inbox' && hasMail) || (key === 'partnerships' && partnerships);
    return (
      <Link
        key={key}
        href={href}
        className="nav-item"
        aria-current={key === view ? 'page' : undefined}
        onNavigate={() => dialog.current?.close()}
      >
        <Icon name={icon} />
        <span className="nav-name">{t[key]}</span>
        {key === 'football' && <BetaBadge decorative />}
        {updated && news}
        {detail && <Icon name="right" size={15} />}
      </Link>
    );
  }

  function group(key: Group, mobile = false) {
    const open = mobile || key === expanded;
    // Das aktuelle Ziel bleibt auch in einer zugeklappten Gruppe erreichbar.
    const shown = groups[key].filter((entry) => open || entry === view);
    return (
      <div className="fan-group">
        {mobile ? (
          <h3>{t[key]}</h3>
        ) : (
          <button
            type="button"
            className="nav-item nav-group"
            aria-expanded={open}
            aria-controls={id + key}
            onClick={() => setExpanded(open ? null : key)}
          >
            {t[key]}
            {!open && key === 'withCreators' && partnerships && view !== 'partnerships' && news}
            <Icon name="down" size={16} />
          </button>
        )}
        <div id={mobile ? undefined : id + key} hidden={!shown.length}>
          {shown.map((entry) => link(entry, mobile))}
        </div>
      </div>
    );
  }

  // Im offenen Dialog gehört auch die untere Leiste zum Tastatur- und Fokusbereich.
  function dock(open: boolean) {
    const here = open || (view !== 'notices' && !primary.includes(view));
    return (
      <nav className="dock" aria-label={t.nav}>
        {primary.map((key) => link(key))}
        <button
          type="button"
          className={here ? 'nav-item here' : 'nav-item'}
          disabled={!ready}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => (open ? dialog.current?.close() : setMore(true))}
        >
          <Icon name="more" />
          {studio.more}
          {!open && partnerships && news}
        </button>
      </nav>
    );
  }

  return (
    <div className="studio fan">
      <header className="side">
        <Brand />
        <nav className="side-nav" aria-label={t.nav}>
          {primary.map((key) => link(key))}
          {group('mine')}
          {group('withCreators')}
        </nav>
        {workspace}
        <div className="fan-profile">
          <Menu
            className="side-foot"
            button={
              <>
                {avatar}
                <span>
                  <strong>{name}</strong>
                  <small>{t.accountLanguage}</small>
                </span>
              </>
            }
          >
            {link('account')}
            <LanguageSwitch className="nav-item" />
          </Menu>
          <SignOut />
        </div>
      </header>
      {children}
      {dock(false)}
      {more && (
        <dialog
          className="fan-more"
          ref={dialog}
          aria-labelledby={id}
          onClose={(event) => {
            if (event.target === event.currentTarget && !event.currentTarget.open) setMore(false);
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) event.currentTarget.close();
          }}
        >
          <div className="fan-more-body">
            <div className="fan-more-title">
              <h2 id={id}>{studio.more}</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label={area.close}
                onClick={() => dialog.current?.close()}
              >
                <Icon name="close" />
              </button>
            </div>
            <nav aria-label={studio.more}>
              {group('mine', true)}
              {group('withCreators', true)}
              <div className="fan-account">
                {link('account')}
                <LanguageSwitch className="nav-item" />
                <SignOut />
              </div>
            </nav>
          </div>
          {dock(true)}
        </dialog>
      )}
    </div>
  );
}
