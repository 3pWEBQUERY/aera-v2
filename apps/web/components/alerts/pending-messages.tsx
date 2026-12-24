'use client';
import { formatPrice } from '@/lib/money';
import { postTime } from '@/lib/post-time';
import type { PendingStreamMessage } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';

/** Wartende Nachrichten zum Entscheiden, gleich im Studio und für die Moderation. */
export function PendingMessages({
  items,
  timeZone,
  onDecide,
}: {
  items: PendingStreamMessage[];
  timeZone: string;
  onDecide: (id: string, approve: boolean) => void;
}) {
  const t = useMessages().stream;
  const locale = useLocale();
  return (
    <ul aria-label={t.pending}>
      {items.map(({ id, display_name, message, amount, created_at }) => {
        const name = display_name || t.nobody;
        return (
          <li key={id} className="post-row alert-row">
            <div className="post-info">
              <strong>
                {name} · {formatPrice(amount.amount_minor, amount.currency)}
              </strong>
              <p className="stream-message">{message}</p>
              <small>{postTime(created_at, timeZone, locale)}</small>
            </div>
            <div className="alert-actions">
              <button
                type="button"
                className="btn small"
                aria-label={t.rejectLabel(name)}
                onClick={() => onDecide(id, false)}
              >
                {t.reject}
              </button>
              <button
                type="button"
                className="btn small primary"
                aria-label={t.approveLabel(name)}
                onClick={() => onDecide(id, true)}
              >
                {t.approve}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
