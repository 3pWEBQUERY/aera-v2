'use client';
import Link from 'next/link';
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
  const { admin: t, accounts, payments } = useMessages();
  const { percent } = useNumbers();
  const locale = useLocale();
  return (
    <AdminShell user={user} view="log">
      <section className="panel" aria-label={t.log}>
        {items.length ? (
          <ul className="entries">
            {items.map(({ id, action, actor_name, target_type, target_id, details, created_at }) => {
              const note = details.reason ?? details.note;
              return (
                <li key={id}>
                  <div>
                    <strong>{(t.events as Record<string, string>)[action] ?? action}</strong>
                    <small>
                      {target_type === 'user' ? (
                        <Link href={`/admin/konten/${target_id}`}>{t.types.user}</Link>
                      ) : target_type === 'ai' && (target_id === 'drafts' || target_id === 'highlights') ? (
                        <Link href={`/admin/ki#ai-${target_id}`}>{t.aiText[target_id]}</Link>
                      ) : (
                        ((t.types as Record<string, string>)[target_type] ?? target_type)
                      )}
                      {details.title && ` «${details.title}»`}
                    </small>
                    {note && <p>{note}</p>}
                    {details.role && <p>{t.role[details.role]}</p>}
                    {details.fields && <p>{details.fields.map((key) => accounts.fields[key]).join(', ')}</p>}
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
