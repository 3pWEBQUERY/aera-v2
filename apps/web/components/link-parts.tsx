'use client';
import {
  ANSWER_MAX,
  EMAIL,
  MESSAGE_MAX,
  type Embed,
  type LinkContent,
  type LinkRequestInput,
} from '@aera/core/link-page';
import { useEffect, useId, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { errorText, type Locale } from '@/messages';
import { Dialog } from './dialog';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { SocialIcon } from './social-icons';
import { useAction } from './use-action';

/** Zählt Klicks je Baustein als Tageswert, ohne etwas auf dem Gerät zu speichern (V-8). */
export function LinkClicks() {
  useEffect(() => {
    const count = (event: MouseEvent) => {
      const { target } = event;
      if (!(target instanceof Element) || (event.type === 'auxclick' && event.button !== 1)) return;
      const hit = target.closest<HTMLElement>('.link-page :is(a[href], button[data-counts])');
      const block = hit?.closest<HTMLElement>('[data-block]')?.dataset.block;
      if (!hit || !block) return;
      const { network } = hit.dataset;
      void api('POST', `/link-blocks/${block}/clicks`, { network }, undefined, true).catch(() => {});
    };
    // Vor React: Ein Player ersetzt beim Klick seine Schaltfläche, danach wäre ihr Baustein nicht mehr zu finden.
    addEventListener('click', count, true);
    // «auxclick» ist der Klick mit der mittleren Taste.
    addEventListener('auxclick', count, true);
    return () => {
      removeEventListener('click', count, true);
      removeEventListener('auxclick', count, true);
    };
  }, []);
  return null;
}

/** Link hinter einem Code oder einer Altersangabe. Die Adresse gibt erst die API heraus. */
export function LockedLink({
  id,
  lock,
  title,
  className,
  children,
}: {
  id: string;
  lock: 'code' | 'age';
  title: string;
  className: string;
  children: React.ReactNode;
}) {
  const messages = useMessages();
  const t = messages.linkSite;
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const field = useId();

  async function unlock() {
    if (busy) return;
    if (lock === 'code' && !code.trim()) {
      setError(t.codeMissing);
      return input.current?.focus();
    }
    setBusy(true);
    setError('');
    try {
      const body = lock === 'code' ? { code } : { adult: true };
      const { url } = await api<{ url: string }>('POST', `/link-blocks/${id}/open`, body);
      location.assign(url);
    } catch (err) {
      const problem = err instanceof ApiError ? err : null;
      setError(problem?.fields.code ? t.codeWrong : errorText(messages, problem?.code ?? 'internal_error'));
      input.current?.focus();
    }
    setBusy(false);
  }
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {children}
      </button>
      {open && (
        <Dialog title={title} onClose={() => setOpen(false)}>
          <form
            className="stack"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void unlock();
            }}
          >
            {lock === 'code' ? (
              <div className="field">
                <label htmlFor={field}>{t.code}</label>
                <input
                  id={field}
                  ref={input}
                  autoFocus
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  value={code}
                  aria-invalid={Boolean(error)}
                  aria-describedby={`${field}-error`}
                  onChange={({ target }) => {
                    setCode(target.value);
                    setError('');
                  }}
                />
              </div>
            ) : (
              <p>{t.ageText}</p>
            )}
            <p className="err" id={`${field}-error`} role="alert">
              {error}
            </p>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setOpen(false)}>
                {lock === 'age' ? t.ageNo : messages.area.cancel}
              </button>
              <button className="btn primary" aria-disabled={busy}>
                {lock === 'age' ? t.ageYes : t.open}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}

/** Player eines anderen Dienstes. Erst der Klick lädt ihn; vorher erfährt der Dienst nichts vom Besuch. */
export function EmbedBox({ embed, title }: { embed: Embed; title: string }) {
  const t = useMessages().linkSite;
  const [src, setSrc] = useState('');
  const { provider, name, height, ratio } = embed;
  if (src)
    return (
      <iframe
        className="link-embed"
        src={src}
        title={title}
        style={height ? { height } : { aspectRatio: ratio }}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation allow-forms"
      />
    );
  return (
    <button
      type="button"
      className="link-row"
      data-counts
      onClick={() => setSrc(provider === 'twitch' ? `${embed.src}&parent=${location.hostname}` : embed.src)}
    >
      <span className="link-pic">
        <SocialIcon network={provider} />
      </span>
      <span>
        <strong>{title}</strong>
        <small>{t.embedNote(name)}</small>
      </span>
      <Icon name="play" size={18} />
    </button>
  );
}

const UNITS = [86_400, 3600, 60, 1] as const;
export function Countdown({ title, at, url, locale }: LinkContent<'countdown'> & { locale: Locale }) {
  const t = useMessages().linkSite;
  // Server und Browser haben nicht dieselbe Uhrzeit; bis die Seite läuft, stehen Striche da.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  const end = new Date(at);
  let rest = now === null ? null : Math.max(0, Math.floor((end.getTime() - now) / 1000));
  const parts = UNITS.map((unit) => {
    if (rest === null) return null;
    const value = Math.floor(rest / unit);
    rest %= unit;
    return value;
  });
  const over = now !== null && end.getTime() <= now;
  const inner = (
    <>
      <strong>{title}</strong>
      {over ? (
        <span className="link-now">{t.now}</span>
      ) : (
        <span className="link-clock" aria-hidden="true">
          {parts.map((value, i) => (
            <span key={i}>
              <b>{value === null ? '–' : String(value).padStart(2, '0')}</b>
              <small>{t.units[i]}</small>
            </span>
          ))}
        </span>
      )}
      <small>
        {/* Erst im Browser, denn nur er kennt die Zeitzone der Person. */}
        {now !== null &&
          new Intl.DateTimeFormat(locale === 'de' ? 'de-CH' : 'en-GB', {
            dateStyle: 'full',
            timeStyle: 'short',
          }).format(end)}
      </small>
    </>
  );
  return url ? (
    <a className="link-tile link-count" href={url} rel="noopener nofollow">
      {inner}
    </a>
  ) : (
    <div className="link-tile link-count">{inner}</div>
  );
}

export function DiscountCode({ title, code, note, url }: LinkContent<'code'>) {
  const t = useMessages().linkSite;
  const [copied, setCopied] = useState(false);
  return (
    <div className="link-tile link-code">
      <span>
        <strong>{title}</strong>
        {note && <small>{note}</small>}
      </span>
      <button
        type="button"
        data-counts
        aria-label={t.copyCode(code)}
        onClick={() =>
          navigator.clipboard.writeText(code).then(
            () => setCopied(true),
            () => {},
          )
        }
      >
        <code>{code}</code>
        <Icon name={copied ? 'ok' : 'copy'} size={17} />
      </button>
      <span className="vh" role="status">
        {copied && t.copied}
      </span>
      {url && (
        <a href={url} rel="noopener nofollow">
          {t.redeem}
          <Icon name="external" size={14} />
        </a>
      )}
    </div>
  );
}

/** Zeichen, die in einer vCard eine Bedeutung haben. */
const escape = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
export function ContactCard({ name, phone, email, address }: LinkContent<'contact'>) {
  const t = useMessages().linkSite;
  const save = () => {
    const card = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `N:${escape(name)};;;;`,
      `FN:${escape(name)}`,
      ...(phone ? [`TEL:${phone}`] : []),
      ...(email ? [`EMAIL:${email}`] : []),
      ...(address ? [`ADR:;;${escape(address)};;;;`] : []),
      `URL:${location.origin + location.pathname}`,
      'END:VCARD',
    ].join('\r\n');
    const href = URL.createObjectURL(new Blob([card], { type: 'text/vcard' }));
    const link = document.createElement('a');
    link.href = href;
    link.download = 'kontakt.vcf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  };
  return (
    <div className="link-tile link-contact">
      <strong>{name}</strong>
      {address && <small className="lines">{address}</small>}
      <span className="link-ways">
        {phone && (
          <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
            <Icon name="phone" size={18} />
            {t.call}
          </a>
        )}
        {email && (
          <a href={`mailto:${email}`}>
            <Icon name="inbox" size={18} />
            {t.write}
          </a>
        )}
        {address && (
          <a
            href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: address })}`}
            rel="noopener nofollow"
          >
            <Icon name="globe" size={18} />
            {t.route}
          </a>
        )}
        <button type="button" data-counts onClick={save}>
          <Icon name="download" size={18} />
          {t.saveContact}
        </button>
      </span>
    </div>
  );
}

export function ShareButton({ name, preview }: { name: string; preview?: boolean }) {
  const t = useMessages().linkSite;
  const [copied, setCopied] = useState(false);
  return (
    <>
      <button
        type="button"
        className="link-share"
        aria-label={t.share}
        onClick={async () => {
          if (preview) return;
          // Ohne Angaben zur Herkunft, sonst zählte jeder weitere Besuch zum selben Kanal.
          const url = location.origin + location.pathname;
          if (navigator.share) return void navigator.share({ title: name, url }).catch(() => {});
          await navigator.clipboard.writeText(url).then(
            () => setCopied(true),
            () => {},
          );
          setTimeout(() => setCopied(false), 2500);
        }}
      >
        <Icon name={copied ? 'ok' : 'share'} size={18} />
      </button>
      <span className="vh" role="status">
        {copied && t.linkCopied}
      </span>
    </>
  );
}

type RequestField = 'name' | 'email' | 'message';
/** Kontaktformular im Dialog. Die Anfrage geht ins Studio des Creators und per E-Mail an ihn. */
export function ContactForm({
  id,
  creator,
  title,
  note,
  ask_phone,
  no_message,
  items = [],
  preview,
}: LinkContent<'form'> & { id: string; creator: string; preview?: boolean }) {
  const messages = useMessages();
  const t = messages.linkSite;
  const field = useId();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [wrong, setWrong] = useState<RequestField[]>([]);
  const { run, pending, error } = useAction();

  async function send(form: HTMLFormElement) {
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const missing = (['name', 'email', 'message'] as const).filter((name) =>
      name === 'email' ? !EMAIL.test(text(name)) : name !== 'message' || !no_message ? !text(name) : false,
    );
    setWrong(missing);
    if (missing[0]) return form.querySelector<HTMLElement>(`[name=${missing[0]}]`)?.focus();
    await run('send', async () => {
      await api('POST', `/link-blocks/${id}/requests`, {
        name: text('name'),
        email: text('email'),
        ...(ask_phone && text('phone') && { phone: text('phone') }),
        ...(!no_message && { message: text('message') }),
        answers: items.map((_, i) => text(`answer-${i}`)),
        website: text('website'),
      } satisfies LinkRequestInput);
      setSent(true);
    });
  }
  const input = (
    name: string,
    label: string,
    more: React.InputHTMLAttributes<HTMLInputElement> = {},
    lines?: number,
  ) => {
    const problem = wrong.find((key) => key === name);
    const shared = {
      id: `${field}-${name}`,
      name,
      maxLength: more.maxLength ?? 120,
      'aria-invalid': Boolean(problem),
      'aria-describedby': problem && `${field}-${name}-error`,
    };
    return (
      <div className="field" key={name}>
        <label htmlFor={shared.id}>{label}</label>
        {lines ? <textarea {...shared} rows={lines} /> : <input {...more} {...shared} />}
        {problem && (
          <p className="err" id={`${field}-${name}-error`} role="alert">
            {t.formMissing[problem]}
          </p>
        )}
      </div>
    );
  };
  return (
    <>
      <button
        type="button"
        className="link-row"
        aria-haspopup="dialog"
        data-counts
        onClick={() => {
          if (preview) return;
          setSent(false);
          setOpen(true);
        }}
      >
        <span className="link-pic">
          <SocialIcon network="email" />
        </span>
        <span>
          <strong>{title}</strong>
          {note && <small>{note}</small>}
        </span>
        <Icon name="right" size={16} />
      </button>
      {open && (
        <Dialog title={sent ? t.formSent : title} onClose={() => setOpen(false)}>
          {sent ? (
            <>
              <p role="status">{t.formSentText(creator)}</p>
              <div className="actions">
                <button type="button" className="btn primary" autoFocus onClick={() => setOpen(false)}>
                  {t.close}
                </button>
              </div>
            </>
          ) : (
            <form
              className="stack"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void send(event.currentTarget);
              }}
            >
              {input('name', t.formName, { autoComplete: 'name', autoFocus: true })}
              {input('email', t.networks.email, {
                type: 'email',
                autoComplete: 'email',
                maxLength: 200,
              })}
              {ask_phone && input('phone', t.formPhone, { type: 'tel', autoComplete: 'tel', maxLength: 40 })}
              {items.map(({ question }, i) =>
                input(`answer-${i}`, t.formOptional(question), { maxLength: ANSWER_MAX }),
              )}
              {!no_message && input('message', t.formMessage, { maxLength: MESSAGE_MAX }, 5)}
              {/* Für Menschen unsichtbar; wer es ausfüllt, ist ein Programm. */}
              <input className="trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
              <p className="sub">{t.formPrivacy(creator)}</p>
              <p className="err" role="alert">
                {error}
              </p>
              <div className="actions">
                <button type="button" className="btn" onClick={() => setOpen(false)}>
                  {messages.area.cancel}
                </button>
                <button className="btn primary" aria-disabled={pending !== null}>
                  {t.formSend}
                </button>
              </div>
            </form>
          )}
        </Dialog>
      )}
    </>
  );
}
