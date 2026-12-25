'use client';
import { REASON_MAX } from '@aera/core/moderation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { postDate, postTime } from '@/lib/post-time';
import type { AdminUserDetail, User } from '@/lib/types';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { Toggle } from '../studio/toggle';
import { useAction } from '../use-action';
import { AccountFace, AccountTags } from './accounts';
import { ActionList } from './actions';
import { AdminShell } from './shell';

/** Meldet, was geschehen ist, und lädt den neuen Stand. */
type Done = (text: string) => void;

/** Ein Konto ansehen und verwalten (A-12). */
export function AccountDetail({ user, detail }: { user: User; detail: AdminUserDetail }) {
  const { admin, accounts: t } = useMessages();
  const locale = useLocale();
  const router = useRouter();
  const [note, setNote] = useState('');
  const { user: account, actions } = detail;
  const { creator } = account;
  const date = (at: string) => postDate(at, user.time_zone, locale);
  const done: Done = (text) => {
    setNote(text);
    router.refresh();
  };
  return (
    <AdminShell user={user} view="accounts" title={account.display_name ?? account.email}>
      <Link className="btn quiet back" href="/admin/konten">
        <Icon name="back" size={16} />
        {admin.accounts}
      </Link>
      <p role="status" className={note ? 'notice good stay' : 'vh'}>
        {note}
      </p>
      <div className="account-detail">
        <div className="case">
          <section className="panel">
            <header className="with-tag">
              <div className="account-head">
                <AccountFace account={account} />
                <h2>{admin.accountTitle}</h2>
              </div>
              <AccountTags account={account} />
            </header>
            <dl className="inner account-summary">
              <div>
                <dt>{admin.email}</dt>
                <dd>
                  {account.email}
                  {!account.email_verified && `, ${t.unverified}`}
                </dd>
              </div>
              <div>
                <dt>{t.kind}</dt>
                <dd>
                  {creator ? (
                    <Link href={`/admin/creator/${creator.id}`}>
                      {t.pageOf(creator.handle)}, {admin.pageStatus[creator.status]}
                    </Link>
                  ) : account.is_guest ? (
                    t.guest
                  ) : (
                    t.member
                  )}
                </dd>
              </div>
              <div>
                <dt>{admin.since}</dt>
                <dd>{date(account.created_at)}</dd>
              </div>
              <div>
                <dt>{admin.lastSeen}</dt>
                <dd>
                  {account.last_seen_at
                    ? postTime(account.last_seen_at, user.time_zone, locale)
                    : admin.never}
                </dd>
              </div>
              <div>
                <dt>{admin.factor}</dt>
                <dd>{detail.mfa_enabled ? t.factorOn : admin.factors.none}</dd>
              </div>
              <div>
                <dt>{t.bought}</dt>
                <dd>{t.counts(detail.memberships, detail.orders)}</dd>
              </div>
              {detail.country && (
                <div>
                  <dt>{admin.country}</dt>
                  <dd>{detail.country}</dd>
                </div>
              )}
            </dl>
          </section>
          <Edit detail={detail} onDone={done} />
        </div>
        <div className="case">
          <Rights detail={detail} onDone={done} />
          <Access detail={detail} onDone={done} />
          {!detail.own && <Removal detail={detail} date={date} onDone={done} />}
          {actions.length > 0 && (
            <section className="panel">
              <header>
                <h2>{admin.history}</h2>
              </header>
              <ActionList items={actions} user={user} />
            </section>
          )}
          <Link className="btn" href={`/admin/support?konto=${encodeURIComponent(account.email)}`}>
            {admin.openSupport}
          </Link>
        </div>
      </div>
    </AdminShell>
  );
}

const draftOf = ({ user, locale, birth_date }: AdminUserDetail) => ({
  email: user.email,
  display_name: user.display_name ?? '',
  locale,
  birth_date: birth_date ?? '',
});

function Edit({ detail, onDone }: { detail: AdminUserDetail; onDone: Done }) {
  const { admin, accounts: t } = useMessages();
  const { run, pending, error } = useAction();
  const [draft, setDraft] = useState(() => draftOf(detail));
  const [wrong, setWrong] = useState<Record<string, string>>({});
  const staff = detail.user.role !== null;
  const set = (key: keyof typeof draft) => ({
    id: `account-${key}`,
    value: draft[key],
    onChange: ({ target }: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      setDraft({ ...draft, [key]: target.value });
      setWrong({});
    },
  });
  return (
    <form
      className="panel"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const reject = (fields: Record<string, string>) => {
          setWrong(fields);
          form.querySelector<HTMLElement>(`#account-${Object.keys(fields)[0]}`)?.focus();
        };
        const input = form.querySelector<HTMLInputElement>('#account-email')!;
        if (!draft.email.trim() || !input.validity.valid) return reject({ email: 'invalid' });
        const before = draftOf(detail);
        const changed = Object.entries(draft).filter(
          ([key, value]) => value.trim() !== before[key as keyof typeof before],
        );
        if (!changed.length) return onDone(t.saved);
        void run('save', async () => {
          try {
            // Leer heisst: ohne Angabe.
            const body = Object.fromEntries(changed.map(([key, value]) => [key, value.trim() || null]));
            const saved = await api<AdminUserDetail>('PATCH', `/admin/users/${detail.user.id}`, body);
            setDraft(draftOf(saved));
            onDone(t.saved);
          } catch (err) {
            if (!(err instanceof ApiError && Object.keys(err.fields).length)) throw err;
            reject(err.fields);
          }
        });
      }}
    >
      <header>
        <h2>{t.edit}</h2>
      </header>
      <div className="inner">
        <div className="field">
          <label htmlFor="account-email">{admin.email}</label>
          <input
            type="email"
            maxLength={254}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            readOnly={staff}
            aria-invalid={Boolean(wrong.email)}
            aria-describedby="account-email-hint account-email-error"
            {...set('email')}
          />
          <p className="sub" id="account-email-hint">
            {staff ? t.emailStaff : t.emailHint}
          </p>
          <p className="err" id="account-email-error" role="alert">
            {wrong.email && t.emailWrong}
          </p>
        </div>
        <div className="field">
          <label htmlFor="account-display_name">{t.name}</label>
          <input maxLength={80} autoComplete="off" {...set('display_name')} />
        </div>
        <div className="two-fields">
          <div className="field">
            <label htmlFor="account-locale">{t.language}</label>
            <select {...set('locale')}>
              <option value="de">{t.languages.de}</option>
              <option value="en">{t.languages.en}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="account-birth_date">{t.birthDate}</label>
            <input
              type="date"
              readOnly={detail.birth_date_locked}
              aria-invalid={Boolean(wrong.birth_date)}
              aria-describedby="account-birth-hint account-birth-error"
              {...set('birth_date')}
            />
            <p className="sub" id="account-birth-hint">
              {detail.birth_date_locked && t.birthLocked}
            </p>
            <p className="err" id="account-birth-error" role="alert">
              {wrong.birth_date && t.birthWrong}
            </p>
          </div>
        </div>
        <p className="err" role="alert">
          {error}
        </p>
        <div className="actions start">
          <button className="btn primary" aria-disabled={pending !== null}>
            {admin.save}
          </button>
        </div>
      </div>
    </form>
  );
}

const ROLES = ['none', 'moderator', 'admin'] as const;

function Rights({ detail, onDone }: { detail: AdminUserDetail; onDone: Done }) {
  const { accounts: t } = useMessages();
  const { run, pending, error } = useAction();
  const { user: account, own } = detail;
  const [role, setRole] = useState<(typeof ROLES)[number]>(account.role ?? 'none');
  const ready =
    account.status === 'active' && !account.is_guest && account.email_verified && !account.deletion;
  return (
    <form
      className="panel"
      onSubmit={(event) => {
        event.preventDefault();
        void run('role', async () => {
          await api('PUT', `/admin/users/${account.id}/role`, { role: role === 'none' ? null : role });
          onDone(t.roleSaved[role]);
        });
      }}
    >
      <header>
        <h2>{t.rights}</h2>
      </header>
      <div className="inner">
        {own ? (
          <p>{t.ownRights}</p>
        ) : !ready && !account.role ? (
          <p>{t.notReady}</p>
        ) : (
          <>
            <fieldset aria-describedby="role-hint">
              <legend className="vh">{t.rights}</legend>
              <div className="radios">
                {ROLES.map((key) => (
                  <label key={key}>
                    <input type="radio" name="role" checked={role === key} onChange={() => setRole(key)} />
                    <span>
                      <strong>{t.roles[key][0]}</strong>
                      <small>{t.roles[key][1]}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="sub" id="role-hint">
              {t.rightsHint}
            </p>
            <p className="err" role="alert">
              {error}
            </p>
            <div className="actions start">
              <button className="btn primary" aria-disabled={pending !== null}>
                {t.saveRights}
              </button>
            </div>
          </>
        )}
      </div>
    </form>
  );
}

/** Sperren, freischalten und überall abmelden. */
function Access({ detail, onDone }: { detail: AdminUserDetail; onDone: Done }) {
  const { admin, accounts: t } = useMessages();
  const { run, pending, error } = useAction();
  const [asking, setAsking] = useState(false);
  const [includePage, setIncludePage] = useState(true);
  const { user: account, own, sessions } = detail;
  const suspended = account.status === 'suspended';
  const page = account.creator?.status;
  const path = `/admin/users/${account.id}`;
  return (
    <section className="panel">
      <header>
        <h2>{t.access}</h2>
        <p className="sub">{suspended ? t.suspendedNow : t.sessions(sessions)}</p>
      </header>
      <div className="inner">
        {account.role && !own && <p>{t.staffFirst}</p>}
        <p className="err" role="alert">
          {!asking && error}
        </p>
        <div className="actions start">
          {!own && !account.role && (
            <button
              type="button"
              className={suspended ? 'btn primary' : 'btn'}
              onClick={() => setAsking(true)}
            >
              {suspended ? t.release : t.suspend}
            </button>
          )}
          {!suspended && (
            <button
              type="button"
              className="btn"
              aria-disabled={pending !== null}
              onClick={() =>
                run('sign-out', async () => {
                  await api('POST', `${path}/sign-out`);
                  onDone(t.signedOut);
                })
              }
            >
              {own ? t.signOutOthers : t.signOut}
            </button>
          )}
        </div>
      </div>
      {asking && (
        <ReasonDialog
          title={suspended ? t.releaseTitle : t.suspendTitle}
          hint={admin.reasonHint}
          action={suspended ? t.release : t.suspend}
          danger={!suspended}
          pending={pending !== null}
          error={error}
          onClose={() => setAsking(false)}
          onSend={(reason) =>
            run('access', async () => {
              if (suspended) {
                const include_page = page === 'suspended' && includePage;
                await api('POST', `${path}/unsuspend`, { reason, include_page });
              } else await api('POST', `${path}/suspend`, { reason });
              setAsking(false);
              onDone(suspended ? t.released : t.suspended);
            })
          }
        >
          <p>{suspended ? t.releaseText : page === 'published' ? t.suspendPageText : t.suspendText}</p>
          {suspended && page === 'suspended' && (
            <Toggle
              title={t.releasePage}
              text={t.releasePageText}
              checked={includePage}
              onChange={setIncludePage}
            />
          )}
        </ReasonDialog>
      )}
    </section>
  );
}

function Removal({
  detail: { user: account, memberships },
  date,
  onDone,
}: {
  detail: AdminUserDetail;
  date: (at: string) => string;
  onDone: Done;
}) {
  const { accounts: t } = useMessages();
  const { run, pending, error } = useAction();
  const [asking, setAsking] = useState(false);
  const [when, setWhen] = useState<'later' | 'now'>('later');
  const { deletion, creator } = account;
  const path = `/admin/users/${account.id}/deletion`;
  if (account.role) return null;
  return (
    <section className="panel">
      <header>
        <h2>{t.remove}</h2>
      </header>
      <div className="inner">
        <p>
          {deletion
            ? (deletion.by_staff ? t.planned : t.plannedByUser)(date(deletion.execute_at))
            : t.removeText}
        </p>
        <p className="err" role="alert">
          {!asking && error}
        </p>
        <div className="actions start">
          <button
            type="button"
            className={deletion ? 'btn' : 'btn danger'}
            aria-disabled={pending !== null}
            onClick={() =>
              deletion
                ? run('keep', async () => {
                    await api('DELETE', path);
                    onDone(t.kept);
                  })
                : setAsking(true)
            }
          >
            {deletion ? t.keep : t.removeStart}
          </button>
        </div>
      </div>
      {asking && (
        <ReasonDialog
          title={t.removeTitle}
          hint={t.logOnly}
          action={t.removeAction}
          danger
          pending={pending !== null}
          error={error}
          onClose={() => setAsking(false)}
          onSend={(reason) =>
            run('remove', async () => {
              await api('POST', path, { reason, when });
              setAsking(false);
              onDone(t.removed);
            })
          }
        >
          <p>{t.removeWarning}</p>
          {creator && <p>{t.removePage}</p>}
          {memberships > 0 && <p>{t.removeMemberships}</p>}
          <fieldset>
            <legend>{t.when}</legend>
            <div className="radios">
              {(['later', 'now'] as const).map((key) => (
                <label key={key}>
                  <input type="radio" name="when" checked={when === key} onChange={() => setWhen(key)} />
                  {t.whenOptions[key]}
                </label>
              ))}
            </div>
          </fieldset>
        </ReasonDialog>
      )}
    </section>
  );
}

/** Rückfrage mit Pflichtfeld für den Grund. */
function ReasonDialog({
  title,
  hint,
  action,
  danger,
  pending,
  error,
  children,
  onSend,
  onClose,
}: {
  title: string;
  hint: string;
  action: string;
  danger: boolean;
  pending: boolean;
  error: string;
  children: React.ReactNode;
  onSend: (reason: string) => void;
  onClose: () => void;
}) {
  const t = useMessages().admin;
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setMissing(!reason.trim());
          if (!reason.trim()) return event.currentTarget.querySelector('textarea')?.focus();
          onSend(reason);
        }}
      >
        {children}
        <div className="field">
          <label htmlFor="account-reason">{t.reason}</label>
          <textarea
            id="account-reason"
            rows={3}
            maxLength={REASON_MAX}
            value={reason}
            onChange={({ target }) => {
              setReason(target.value);
              setMissing(false);
            }}
            aria-invalid={missing}
            aria-describedby="account-reason-hint account-reason-error"
          />
          <p className="sub" id="account-reason-hint">
            {hint}
          </p>
          <p className="err" id="account-reason-error" role="alert">
            {missing ? t.missingReason : error}
          </p>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button className={danger ? 'btn danger' : 'btn primary'} aria-disabled={pending}>
            {action}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
