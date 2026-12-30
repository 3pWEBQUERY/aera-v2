'use client';
import { REASON_MAX } from '@aera/core/moderation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { postDate, postTime } from '@/lib/post-time';
import type { AdminCreatorDetail, User } from '@/lib/types';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { ActionList } from './actions';
import { CreatorFace, CreatorTag, moneyList } from './creators';
import { AdminShell } from './shell';

/** Alles für die Sichtung einer Seite vor der ersten Auszahlung (A-1). */
export function CreatorDetail({ user, detail }: { user: User; detail: AdminCreatorDetail }) {
  const t = useMessages().admin;
  const locale = useLocale();
  const { creator, counts, posts, actions } = detail;
  const missing = creator.identity_status === 'requirements_due' && detail.requirements_due;
  return (
    <AdminShell user={user} view="creators" title={creator.name}>
      <Link className="btn quiet back" href="/admin/creator">
        <Icon name="back" size={16} />
        {t.creators}
      </Link>
      <div className="overview">
        <div className="case">
          <section className="panel">
            <header className="review-detail">
              <CreatorFace creator={creator} />
              <div>
                <h2>{t.page}</h2>
                <p className="sub">
                  @{creator.handle}, {t.pageStatus[creator.status]}
                </p>
              </div>
            </header>
            <div className="inner">
              <p className="reported">{detail.bio ?? t.noBio}</p>
              {creator.status === 'published' && (
                <div className="actions start">
                  <a className="btn small" href={detail.url} target="_blank" rel="noopener">
                    <Icon name="external" size={16} />
                    {t.visitPage}
                  </a>
                </div>
              )}
            </div>
            <dl className="inner about">
              <dt>{t.online}</dt>
              <dd>{detail.published_at ? postDate(detail.published_at, user.time_zone, locale) : t.never}</dd>
              <dt>{t.published}</dt>
              <dd>{t.counts(counts.posts, counts.tiers, counts.products)}</dd>
              <dt>{t.openReports}</dt>
              <dd>{counts.open_reports}</dd>
            </dl>
          </section>
          {posts.length > 0 && (
            <section className="panel">
              <header>
                <h2>{t.latestPosts}</h2>
              </header>
              <ul className="entries">
                {posts.map((post) => (
                  <li key={post.id}>
                    <div>
                      <a href={post.url} target="_blank" rel="noopener">
                        {post.title}
                      </a>
                    </div>
                    {post.published_at && (
                      <small className="who">{postDate(post.published_at, user.time_zone, locale)}</small>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <div className="case">
          <section className="panel">
            <header className="with-tag">
              <h2>{t.reviewTitle}</h2>
              <CreatorTag creator={creator} />
            </header>
            <div className="inner">
              <p>{t.reviewText}</p>
              {detail.reviewed_at && (
                <p className="sub">
                  {t.reviewed(
                    detail.reviewed_by_name ?? t.system,
                    postTime(detail.reviewed_at, user.time_zone, locale),
                  )}
                </p>
              )}
              {detail.review_reason && <p className="reported">{detail.review_reason}</p>}
              <Decide detail={detail} admin={user.roles.includes('admin')} />
            </div>
          </section>
          <section className="panel">
            <header>
              <h2>{t.payout}</h2>
              {creator.payouts_held && <p className="sub">{t.held}</p>}
            </header>
            <dl className="inner about">
              <dt>{t.person}</dt>
              <dd>
                {t.identity[creator.identity_status]}
                {missing ? `, ${t.missing(missing)}` : ''}
                {detail.verified_at && `, ${postDate(detail.verified_at, user.time_zone, locale)}`}
              </dd>
              {detail.country && (
                <>
                  <dt>{t.country}</dt>
                  <dd>{detail.country}</dd>
                </>
              )}
              {creator.is_minor && (
                <>
                  <dt>{t.guardian}</dt>
                  <dd>{t.guardianStatus[detail.guardian_consent_status]}</dd>
                </>
              )}
              <dt>{t.money}</dt>
              <dd>{creator.waiting.length ? moneyList(creator.waiting) : t.nothing}</dd>
              {detail.sent_transfers && (
                <>
                  <dt>{t.sentTransfers}</dt>
                  <dd>{detail.sent_transfers.length ? moneyList(detail.sent_transfers) : t.nothing}</dd>
                </>
              )}
            </dl>
          </section>
          {actions.length > 0 && (
            <section className="panel">
              <header>
                <h2>{t.history}</h2>
              </header>
              <ActionList items={actions} user={user} />
            </section>
          )}
          {user.roles.includes('admin') && (
            <>
              <Link className="btn" href={`/admin/pilot?creator=${creator.id}`} prefetch={false}>
                {t.pilot}
              </Link>
              <Link className="btn" href={`/admin/support?konto=${creator.handle}`}>
                {t.openSupport}
              </Link>
              <Link className="btn" href={`/admin/plattform/gebuehren?creator=${creator.id}`}>
                {t.feeException}
              </Link>
            </>
          )}
        </div>
      </div>
    </AdminShell>
  );
}

function Decide({ detail, admin }: { detail: AdminCreatorDetail; admin: boolean }) {
  const t = useMessages().admin;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [rejecting, setRejecting] = useState(false);
  const { creator, own, published_at } = detail;
  if (own && !admin) return <p className="notice">{t.ownPage}</p>;
  if (!published_at) return <p className="notice">{t.neverOnline}</p>;
  const decide = (decision: string, reason?: string) =>
    run(decision, async () => {
      await api('POST', `/admin/creators/${creator.id}/review`, { decision, reason });
      setRejecting(false);
      router.refresh();
    });
  const approved = creator.review_status === 'approved';
  if (own && approved) return null;
  return (
    <>
      <p className="err" role="alert">
        {!rejecting && error}
      </p>
      <div className="actions start">
        {!approved && (
          <button
            type="button"
            className="btn primary"
            aria-disabled={pending !== null}
            onClick={() => decide('approved')}
          >
            {t.approve}
          </button>
        )}
        {!own && creator.review_status !== 'rejected' && (
          <button type="button" className="btn" onClick={() => setRejecting(true)}>
            {approved ? t.rejectInstead : t.reject}
          </button>
        )}
      </div>
      {rejecting && (
        <Reject
          pending={pending !== null}
          error={error}
          onSend={(reason) => decide('rejected', reason)}
          onClose={() => setRejecting(false)}
        />
      )}
    </>
  );
}

function Reject({
  pending,
  error,
  onSend,
  onClose,
}: {
  pending: boolean;
  error: string;
  onSend: (reason: string) => void;
  onClose: () => void;
}) {
  const t = useMessages().admin;
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  return (
    <Dialog title={t.rejectTitle} onClose={onClose}>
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
        <p>{t.rejectText}</p>
        <div className="field">
          <label htmlFor="reject-reason">{t.reason}</label>
          <textarea
            id="reject-reason"
            rows={4}
            maxLength={REASON_MAX}
            value={reason}
            onChange={({ target }) => {
              setReason(target.value);
              setMissing(false);
            }}
            aria-invalid={missing}
            aria-describedby="reject-hint reject-error"
          />
          <p className="sub" id="reject-hint">
            {t.reasonHint}
          </p>
          <p className="err" id="reject-error" role="alert">
            {missing ? t.missingReason : error}
          </p>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button className="btn danger" aria-disabled={pending}>
            {t.reject}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
