'use client';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { apiAsVisitor } from '@/lib/api';
import { creatorReturn } from '@/lib/paths';
import type { PublicPage } from '@/lib/types';
import { Dialog } from './dialog';
import { useMessages } from './i18n';
import { Trap } from './trap';
import { useAction } from './use-action';

type Creator = Pick<PublicPage['creator'], 'handle' | 'name'>;

/**
 * Registrieren und Folgen direkt auf der Seite eines Creators (F-12). Ohne Skripte, und auf einer fremden Domain, wo die
 * Anmeldung nicht gilt, führt der Link auf die Hauptdomain.
 */
export function JoinButton({
  creator,
  href,
  className,
  children,
}: {
  creator: Creator;
  /** Seite zum Folgen auf der Hauptdomain. */
  href: string;
  className: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <a
        className={className}
        href={href}
        onClick={(event) => {
          const { host } = new URL(href);
          const ours = location.host === host || location.host.endsWith(`.${host}`);
          if (!ours || event.metaKey || event.ctrlKey || event.shiftKey) return;
          event.preventDefault();
          setOpen(true);
        }}
      >
        {children}
      </a>
      {open &&
        // Ausserhalb der Seite, damit Farben und Schrift des Creators hier nicht gelten.
        createPortal(
          <JoinDialog creator={creator} href={href} onClose={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}

function JoinDialog({ creator, href, onClose }: { creator: Creator; href: string; onClose: () => void }) {
  const messages = useMessages();
  const { join: t, signIn, sent: texts, site } = messages;
  const [email, setEmail] = useState('');
  const [news, setNews] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [sent, setSent] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { run, pending, error } = useAction();

  if (sent) {
    return (
      <Dialog title={texts.title} onClose={onClose}>
        <p role="status" tabIndex={-1} ref={(el) => el?.focus()}>
          {t.sent(email, creator.name)}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={() => setSent(false)}>
            {texts.other}
          </button>
          <button type="button" className="btn primary" onClick={onClose}>
            {t.close}
          </button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title={t.title(creator.name)} onClose={onClose}>
      <p>{t.text}</p>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const website = String(new FormData(event.currentTarget).get('website') || '') || undefined;
          const entered = email.trim();
          const ok = /^\S+@\S+\.\S+$/.test(entered);
          setInvalid(!ok);
          if (!ok) return input.current?.focus();
          void run('join', async () => {
            await apiAsVisitor('/auth/email-link', {
              email: entered,
              redirect_path: creatorReturn(creator.handle, new URL(location.href)),
              follow: { handle: creator.handle, email_opt_in: news },
              website,
            });
            setEmail(entered);
            setSent(true);
          });
        }}
      >
        <div className="field">
          <label htmlFor="join-email">{signIn.email}</label>
          <input
            id="join-email"
            ref={input}
            type="email"
            autoComplete="email"
            autoFocus
            placeholder={signIn.emailPlaceholder}
            value={email}
            onChange={({ target }) => {
              setEmail(target.value);
              setInvalid(false);
            }}
            aria-invalid={invalid}
            aria-describedby="join-error"
          />
          <p className="err" id="join-error" role="alert">
            {invalid ? signIn.emailInvalid : error}
          </p>
        </div>
        <Trap />
        <label className="check">
          <input type="checkbox" checked={news} onChange={({ target }) => setNews(target.checked)} />
          <span>
            <strong>{site.emailOptIn}</strong>
            <small>{site.emailOptInText}</small>
          </span>
        </label>
        <button className="btn primary" aria-disabled={pending !== null}>
          {signIn.send}
        </button>
      </form>
      <p className="sub">
        <a href={href}>{t.other}</a>
      </p>
      <small>{signIn.age}</small>
    </Dialog>
  );
}

/** Der Reiter kann sich nach dem Serveraufruf ändern. */
export function CreatorSignIn({ handle, href, label }: { handle: string; href: string; label: string }) {
  return (
    <a
      className="btn small"
      href={href}
      onClick={(event) => {
        const url = new URL(href, location.href);
        url.searchParams.set('weiter', creatorReturn(handle, new URL(location.href)));
        event.currentTarget.href = url.href;
      }}
    >
      {label}
    </a>
  );
}
