'use client';
import { formatPrice } from '@/lib/money';
import { postTime } from '@/lib/post-time';
import type { AuditEntry, User } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { useNumbers } from '../studio/stats';
import { AdminShell, Pager } from './shell';

/** Wer wann was getan hat (A-10). Die Datenbank lässt weder Ändern noch Löschen zu. */
export function AuditLog({
  user,
  items,
  next_cursor,
  paged,
}: {
  user: User;
  items: AuditEntry[];
  next_cursor: string | null;
  paged: boolean;
}) {
  const { admin: t, payments } = useMessages();
  const { percent } = useNumbers();
  const locale = useLocale();
  return (
    <AdminShell user={user} view="log">
      <section className="panel" aria-label={t.log}>
        {items.length ? (
          <ul className="entries">
            {items.map(({ id, action, actor_name, target_type, details, created_at }) => {
              const note = details.reason ?? details.note;
              return (
                <li key={id}>
                  <div>
                    <strong>{(t.events as Record<string, string>)[action] ?? action}</strong>
                    <small>
                      {(t.types as Record<string, string>)[target_type] ?? target_type}
                      {details.title && ` «${details.title}»`}
                    </small>
                    {note && <p>{note}</p>}
                    {details.amount_minor !== undefined && (
                      <p>
                        {formatPrice(details.amount_minor, details.currency)}
                        {details.refund_reason && `, ${payments.refundReasons[details.refund_reason]}`}
                      </p>
                    )}
                    {details.plan && details.item_kind && (
                      <p>
                        {payments.kind[details.item_kind]}, {t.plans[details.plan]}:{' '}
                        {t.feeStep(
                          details.previous_bps == null ? null : percent(details.previous_bps),
                          details.fee_bps === undefined ? null : percent(details.fee_bps),
                        )}
                      </p>
                    )}
                  </div>
                  <small className="who">
                    {actor_name ?? t.system}
                    <br />
                    <time dateTime={created_at}>{postTime(created_at, user.time_zone, locale)}</time>
                  </small>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="nothing">{t.noLog}</p>
        )}
      </section>
      <Pager path="/admin/protokoll" next={next_cursor} paged={paged} />
    </AdminShell>
  );
}
