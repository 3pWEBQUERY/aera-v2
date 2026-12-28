'use client';
import { DOMAINS_MAX, hostname, relativeDnsName } from '@aera/core/domain';
import { useEffect, useId, useState } from 'react';
import { api } from '@/lib/api';
import { hostOf } from '@/lib/images';
import type { namecheapLink } from '@/lib/namecheap';
import type { Domain, Page } from '@/lib/types';
import { useArea } from '../area/area';
import { Confirm } from '../area/sheet';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import styles from './domain-hero.module.css';
import { Shell } from './shell';

/** So oft schaut die Seite nach, solange etwas in Arbeit ist. Der Server prüft jede Minute. */
const REFRESH = 15_000;
const TONES = { pending_dns: 'warn', issuing_certificate: 'plan', active: 'ok', failed: 'warn' } as const;

type NamecheapLink = ReturnType<typeof namecheapLink>;

function DomainHero({ link, compact }: { link: NamecheapLink; compact: boolean }) {
  const { domains } = useMessages().studio;
  const { data } = useArea();
  const t = domains.recommendation;
  return (
    <section className={styles.hero} aria-labelledby="domain-title" data-compact={compact || undefined}>
      <div className={styles.copy}>
        <span className={styles.eyebrow}>
          <Icon name="star" size={16} />
          {t.label}
        </span>
        <h2 id="domain-title">{t.title}</h2>
        {!compact && <p>{t.text}</p>}
        <div className={styles.actions}>
          <a
            className="btn primary"
            href={link.href}
            target="_blank"
            rel={link.sponsored ? 'sponsored noopener noreferrer' : 'noopener noreferrer'}
          >
            {t.search}
            <Icon name="external" size={18} />
          </a>
          <a href="/hilfe/artikel/eigene-domain" target="_blank" rel="noopener">
            {domains.guide}
          </a>
        </div>
        {link.sponsored && <small>{t.disclosure}</small>}
      </div>
      <div className={styles.art} aria-hidden="true">
        <div className={styles.address}>
          <Icon name="globe" size={28} />
          <span>{data.creator.handle}</span>
          <strong>.com</strong>
          <svg
            className={styles.pointer}
            viewBox="0 0 48 52"
            fill="#191824"
            stroke="white"
            strokeWidth="3"
            strokeLinejoin="round"
          >
            <path d="M5 4 43 25 26 28 20 46Z" />
          </svg>
        </div>
      </div>
    </section>
  );
}

function DomainPanel({
  domain,
  onChange,
  onDelete,
}: {
  domain: Domain;
  onChange: (domain: Domain) => void;
  onDelete?: () => void;
}) {
  const { area, studio } = useMessages();
  const t = studio.domains;
  const { say } = useArea();
  const { run, pending, error } = useAction();
  const { status, failure_reason: problem } = domain;
  const [relative, setRelative] = useState(false);
  const waiting = status === 'pending_dns' || status === 'failed';
  const copy = (value: string) =>
    navigator.clipboard.writeText(value).then(
      () => say(area.copied),
      () => say(area.copyFailed(value)),
    );
  return (
    <section className="panel" aria-label={domain.hostname}>
      <header className="between">
        <h2>{domain.hostname}</h2>
        <span className={`tag ${TONES[status]}`}>{t.status[status]}</span>
      </header>
      <div className="inner stack">
        <p>{status === 'active' ? (domain.is_primary ? t.primary : t.secondary) : t.next[status]}</p>
        {problem && <p className="note">{t.problems[problem]}</p>}
        {(waiting || (status === 'active' && problem)) && (
          <>
            <label className="row">
              <input
                type="checkbox"
                checked={relative}
                onChange={(event) => setRelative(event.target.checked)}
              />
              {t.namecheap}
            </label>
            <table className="dns">
              <caption className="vh">{t.records}</caption>
              <thead>
                <tr>
                  <th scope="col">{t.type}</th>
                  <th scope="col">{relative ? 'Host' : t.name}</th>
                  <th scope="col">{t.value}</th>
                </tr>
              </thead>
              <tbody>
                {domain.dns_records.map(({ type, name, value }) => (
                  <tr key={type + value}>
                    <td data-label={t.type}>{type}</td>
                    {[
                      [relative ? 'Host' : t.name, relative ? relativeDnsName(name) : name],
                      [t.value, value],
                    ].map(([label, text]) => (
                      <td key={label} data-label={label}>
                        <span className="copyable">
                          <code>{text}</code>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={t.copy(type, label!)}
                            onClick={() => void copy(text!)}
                          >
                            <Icon name="copy" size={16} />
                          </button>
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="sub">
              {relative ? t.namecheapHint : t.recordsHint}{' '}
              <a href="/hilfe/artikel/eigene-domain" target="_blank" rel="noopener">
                {t.guide}
              </a>
            </p>
          </>
        )}
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions">
          {onDelete && (
            <button type="button" className="btn quiet start" onClick={onDelete}>
              {t.remove}
            </button>
          )}
          {status !== 'active' || problem ? (
            <button
              type="button"
              className="btn"
              aria-disabled={pending !== null}
              onClick={() =>
                void run('check', async () => {
                  const next = await api<Domain>('POST', `/domains/${domain.id}/check`);
                  onChange(next);
                  say(t.checked(t.status[next.status]));
                })
              }
            >
              {pending ? t.checking : t.check}
            </button>
          ) : (
            <a className="btn" href={`https://${domain.hostname}`}>
              {studio.openPage}
              <Icon name="external" size={16} />
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

/** Eigene Domain der Creator-Seite (S-2). */
export function Domains({ first, namecheap }: { first: Domain[]; namecheap: NamecheapLink }) {
  const { studio } = useMessages();
  const t = studio.domains;
  const { data, say } = useArea();
  const { user, creator } = data;
  const id = useId();
  const [domains, setDomains] = useState(first);
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState(false);
  const [removing, setRemoving] = useState<Domain | null>(null);
  const { run, pending, error } = useAction();

  const busy = domains.some((d) => d.status === 'pending_dns' || d.status === 'issuing_certificate');
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible')
        void api<Page<Domain>>('GET', '/domains')
          .then(({ items }) => setDomains(items))
          .catch(() => {});
    }, REFRESH);
    return () => clearInterval(timer);
  }, [busy]);

  return (
    <Shell view="domain">
      <DomainHero link={namecheap} compact={domains.length > 0} />
      {!user.mfa_verified ? (
        <section className="panel" aria-label={t.add}>
          <div className="nothing">
            <p>{user.mfa_enabled ? t.confirm : t.factor}</p>
            <a
              className="btn"
              href={
                user.mfa_enabled
                  ? '/anmelden/bestaetigen?vorab=1&weiter=%2Fstudio%2Fdomain'
                  : '/konto/sicherheit'
              }
            >
              {user.mfa_enabled ? t.confirmAction : t.factorAction}
            </a>
          </div>
        </section>
      ) : (
        domains.length < DOMAINS_MAX && (
          <section className="panel" aria-labelledby={`${id}-title`}>
            <header>
              <h2 id={`${id}-title`}>{t.add}</h2>
              <p className="sub">{t.addText(hostOf(creator.url))}</p>
            </header>
            <form
              className="inner add-domain"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                const host = hostname(text);
                setWrong(!host);
                if (!host) return document.getElementById(`${id}-host`)?.focus();
                void run('add', async () => {
                  const domain = await api<Domain>('POST', '/domains', { hostname: host });
                  setDomains([domain, ...domains]);
                  setText('');
                });
              }}
            >
              <div className="field">
                <label htmlFor={`${id}-host`}>{t.host}</label>
                <input
                  id={`${id}-host`}
                  inputMode="url"
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="deinname.ch"
                  value={text}
                  aria-invalid={wrong}
                  aria-describedby={`${id}-error`}
                  onChange={({ target }) => {
                    setWrong(false);
                    setText(target.value);
                  }}
                />
              </div>
              <button className="btn primary" aria-disabled={pending !== null}>
                {t.addAction}
              </button>
              <p className="err" id={`${id}-error`} role="alert">
                {wrong ? t.hostWrong : !removing && error}
              </p>
            </form>
          </section>
        )
      )}
      {domains.map((domain) => (
        <DomainPanel
          key={domain.id}
          domain={domain}
          onChange={(next) => setDomains((list) => list.map((d) => (d.id === next.id ? next : d)))}
          onDelete={user.mfa_verified ? () => setRemoving(domain) : undefined}
        />
      ))}
      {removing && (
        <Confirm
          title={t.removeTitle(removing.hostname)}
          text={removing.status === 'active' ? t.removeText : t.removeWaiting}
          action={t.remove}
          pending={pending !== null}
          onClose={() => setRemoving(null)}
          onConfirm={() =>
            void run('remove', async () => {
              try {
                await api('DELETE', `/domains/${removing.id}`);
                const { items } = await api<Page<Domain>>('GET', '/domains');
                setDomains(items);
                say(t.removed);
              } finally {
                setRemoving(null);
              }
            })
          }
        />
      )}
    </Shell>
  );
}
