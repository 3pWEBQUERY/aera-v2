import type { DbLike } from './index';

export interface NewAlert {
  creator_id: string;
  event: 'tip' | 'new_member' | 'purchase';
  payment_id: string;
  /** Leer, wenn der Fan keinen Namen angegeben hat. */
  display_name: string;
  amount_minor: number | bigint;
  currency: string;
  message?: string | null;
}

/**
 * Hält einen Stream-Alert zu einer Zahlung fest (SW-1) und ergibt seine ID. Null heisst: nichts zu zeigen, weil es die
 * Zahlung schon gab, die Seite keine Quelle hat oder die Streaming-Werkzeuge ausgeschaltet sind. Danach, also nach dem
 * Ende der Transaktion, meldet `notifyAlert` aus @aera/core/alerts den Alert an die offenen Quellen. Geht die Meldung
 * verloren, holt die Quelle ihn beim nächsten Verbinden nach.
 */
export async function recordAlert(db: DbLike, alert: NewAlert): Promise<string | null> {
  const [row] = await db.$queryRaw<{ id: string }[]>`
    insert into alert_events (creator_id, event, payment_id, display_name, amount_minor, currency, message)
    select ${alert.creator_id}::uuid, ${alert.event}, ${alert.payment_id}::uuid, ${alert.display_name},
      ${alert.amount_minor}::bigint, ${alert.currency}, ${alert.message ?? null}
    where exists (select 1 from alert_widgets where creator_id = ${alert.creator_id}::uuid)
      and exists (select 1 from creator_features where creator_id = ${alert.creator_id}::uuid
        and feature = 'stream_tools' and enabled)
    on conflict (payment_id) do nothing
    returning id`;
  return row?.id ?? null;
}
