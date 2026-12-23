'use client';
import { REASON_MAX } from '@aera/core/moderation';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/money';
import { postDate, postTime } from '@/lib/post-time';
import type { SupportAccount, SupportSession, User } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { useAction } from '../use-action';
import { AdminShell } from './shell';

/** Öffnet die Support-Ansicht. Ohne Grund geht es nicht, er steht danach im Protokoll (A-7). */
export function SupportForm({ user, account: given }: { user: User; account: string }) {
  const t = useMessages().admin;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [account, setAccount] = useState(given);
  const [reason, setReason] = useState('');
  const [wrong, setWrong] = useState<'missing' | 'unknown' | 'reason' | null>(null);
  return (
    <AdminShell user={user} view="support">
      <form
        className="panel support-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const lacks = !account.trim() ? 'missing' : !reason.trim() ? 'reason' : null;
          setWrong(lacks);
          if (lacks) {
            form.querySelector<HTMLElement>(lacks === 'reason' ? 'textarea' : 'input')?.focus();
            return;
          }
          void run('open', async () => {
            try {
              const { id } = await api<SupportSession>('POST', '/admin/support-sessions', {
                account,
                reason,
              });
              router.push(`/admin/support/${id}`);
            } catch (err) {
              if (!(err instanceof ApiError && err.status === 422)) throw err;
              setWrong('unknown');
              form.querySelector('input')?.focus();
            }
          });
        }}
      >
        <div className="inner">
          <p>{t.supportText}</p>
          <div className="field">
            <label htmlFor="account">{t.accountField}</label>
            <input
              id="account"
              value={account}
              maxLength={320}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              onChange={({ target }) => {
                setAccount(target.value);
                setWrong(null);
              }}
              aria-invalid={wrong === 'missing' || wrong === 'unknown'}
              aria-describedby="account-error"
            />
            <p className="err" id="account-error" role="alert">
              {wrong === 'missing' && t.accountMissing}
              {wrong === 'unknown' && t.accountUnknown}
            </p>
          </div>
          <div className="field">
            <label htmlFor="why">{t.why}</label>
            <textarea
              id="why"
              rows={3}
              maxLength={REASON_MAX}
              value={reason}
              onChange={({ target }) => {
                setReason(target.value);
                setWrong(null);
              }}
              aria-invalid={wrong === 'reason'}
              aria-describedby="why-hint why-error"
            />
            <p className="sub" id="why-hint">
              {t.whyHint}
            </p>
            <p className="err" id="why-error" role="alert">
              {wrong === 'reason' ? t.whyMissing : error}
            </p>
          </div>
          <div className="actions start">
            <button className="btn primary" aria-disabled={pending !== null}>
              {t.openAccount}
            </button>
          </div>
        </div>
      </form>
    </AdminShell>
  );
}

const label = (texts: Record<string, string>, key: string) => texts[key] ?? key;

/** Zeigt ein Konto. Hier gibt es absichtlich nichts, womit sich etwas ändern lässt. */
export function SupportView({ user, account }: { user: User; account: SupportAccount }) {
  const t = useMessages().admin;
  const locale = useLocale();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const { session, user: subject, creator, subscriptions, payments, emails } = account;
  const { expires_at } = session;
  const date = (at: string) => postDate(at, user.time_zone, locale);
  const time = (at: string) => postTime(at, user.time_zone, locale);

  // Nach Ablauf soll auf einem offenen Bildschirm nichts stehen bleiben.
  useEffect(() => {
    const timer = setTimeout(() => router.refresh(), Math.max(0, Date.parse(expires_at) - Date.now()) + 1000);
    return () => clearTimeout(timer);
  }, [expires_at, router]);

  return (
    <AdminShell user={user} view="support" title={subject.display_name ?? subject.email}>
      <div className="support-bar">
        <p role="status">{t.readOnly(time(expires_at))}</p>
        <button
          type="button"
          className="btn small"
          aria-disabled={pending !== null}
          onClick={() =>
            run('close', async () => {
              await api('DELETE', `/admin/support-sessions/${session.id}`);
              router.replace('/admin/support');
            })
          }
        >
          {t.closeView}
        </button>
      </div>
      <p className="err" role="alert">
        {error}
      </p>
      <div className="overview">
        <div className="case">
          <section className="panel">
            <header>
              <h2>{t.payments}</h2>
            </header>
            {payments.length ? (
              <ul className="entries">
                {payments.map((payment) => (
                  <li key={payment.id}>
                    <div>
                      <strong>{payment.label}</strong>
                      <small>
                        {payment.creator && `${t.by(payment.creator.name)}, `}
                        {payment.paid_at && `${time(payment.paid_at)}, `}
                        {label(t.paymentStatus, payment.status)}
                      </small>
                      {payment.receipt_number && <small>{t.receipt(payment.receipt_number)}</small>}
                    </div>
                    <span className="who">
                      {formatPrice(payment.amount.amount_minor, payment.amount.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="nothing">{t.noPayments}</p>
            )}
          </section>
          <section className="panel">
            <header>
              <h2>{t.memberships}</h2>
            </header>
            {subscriptions.length ? (
              <ul className="entries">
                {subscriptions.map(({ id, tier, creator, status, price, ...row }) => (
                  <li key={id}>
                    <div>
                      <strong>{tier.name}</strong>
                      <small>
                        {t.by(creator.name)}, {label(t.subscriptionStatus, status)}
                        {row.current_period_end &&
                          status === 'active' &&
                          `, ${(row.cancel_at_period_end ? t.until : t.renews)(date(row.current_period_end))}`}
                      </small>
                    </div>
                    <span className="who">{formatPrice(price.amount_minor, price.currency)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="nothing">{t.noMemberships}</p>
            )}
          </section>
          <section className="panel">
            <header>
              <h2>{t.emails}</h2>
              <p className="sub">{t.emailsHint}</p>
            </header>
            {account.email_suppressed && <p className="notice in-panel">{t.suppressed}</p>}
            {emails.length ? (
              <ul className="entries">
                {emails.map((mail) => (
                  <li key={mail.id}>
                    <div>
                      <strong>{label(t.emailKinds, mail.kind)}</strong>
                      <small>{time(mail.created_at)}</small>
                    </div>
                    <span
                      className={
                        ['bounced', 'complained', 'failed'].includes(mail.status) ? 'tag warn' : 'tag calm'
                      }
                    >
                      {label(t.emailStatus, mail.status)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="nothing">{t.noEmails}</p>
            )}
          </section>
        </div>
        <div className="case">
          <section className="panel">
            <header>
              <h2>{t.accountTitle}</h2>
              <p className="sub">{label(t.accountStatus, account.account_status)}</p>
            </header>
            <dl className="inner about">
              <dt>{t.email}</dt>
              <dd>
                {subject.email}
                {account.is_guest && ` (${t.guest})`}
              </dd>
              <dt>{t.since}</dt>
              <dd>{date(account.created_at)}</dd>
              <dt>{t.lastSeen}</dt>
              <dd>{account.last_seen_at ? time(account.last_seen_at) : t.never}</dd>
              <dt>{t.factor}</dt>
              <dd>{subject.mfa_methods.map((key) => t.factors[key]).join(', ') || t.factors.none}</dd>
            </dl>
          </section>
          {creator && (
            <section className="panel">
              <header>
                <h2>{t.page}</h2>
                <p className="sub">{t.pageStatus[creator.status]}</p>
              </header>
              <div className="inner">
                <p>
                  {creator.name} ({creator.handle})
                </p>
                <div className="actions start">
                  <a className="btn small" href={`/admin/creator/${creator.id}`}>
                    {t.toCreator}
                  </a>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
