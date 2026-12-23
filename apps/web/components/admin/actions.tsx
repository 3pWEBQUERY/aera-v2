'use client';
import { REASON_MAX } from '@aera/core/moderation';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { postTime } from '@/lib/post-time';
import type { ModerationAction, User } from '@/lib/types';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { useAction } from '../use-action';
import { AdminShell, Pager } from './shell';

/** Alle Massnahmen, die neuste zuerst (A-4). */
export function Actions({
  user,
  items,
  next_cursor,
  paged,
}: {
  user: User;
  items: ModerationAction[];
  next_cursor: string | null;
  paged: boolean;
}) {
  const t = useMessages().admin;
  return (
    <AdminShell user={user} view="actions">
      <section className="panel" aria-label={t.actions}>
        {items.length ? <ActionList items={items} user={user} /> : <p className="nothing">{t.noActions}</p>}
      </section>
      <Pager path="/admin/massnahmen" next={next_cursor} paged={paged} />
    </AdminShell>
  );
}

export function ActionList({ items, user }: { items: ModerationAction[]; user: User }) {
  const t = useMessages().admin;
  const locale = useLocale();
  const [lifting, setLifting] = useState<ModerationAction | null>(null);
  const time = (at: string) => postTime(at, user.time_zone, locale);
  return (
    <>
      <ul className="entries">
        {items.map((item) => (
          <li key={item.id}>
            <div>
              <strong>{t.done[item.action]}</strong>
              <small>
                {t.types[item.target_type]}
                {item.target ? ` «${item.target.title}»` : ''}, {time(item.created_at)}
              </small>
              <p>{item.reason}</p>
              {item.lifted_at && (
                <p className="sub">{t.liftedWhy(time(item.lifted_at), item.lift_reason ?? '')}</p>
              )}
            </div>
            {item.lifted ? (
              <span className="tag calm">{t.lifted}</span>
            ) : (
              <span className="tag warn">{t.active}</span>
            )}
            {!item.lifted && (item.action !== 'hold_payouts' || user.roles.includes('admin')) && (
              <button type="button" className="btn small" onClick={() => setLifting(item)}>
                {t.lift}
                <span className="vh">: {item.target?.title ?? t.types[item.target_type]}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {lifting && <Lift action={lifting} onClose={() => setLifting(null)} />}
    </>
  );
}

function Lift({ action, onClose }: { action: ModerationAction; onClose: () => void }) {
  const t = useMessages().admin;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  return (
    <Dialog title={t.liftTitle} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setMissing(!reason.trim());
          if (!reason.trim()) return event.currentTarget.querySelector('textarea')?.focus();
          void run('lift', async () => {
            await api('POST', `/admin/moderation-actions/${action.id}/lift`, { reason });
            router.refresh();
            onClose();
          });
        }}
      >
        <p>{t.liftText}</p>
        <div className="field">
          <label htmlFor="lift-reason">{t.reason}</label>
          <textarea
            id="lift-reason"
            rows={3}
            maxLength={REASON_MAX}
            value={reason}
            onChange={({ target }) => {
              setReason(target.value);
              setMissing(false);
            }}
            aria-invalid={missing}
            aria-describedby="lift-hint lift-error"
          />
          <p className="sub" id="lift-hint">
            {t.reasonHint}
          </p>
          <p className="err" id="lift-error" role="alert">
            {missing ? t.missingReason : error}
          </p>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {t.lift}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
