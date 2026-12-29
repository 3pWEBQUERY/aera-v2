'use client';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Menu } from './area/menu';
import { BetaBadge } from './beta-badge';
import { Brand } from './brand';
import { creators, links, mineFor, primary, type Destination, type fanWorkspace } from './fan-links';
import { LanguageSwitch, useMessages } from './i18n';
import { Icon } from './icons';
import { Flyout, SidePanel } from './sidebar';
import { useHydrated } from './use-hydrated';
import styles from './profile-rail.module.css';

type Member = {
  origin: string;
  name: string;
  avatar: string | null;
  workspace: ReturnType<typeof fanWorkspace>;
  football: boolean;
};

const Profile = createContext<Member | null>(null);
const OpenMenu = createContext<(() => void) | null>(null);

export function ProfileProvider({ member, children }: { member: Member; children: ReactNode }) {
  return <Profile value={member}>{children}</Profile>;
}

/** Auf schmalen Geräten bleibt der direkte Weg in den Mitgliederbereich neben dem Menü erhalten. */
export function ProfileMenuButton() {
  const show = useContext(OpenMenu);
  const ready = useHydrated();
  const { sidebar } = useMessages();
  return (
    show && (
      <button
        type="button"
        className={`btn small ${styles.trigger}`}
        aria-label={sidebar.expand}
        aria-haspopup="dialog"
        disabled={!ready}
        onClick={show}
      >
        <Icon name="sidebar" size={18} />
      </button>
    )
  );
}

export function ProfileSurface(props: { className: string; style?: CSSProperties; children: ReactNode }) {
  const member = useContext(Profile);
  if (!member) return <div {...props} />;
  return (
    <Navigation member={member}>
      <div {...props} />
    </Navigation>
  );
}

function Navigation({ member, children }: { member: Member; children: ReactNode }) {
  const { origin, name, avatar, workspace, football } = member;
  const { library, fm, sidebar, account, area } = useMessages();
  const t = { ...library, pass: 'Fan-Pass', football: fm.mine };
  const [rail, setRail] = useState(true);
  const [more, setMore] = useState(false);
  const [expanded, setExpanded] = useState<'mine' | 'withCreators' | null>('mine');
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const toggle = rail ? sidebar.expand : sidebar.collapse;
  const mine = mineFor(football);

  useEffect(() => {
    const sheet = dialog.current;
    if (!sheet || !more) return;
    sheet.showModal();
    const desktop = matchMedia('(min-width: 1021px)');
    const close = () => sheet.close();
    desktop.addEventListener('change', close);
    return () => {
      desktop.removeEventListener('change', close);
      sheet.close();
    };
  }, [more]);

  function item(key: Destination) {
    const [href, icon] = links[key];
    return (
      <a
        key={key}
        className="nav-item"
        href={origin + href}
        data-tip={t[key]}
        data-beta={key === 'football' || undefined}
      >
        <Icon name={icon} />
        <span className="nav-name">{t[key]}</span>
        {key === 'football' && <BetaBadge decorative />}
      </a>
    );
  }

  function group(key: 'mine' | 'withCreators', mobile = false) {
    const entries = key === 'mine' ? mine : creators;
    if (!mobile && rail)
      return (
        <div className="fan-group">
          {key === 'mine' ? (
            entries.map(item)
          ) : (
            <Flyout name={t[key]} icon="community" count={entries.length}>
              {entries.map((entry) => (
                <a key={entry} href={origin + links[entry][0]}>
                  {t[entry]}
                </a>
              ))}
            </Flyout>
          )}
        </div>
      );
    return (
      <div className="fan-group">
        {mobile ? (
          <h3>{t[key]}</h3>
        ) : (
          <button
            type="button"
            className="nav-item nav-group"
            aria-expanded={expanded === key}
            aria-controls={id + key}
            onClick={() => setExpanded(expanded === key ? null : key)}
          >
            {t[key]}
            <Icon name="down" size={16} />
          </button>
        )}
        <div id={mobile ? undefined : id + key} hidden={!mobile && expanded !== key}>
          {entries.map(item)}
        </div>
      </div>
    );
  }

  const page = (
    <a className="btn small fan-page" data-tip={workspace.name} href={origin + workspace.href}>
      <Icon name={workspace.icon} size={18} />
      <span className="nav-name">{workspace.name}</span>
    </a>
  );
  // Die Bestätigung erfolgt mit dem echten Abmeldeknopf auf der Hauptdomain.
  const signOut = (
    <a
      className="icon-btn fan-sign-out"
      aria-label={account.signOut}
      data-tip={account.signOut}
      data-always-tip=""
      href={origin + '/konto#abmelden'}
    >
      <Icon name="signOut" />
    </a>
  );

  return (
    <div className={styles.frame} data-rail={rail || undefined}>
      <div className="fan">
        <SidePanel as="aside" rail={rail} label={t.memberArea}>
          <div className="side-top">
            <Brand href={origin + '/'} />
            <button
              type="button"
              className="icon-btn side-switch"
              aria-expanded={!rail}
              aria-label={toggle}
              data-tip={toggle}
              data-always-tip=""
              onClick={() => setRail(!rail)}
            >
              <Icon name="sidebar" />
            </button>
          </div>
          <nav className="side-nav" aria-label={t.nav}>
            {primary.map(item)}
            {group('mine')}
            {group('withCreators')}
          </nav>
          {page}
          <div className="fan-profile">
            <div data-tip={t.accountLanguage} className={styles.account}>
              <Menu
                className="side-foot"
                label={t.accountLanguage}
                button={
                  <>
                    <span className="face" aria-hidden="true">
                      {avatar ? <img src={avatar} alt="" /> : <Icon name="person" size={18} />}
                    </span>
                    <span>
                      <strong>{name}</strong>
                      <small>{t.accountLanguage}</small>
                    </span>
                  </>
                }
              >
                <a href={origin + links.account[0]}>
                  <Icon name="person" />
                  {t.account}
                </a>
                <LanguageSwitch className="" />
              </Menu>
            </div>
            {signOut}
          </div>
        </SidePanel>
        {more && (
          <dialog
            ref={dialog}
            className="fan-more"
            aria-label={t.memberArea}
            onClose={({ currentTarget }) => {
              if (!currentTarget.open) setMore(false);
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) e.currentTarget.close();
            }}
          >
            <div className="fan-more-body">
              <div className="fan-more-title">
                <h2>{t.nav}</h2>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={area.close}
                  onClick={() => dialog.current?.close()}
                >
                  <Icon name="close" />
                </button>
              </div>
              <nav aria-label={t.nav}>
                {primary.map(item)}
                {group('mine', true)}
                {group('withCreators', true)}
                <div className="fan-account">
                  {item('account')}
                  <LanguageSwitch className="nav-item" />
                  {signOut}
                </div>
                {page}
              </nav>
            </div>
          </dialog>
        )}
      </div>
      <OpenMenu value={() => setMore(true)}>{children}</OpenMenu>
    </div>
  );
}
