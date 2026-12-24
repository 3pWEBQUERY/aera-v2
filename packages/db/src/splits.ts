import { shareOut, SPLIT_INVITE_DAYS, splitKind, type ShareRule } from '@aera/core/splits';
import type { DbLike, Prisma } from './index';

/**
 * Umsatz teilen (P-1, P-3). Das Kontobuch hält die Zahlung zuerst ganz für den Verkäufer fest; eine zweite Buchung der
 * Art `split` verschiebt die Anteile von seinem Saldo auf den der anderen. So bleiben Gebühren und Belege, wie sie sind.
 */

/** Laufende Vereinbarungen zur Zeit der Zahlung. Wer sein Konto löscht, bekommt nichts Neues mehr. */
const rulesAt = (tx: DbLike, creator_id: string, at: Date) =>
  tx.splits.findMany({
    where: {
      creator_id,
      accepted_at: { lte: at },
      OR: [{ ended_at: null }, { ended_at: { gt: at } }],
      creators_splits_recipient_idTocreators: { status: { not: 'deleted' } },
    },
    orderBy: { id: 'asc' },
  });

/** Bucht einmal je Anlass, was vom Saldo des Verkäufers auf andere übergeht; mit negativem Betrag zurück. */
async function book(
  tx: DbLike,
  payment: { id: string; creator_id: string; currency: string },
  sourceKey: string,
  moves: { creatorId: string; amount: number }[],
) {
  const { creator_id: seller, currency } = payment;
  const sums = new Map<string, number>();
  for (const { creatorId, amount } of moves) sums.set(creatorId, (sums.get(creatorId) ?? 0) + amount);
  const moved = [...sums].filter(([, amount]) => amount !== 0);
  if (!moved.length) return;
  const total = moved.reduce((sum, [, amount]) => sum + amount, 0);
  const entry = (creator_id: string, amount_minor: number) => ({
    creator_id,
    account: 'creator_balance',
    currency,
    amount_minor,
  });
  await tx.ledger_transactions.create({
    data: {
      kind: 'split',
      payment_id: payment.id,
      source_key: `split/${sourceKey}`,
      ledger_entries: {
        create: [
          ...(total ? [entry(seller, total)] : []),
          ...moved.map(([creatorId, amount]) => entry(creatorId, -amount)),
        ],
      },
    },
  });
}

/** Verteilt eine eben gebuchte Zahlung. Ergibt je Seite, was sie bekommt; der Rest gehört dem Verkäufer. */
export async function splitSale(
  tx: DbLike,
  payment: {
    id: string;
    creator_id: string;
    currency: string;
    order_id: string | null;
    paid_at: Date | null;
  },
  net: number,
  sourceKey: string,
): Promise<{ creatorId: string; amount: number }[]> {
  const rules = await rulesAt(tx, payment.creator_id, payment.paid_at!);
  if (!rules.length || net <= 0) return [];
  const item = payment.order_id
    ? await tx.order_items.findFirst({ where: { order_id: payment.order_id }, include: { gifts: true } })
    : null;
  const ruleOf = (row: (typeof rules)[number]): ShareRule => ({
    id: row.id,
    creatorId: row.recipient_id!,
    bps: row.share_bps,
  });
  const about = (id: string) =>
    rules.filter((row) => [row.post_id, row.product_id, row.course_id].includes(id)).map(ruleOf);
  const values = item?.bundle_values as Record<string, number> | null | undefined;
  const single = item?.post_id ?? item?.product_id ?? item?.course_id ?? item?.gifts?.post_id;
  const items = values
    ? Object.entries(values).map(([id, value]) => ({ value, rules: about(id) }))
    : single
      ? [{ value: 1, rules: about(single) }]
      : [];
  const kind = splitKind(item?.kind ?? 'subscription', Boolean(item?.gifts?.post_id));
  const page = kind ? rules.filter((row) => row.kinds.includes(kind)).map(ruleOf) : [];
  const shares = shareOut(net, items, page);
  if (!shares.length) return [];
  await tx.split_shares.createMany({
    data: shares.map(({ splitId, creatorId, amount }) => ({
      payment_id: payment.id,
      creator_id: creatorId,
      split_id: splitId,
      amount_minor: amount,
    })),
  });
  await book(tx, payment, sourceKey, shares);
  return shares;
}

/**
 * Holt bei einer Erstattung oder Rückbuchung den gleichen Teil von allen zurück. `before` und `after` sagen, wie viel
 * vom ganzen Betrag `gross` vorher und nachher beim Fan ist.
 */
export async function returnShares(
  tx: DbLike,
  payment: { id: string; creator_id: string; currency: string },
  sourceKey: string,
  { gross, before, after }: { gross: number; before: number; after: number },
) {
  const shares = await tx.split_shares.findMany({ where: { payment_id: payment.id } });
  const back = (amount: bigint, part: number) => Math.round((Number(amount) * part) / gross);
  await book(
    tx,
    payment,
    sourceKey,
    shares.map(({ creator_id, amount_minor }) => ({
      creatorId: creator_id,
      amount: back(amount_minor, before) - back(amount_minor, after),
    })),
  );
}

/** Normaler Preis jedes Produkts und Kurses eines Bundles in dieser Währung. Fehlt einer, zählen alle gleich viel. */
export async function bundleValues(
  tx: DbLike,
  ids: string[],
  currency: Prisma.pricesWhereInput['currency'],
): Promise<Record<string, number>> {
  const prices = await tx.prices.findMany({
    where: {
      OR: [{ product_id: { in: ids } }, { course_id: { in: ids } }],
      currency,
      valid_until: null,
      amount_minor: { gt: 0 },
    },
  });
  const known = new Map(
    prices.map((price) => [(price.product_id ?? price.course_id)!, Number(price.amount_minor)]),
  );
  const complete = ids.every((id) => known.has(id));
  return Object.fromEntries(ids.map((id) => [id, complete ? known.get(id)! : 1]));
}

/** Älteste Einladung, die sich noch annehmen lässt. */
export const splitInvitesSince = () => new Date(Date.now() - SPLIT_INVITE_DAYS * 24 * 3600 * 1000);

/** Beendet alles, woran eine Seite beteiligt ist, deren Inhaber sein Konto löscht. */
export const endSplitsOfClosing = (db: DbLike) => db.$executeRaw`
  update splits s set status = 'ended', ended_at = now()
  from creators c join deletion_requests d on d.user_id = c.owner_user_id and d.status = 'scheduled'
  where c.id in (s.creator_id, s.recipient_id) and s.status in ('invited', 'active')`;
