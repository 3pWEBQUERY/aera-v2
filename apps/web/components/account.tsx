'use client';
import { detectLocale, formatLocale } from '@aera/core/translation';
import { IMAGE_TYPES } from '@aera/core/onboarding';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ACCOUNT_SECTIONS, accountSection, type AccountSection } from '@/lib/account';
import { api } from '@/lib/api';
import { deviceInfo, deviceName } from '@/lib/device';
import { imagePath } from '@/lib/images';
import { createPasskey } from '@/lib/passkeys';
import { MEMBER_HOME } from '@/lib/paths';
import type {
  Export,
  DeletionState,
  MfaSetup,
  NotificationSettings,
  Page,
  Passkey,
  PaymentMethod,
  Session,
  Theme,
  User,
} from '@/lib/types';
import type { Locale } from '@/messages';
import { AppSetup } from './app-setup';
import { Appearance } from './appearance';
import { ImageEditor, type ImageDraft } from './area/image-editor';
import { Brand } from './brand';
import { initials } from './creator-page';
import { Dialog } from './dialog';
import { LanguageOptions, setLocaleCookie, useAutomaticLocale, useLocale, useMessages } from './i18n';
import { Icon, type IconName } from './icons';
import { MeasureConsent } from './measure-consent';
import { PaymentMethods } from './payment-methods';
import { Notifications } from './notifications';
import { PersonalData } from './personal-data';
import { useAction } from './use-action';
import { useHydrated } from './use-hydrated';
import { useUpload } from './use-upload';

interface Props {
  user: User;
  passkeys: Passkey[];
  sessions: Page<Session>;
  methods: PaymentMethod[];
  /** Fehlt, solange Stripe nicht eingerichtet ist. */
  stripeKey: string | null;
  /** Nur bei fertig eingerichteter Seite. */
  theme: Theme | null;
  notifications: NotificationSettings;
  exports: Export[];
  deletion: DeletionState;
  now: number;
}

const SECTION_ICONS: Record<AccountSection, IconName> = {
  profil: 'person',
  darstellung: 'contrast',
  benachrichtigungen: 'bell',
  sicherheit: 'lock',
  geraete: 'device',
  zahlungsarten: 'card',
  datenschutz: 'shield',
  seite: 'page',
};

function useRelativeDate(now: number, timeZone: string) {
  const locale = formatLocale(useLocale());
  return (iso: string) => {
    const minutes = Math.round((now - Date.parse(iso)) / 60_000);
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    if (minutes < 1) return relative.format(0, 'second');
    if (minutes < 60) return relative.format(-minutes, 'minute');
    if (minutes < 24 * 60) return relative.format(-Math.floor(minutes / 60), 'hour');
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone }).format(new Date(iso));
  };
}

export function Account({
  user,
  passkeys,
  sessions,
  methods,
  stripeKey,
  theme,
  notifications,
  exports,
  deletion,
  now,
}: Props) {
  const {
    account: t,
    admin: { title: admin },
  } = useMessages();
  const ready = useHydrated();
  const { run, error, pending } = useAction();
  const [toast, setToast] = useState('');
  const chosen = accountSection(usePathname().split('/')[2]);
  const current = chosen ?? 'profil';
  const nav = useRef<HTMLElement>(null);
  const panels = useRef<HTMLDivElement>(null);
  const before = useRef(chosen);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  // Auf dem Handy wechseln sich Liste und Bereich ab. Der Fokus geht mit, sonst fiele er an den Seitenanfang.
  useEffect(() => {
    const last = before.current;
    before.current = chosen;
    if (last === chosen) return;
    if (chosen && nav.current?.offsetParent === null) {
      window.scrollTo(0, 0);
      panels.current?.querySelector<HTMLElement>('section:not([hidden]) h2')?.focus();
    } else if (!chosen && last && panels.current?.offsetParent === null) {
      nav.current?.querySelector<HTMLElement>(`[href="/konto/${last}"]`)?.focus();
    }
  }, [chosen]);

  const content: Record<AccountSection, ReactNode> = {
    profil: <Profile user={user} onDone={setToast} />,
    darstellung: <Appearance mode={user.color_mode} layout={theme?.layout ?? null} onDone={setToast} />,
    benachrichtigungen: <Notifications userId={user.id} initial={notifications} onDone={setToast} />,
    sicherheit: <Security user={user} passkeys={passkeys} now={now} onDone={setToast} />,
    geraete: <Sessions first={sessions} user={user} now={now} onDone={setToast} />,
    zahlungsarten: (
      <PaymentMethods
        methods={methods}
        stripeKey={stripeKey}
        open={current === 'zahlungsarten'}
        onDone={setToast}
      />
    ),
    datenschutz: (
      <>
        <div className="inner">
          <MeasureConsent initial={user.analytics_consent} />
        </div>
        <PersonalData user={user} exports={exports} deletion={deletion} onDone={setToast} />
      </>
    ),
    seite: <CreatorLink started={user.creator_id !== null} />,
  };

  return (
    <>
      <header className="mast account-mast">
        <Brand />
        <div className="mast-tools">
          {user.roles.length > 0 && (
            <Link className="icon-btn" href="/admin" aria-label={admin} title={admin}>
              <Icon name="shield" />
            </Link>
          )}
          {/* Eine angefangene Seite führt von dort weiter ins Onboarding. */}
          {(user.creator_id || user.team) && (
            <Link className="icon-btn" href={MEMBER_HOME} aria-label={t.toMembers} title={t.toMembers}>
              <Icon name="home" />
            </Link>
          )}
          <Link className="btn" href={user.team ? '/studio' : user.creator_id ? '/seite' : MEMBER_HOME}>
            <Icon name="back" size={18} />
            <span>{user.team ? user.team.name : user.creator_id ? t.toPage : t.toMembers}</span>
          </Link>
          <button
            type="button"
            id="abmelden"
            disabled={!ready || pending === 'out'}
            className="btn account-sign-out"
            aria-label={t.signOut}
            title={t.signOut}
            onClick={() =>
              run('out', async () => {
                await api('POST', '/auth/sign-out');
                location.assign('/anmelden');
              })
            }
          >
            <Icon name="signOut" size={18} />
            <span>{t.signOut}</span>
          </button>
        </div>
      </header>
      <main className={chosen ? 'account chosen' : 'account'} id="inhalt">
        <h1 className="account-hero">{t.title}</h1>
        <p className="err" role="alert">
          {error}
        </p>
        <Link className="account-back" href="/konto">
          <Icon name="back" />
          {t.title}
        </Link>
        <div className="account-body">
          <nav className="account-nav" aria-label={t.title} ref={nav}>
            {ACCOUNT_SECTIONS.map((section) => (
              <Link
                key={section}
                href={`/konto/${section}`}
                aria-current={section === current ? 'page' : undefined}
              >
                <Icon name={SECTION_ICONS[section]} />
                {t.sections[section]}
                <Icon name="down" size={18} />
              </Link>
            ))}
          </nav>
          <div className="account-panels" ref={panels}>
            {ACCOUNT_SECTIONS.map((section) => (
              <section
                key={section}
                className="panel"
                aria-labelledby={`${section}-titel`}
                hidden={section !== current}
              >
                <header>
                  <h2 id={`${section}-titel`} tabIndex={-1}>
                    {t.sections[section]}
                  </h2>
                  {section === 'sicherheit' && (
                    <p className="sub">{user.mfa_enabled ? t.securityOn : t.securityOff}</p>
                  )}
                </header>
                {content[section]}
              </section>
            ))}
          </div>
        </div>
      </main>
      <div className="toast" role="status">
        {toast}
      </div>
    </>
  );
}

function CreatorLink({ started }: { started: boolean }) {
  const t = useMessages().account;
  return (
    <div className="inner">
      <div className="between">
        <p>{started ? t.pageStarted : t.pageHint}</p>
        <a className="btn" href="/start">
          {started ? t.pageOpen : t.pageCreate}
        </a>
      </div>
    </div>
  );
}

/** Das Profilbild der Person, zu sehen bei ihren Kommentaren. Der Ausschnitt lässt sich jederzeit ändern. */
function Picture({ user, onDone }: { user: User; onDone: (text: string) => void }) {
  const { account, area } = useMessages();
  const t = account.picture;
  const [draft, setDraft] = useState<ImageDraft | null>(null);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const upload = useUpload('avatar');
  const { run, pending, error } = useAction();
  const busy = upload.busy || pending !== null;
  const save = async (id: string | null, avatar_crop?: ImageDraft['crop']) => {
    await api('PATCH', '/me', { avatar_media_id: id, avatar_crop });
    router.refresh();
    onDone(id ? t.saved : t.removed);
  };
  return (
    <div className="own-picture">
      {draft && (
        <ImageEditor
          draft={draft}
          onClose={() => setDraft(null)}
          onSave={(crop) => save(draft.media_id, crop)}
        />
      )}
      <span className="face" aria-hidden="true">
        {user.avatar ? (
          <img src={imagePath(user.avatar)} alt="" />
        ) : (
          initials(user.display_name ?? user.email)
        )}
      </span>
      <div>
        <h3>{t.title}</h3>
        <small id="picture-hint">{t.hint}</small>
        <div className="row">
          <button
            ref={choose}
            type="button"
            className="btn small"
            aria-describedby="picture-hint"
            aria-disabled={busy}
            onClick={() => !busy && input.current?.click()}
          >
            {upload.busy ? t.uploading : user.avatar ? t.change : t.add}
          </button>
          {user.avatar && (
            <button type="button" className="btn small" disabled={busy} onClick={() => setDraft(user.avatar)}>
              {area.avatar.adjust}
            </button>
          )}
          {user.avatar && (
            <button
              type="button"
              className="btn small"
              aria-disabled={busy}
              onClick={() => {
                if (busy) return;
                // Der Knopf verschwindet mit dem Bild.
                choose.current?.focus();
                void run('remove', () => save(null));
              }}
            >
              {t.remove}
            </button>
          )}
        </div>
        <p className="err" role="alert">
          {upload.error || error}
        </p>
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept={IMAGE_TYPES.join(',')}
        data-testid="picture-file"
        onChange={async ({ target }) => {
          const file = target.files?.[0];
          target.value = '';
          if (!file || !upload.valid(file)) return;
          const media = await upload.upload(file);
          if (media) setDraft({ media_id: media.id });
        }}
      />
    </div>
  );
}

function Profile({ user, onDone }: { user: User; onDone: (text: string) => void }) {
  const t = useMessages().account;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const locale = useLocale();
  const automatic = useAutomaticLocale();
  const languageText = useMessages().language;
  return (
    <form
      className="inner"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void run('save', async () => {
          const language = data.get('locale') as Locale | 'auto';
          const display_name = String(data.get('name')).trim();
          await api('PATCH', '/me', {
            locale: language === 'auto' ? detectLocale(navigator.languages.join(',')) : language,
            ...(display_name && { display_name }),
          });
          setLocaleCookie(language);
          router.refresh();
          onDone(t.saved);
        });
      }}
    >
      <Picture user={user} onDone={onDone} />
      <div>
        <h3>{t.email}</h3>
        <p style={{ overflowWrap: 'anywhere' }}>{user.email}</p>
      </div>
      <div className="field">
        <label htmlFor="name">{t.name}</label>
        <input
          id="name"
          name="name"
          autoComplete="name"
          maxLength={80}
          required={user.display_name !== null}
          defaultValue={user.display_name ?? ''}
          aria-describedby="name-hint"
        />
        <small id="name-hint">{t.nameHint}</small>
      </div>
      <div className="field">
        <label htmlFor="locale">{t.language}</label>
        <select id="locale" name="locale" defaultValue={automatic ? 'auto' : locale}>
          <option value="auto">{languageText.auto}</option>
          <LanguageOptions />
        </select>
      </div>
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button className="btn primary" aria-disabled={pending !== null}>
          {t.save}
        </button>
      </div>
    </form>
  );
}

function Security({
  user,
  passkeys,
  now,
  onDone,
}: {
  user: User;
  passkeys: Passkey[];
  now: number;
  onDone: (text: string) => void;
}) {
  const t = useMessages().account;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const date = useRelativeDate(now, user.time_zone);
  const [removing, setRemoving] = useState<Passkey | null>(null);
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const hasApp = user.mfa_methods.includes('totp');

  return (
    <>
      <div className="inner">
        <div>
          <h3>{t.passkeys}</h3>
          <p className="sub">{t.passkeysHint}</p>
        </div>
        {passkeys.length > 0 ? (
          <ul className="rows">
            {passkeys.map((passkey) => {
              const name = passkey.label ?? t.unnamedPasskey;
              return (
                <li className="between" key={passkey.id}>
                  <span>
                    <strong>{name}</strong>
                    <small>
                      {passkey.last_used_at ? t.lastUsed(date(passkey.last_used_at)) : t.neverUsed}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="btn"
                    aria-label={t.removeLabel(name)}
                    onClick={() => setRemoving(passkey)}
                  >
                    {t.remove}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p>{t.passkeysEmpty}</p>
        )}
        <p className="err" role="alert">
          {!removing && error}
        </p>
        <div>
          <button
            ref={addButton}
            type="button"
            className="btn"
            aria-disabled={pending !== null}
            onClick={() =>
              run('add', async () => {
                await createPasskey(deviceName(navigator.userAgent) ?? t.unnamedPasskey);
                router.refresh();
                onDone(t.passkeyAdded);
              })
            }
          >
            {t.addPasskey}
          </button>
        </div>
      </div>
      <div className="inner">
        <div className="between">
          <span>
            <h3>{t.app}</h3>
            <p className="sub">{hasApp ? t.appDone : t.appHint}</p>
          </span>
          <button
            type="button"
            className="btn"
            aria-disabled={pending !== null}
            onClick={() => run('app', async () => setSetup(await api<MfaSetup>('POST', '/me/mfa')))}
          >
            {hasApp ? t.appMove : t.appSetup}
          </button>
        </div>
      </div>

      {setup && (
        <AppSetup
          setup={setup}
          onClose={() => setSetup(null)}
          onDone={() => {
            setSetup(null);
            router.refresh();
            onDone(t.appDone);
          }}
        />
      )}
      {removing && (
        <Dialog title={t.removeTitle} onClose={() => setRemoving(null)}>
          <p>{t.removeText(removing.label ?? t.unnamedPasskey)}</p>
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            <button type="button" className="btn" autoFocus onClick={() => setRemoving(null)}>
              {t.cancel}
            </button>
            <button
              type="button"
              className="btn danger"
              aria-disabled={pending !== null}
              onClick={() =>
                run('remove', async () => {
                  await api('DELETE', `/me/passkeys/${removing.id}`);
                  setRemoving(null);
                  router.refresh();
                  onDone(t.passkeyRemoved);
                  // Die Schaltfläche der entfernten Zeile gibt es nicht mehr, darum geht der Fokus hierhin.
                  requestAnimationFrame(() => addButton.current?.focus());
                })
              }
            >
              {t.remove}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function Sessions({
  first,
  user,
  now,
  onDone,
}: {
  first: Page<Session>;
  user: User;
  now: number;
  onDone: (text: string) => void;
}) {
  const t = useMessages().account;
  const { run, pending, error } = useAction();
  const date = useRelativeDate(now, user.time_zone);
  const [items, setItems] = useState(first.items);
  const [cursor, setCursor] = useState(first.next_cursor);
  const list = useRef<HTMLUListElement>(null);

  return (
    <div className="inner">
      <ul className="rows" ref={list} tabIndex={-1} aria-label={t.sections.geraete}>
        {items.map((session) => {
          const device = deviceInfo(session.user_agent);
          const name = device.name ?? t.unknownDevice;
          return (
            <li className="between" key={session.id}>
              <span className="session-identity">
                <span className="session-icon" aria-hidden="true">
                  {device.logo ? (
                    <img src={`/devices/${device.logo}.svg`} alt="" width={30} height={30} />
                  ) : (
                    <Icon name="device" size={26} />
                  )}
                  {device.browser && (
                    <img
                      className="session-browser"
                      src={`/devices/${device.browser}.png`}
                      alt=""
                      width={24}
                      height={24}
                    />
                  )}
                </span>
                <span>
                  <strong>{name}</strong>
                  <small>
                    {t.lastSeen(date(session.last_seen_at))}
                    {session.ip && ` · ${session.ip}`}
                  </small>
                </span>
              </span>
              {session.current ? (
                <span className="tag">{t.current}</span>
              ) : (
                <button
                  type="button"
                  className="btn"
                  aria-label={t.endLabel(name)}
                  aria-disabled={pending !== null}
                  onClick={() =>
                    run(session.id, async () => {
                      await api('DELETE', `/me/sessions/${session.id}`);
                      setItems((list) => list.filter((s) => s.id !== session.id));
                      onDone(t.ended);
                      list.current?.focus();
                    })
                  }
                >
                  {t.end}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="err" role="alert">
        {error}
      </p>
      {cursor && (
        <div>
          <button
            type="button"
            className="btn"
            aria-disabled={pending !== null}
            onClick={() =>
              run('more', async () => {
                const page = await api<Page<Session>>('GET', `/me/sessions?limit=10&cursor=${cursor}`);
                setItems((list) => [...list, ...page.items]);
                setCursor(page.next_cursor);
              })
            }
          >
            {t.more}
          </button>
        </div>
      )}
    </div>
  );
}
