'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { deviceName } from '@/lib/device';
import { createPasskey } from '@/lib/passkeys';
import type { MfaSetup, Page, Passkey, Session, User } from '@/lib/types';
import type { Locale } from '@/messages';
import { AppSetup } from './app-setup';
import { Brand } from './brand';
import { Dialog } from './dialog';
import { setLocaleCookie, useLocale, useMessages } from './i18n';
import { MeasureConsent } from './measure-consent';
import { useAction } from './use-action';

interface Props {
  user: User;
  passkeys: Passkey[];
  sessions: Page<Session>;
  now: number;
}

function useRelativeDate(now: number, timeZone: string) {
  const locale = useLocale() === 'de' ? 'de-CH' : 'en-GB';
  return (iso: string) => {
    const minutes = Math.round((now - Date.parse(iso)) / 60_000);
    const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    if (minutes < 1) return relative.format(0, 'second');
    if (minutes < 60) return relative.format(-minutes, 'minute');
    if (minutes < 24 * 60) return relative.format(-Math.floor(minutes / 60), 'hour');
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone }).format(new Date(iso));
  };
}

export function Account({ user, passkeys, sessions, now }: Props) {
  const t = useMessages().account;
  const { run, error } = useAction();
  const [toast, setToast] = useState('');
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <>
      <header className="mast">
        <Brand />
        <button
          type="button"
          className="btn"
          onClick={() =>
            run('out', async () => {
              await api('POST', '/auth/sign-out');
              location.assign('/anmelden');
            })
          }
        >
          {t.signOut}
        </button>
      </header>
      <main className="column" id="inhalt">
        <h1>{t.title}</h1>
        <p className="err" role="alert">
          {error}
        </p>
        <CreatorLink started={user.creator_id !== null} />
        <Profile user={user} onDone={setToast} />
        <Security user={user} passkeys={passkeys} now={now} onDone={setToast} />
        <section className="panel">
          <div className="inner">
            <MeasureConsent initial={user.analytics_consent} />
          </div>
        </section>
        <Sessions first={sessions} user={user} now={now} onDone={setToast} />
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
    <section className="panel">
      <div className="inner">
        <div className="between">
          <div>
            <h2>{t.page}</h2>
            <p className="sub">{started ? t.pageStarted : t.pageHint}</p>
          </div>
          <a className="btn" href="/start">
            {started ? t.pageOpen : t.pageCreate}
          </a>
        </div>
      </div>
    </section>
  );
}

function Profile({ user, onDone }: { user: User; onDone: (text: string) => void }) {
  const t = useMessages().account;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const locale = useLocale();
  return (
    <section className="panel" aria-labelledby="profile">
      <header>
        <h2 id="profile">{t.profile}</h2>
      </header>
      <form
        className="inner"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void run('save', async () => {
            const language = data.get('locale') as Locale;
            const display_name = String(data.get('name')).trim();
            await api('PATCH', '/me', { locale: language, ...(display_name && { display_name }) });
            setLocaleCookie(language);
            router.refresh();
            onDone(t.saved);
          });
        }}
      >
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
          <select id="locale" name="locale" defaultValue={locale}>
            <option value="de">Deutsch</option>
            <option value="en">English</option>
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
    </section>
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
    <section className="panel" aria-labelledby="security">
      <header>
        <h2 id="security">{t.security}</h2>
        <p className="sub">{user.mfa_enabled ? t.securityOn : t.securityOff}</p>
      </header>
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
    </section>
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
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <section className="panel" aria-labelledby="sessions">
      <header>
        <h2 id="sessions" ref={heading} tabIndex={-1}>
          {t.sessions}
        </h2>
      </header>
      <div className="inner">
        <ul className="rows">
          {items.map((session) => {
            const name = deviceName(session.user_agent) ?? t.unknownDevice;
            return (
              <li className="between" key={session.id}>
                <span>
                  <strong>{name}</strong>
                  <small>
                    {t.lastSeen(date(session.last_seen_at))}
                    {session.ip && ` · ${session.ip}`}
                  </small>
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
                        heading.current?.focus();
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
    </section>
  );
}
