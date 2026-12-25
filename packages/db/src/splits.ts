import { shareJointly, SPLIT_INVITE_DAYS, splitKind, type Party, type ShareRule } from '@aera/core/splits';
import { Prisma, type DbLike } from './index';

/**
 * Umsatz teilen (P-1, P-3). Das Kontobuch hält die Zahlung zuerst ganz für den Verkäufer fest; eine zweite Buchung der
 * Art `split` verschiebt die Anteile von seinem Saldo auf den der anderen. So bleiben Gebühren und Belege, wie sie sind.
 */

/** Laufende Vereinbarungen zur Zeit der Zahlung. Wer sein Konto löscht, bekommt nichts Neues mehr. */
const rulesAt = (tx: DbLike, creator_id: string, at: Date) =>
  tx.splits.findMany({
    where: {
      creator_id,
      // Stripe nennt die Zeit einer Zahlung nur auf die Sekunde; sie liegt darum bis zu einer Sekunde zu früh.
      accepted_at: { lt: new Date(at.getTime() + 1000) },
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

/** Partner eines gemeinsamen Bundles, wie sie beim Kauf galten. Wer sein Konto gelöscht hat, bekommt nichts mehr. */
async function partnersOf(tx: DbLike, shares: Prisma.JsonValue) {
  const known = shares as Record<string, number>;
  const rows = await tx.creators.findMany({
    where: { id: { in: Object.keys(known) }, status: { not: 'deleted' } },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  return rows.map(({ id }) => ({ id, bps: known[id]! }));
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
  if (net <= 0) return [];
  const item = payment.order_id
    ? await tx.order_items.findFirst({ where: { order_id: payment.order_id }, include: { gifts: true } })
    : null;
  let values = item?.bundle_values as Record<string, number> | null | undefined;
  if (item?.kind === 'product' && (await tx.shipments.count({ where: { order_id: item.order_id } }))) {
    values = {};
    for (const l of await tx.order_items.findMany({ where: { order_id: item.order_id } })) {
      if (l.product_id) values[l.product_id] = (values[l.product_id] ?? 0) + Number(l.amount_minor);
    }
  }
  const single = item?.post_id ?? item?.product_id ?? item?.course_id ?? item?.gifts?.post_id;
  const contents = Object.entries(values ?? (single ? { [single]: 1 } : {}));
  const kind = splitKind(item?.kind ?? 'subscription', Boolean(item?.gifts?.post_id));
  const partners = item?.bundle_shares ? await partnersOf(tx, item.bundle_shares) : [];
  // Nur im gemeinsamen Bundle gehören Inhalte verschiedenen Seiten. Kurse kommen immer vom Verkäufer.
  const owners = partners.length
    ? new Map(
        (
          await tx.products.findMany({
            where: { id: { in: contents.map(([id]) => id) } },
            select: { id: true, creator_id: true },
          })
        ).map((product) => [product.id, product.creator_id]),
      )
    : null;
  async function party(creatorId: string): Promise<Party> {
    const rules = await rulesAt(tx, creatorId, payment.paid_at!);
    const ruleOf = (row: (typeof rules)[number]): ShareRule => ({
      id: row.id,
      creatorId: row.recipient_id!,
      bps: row.share_bps,
    });
    return {
      creatorId,
      items: contents
        .filter(([id]) => !owners || (owners.get(id) ?? payment.creator_id) === creatorId)
        .map(([id, value]) => ({
          value,
          rules: rules.filter((row) => [row.post_id, row.product_id, row.course_id].includes(id)).map(ruleOf),
        })),
      pageRules: kind ? rules.filter((row) => row.kinds.includes(kind)).map(ruleOf) : [],
    };
  }
  const seller = await party(payment.creator_id);
  const others: (Party & { bps: number })[] = [];
  for (const { id, bps } of partners) others.push({ ...(await party(id)), bps });
  const shares = shareJointly(net, seller, others);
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

/**
 * Beendet gemeinsame Bundles dieser Seiten oder einzelne Zusagen daraus (P-2). Mit dem Partner gehen seine Produkte;
 * war er dabei, kommt das Bundle aus dem Shop, denn der Preis galt für alles zusammen.
 */
export async function leaveBundles(
  tx: DbLike,
  which: Prisma.Sql,
  status: 'declined' | 'ended' = 'ended',
): Promise<string[]> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    with gone as (
      update bundle_partners p set status = ${status}, ended_at = now()
      where p.status in ('invited', 'active') and (${which}) returning p.id, p.bundle_id, p.partner_id, p.accepted_at
    ), items as (
      delete from bundle_items i using gone g where i.bundle_id = g.bundle_id and i.product_creator_id = g.partner_id
    ), hidden as (
      update bundles b set status = 'draft' where b.status = 'published'
        and b.id in (select g.bundle_id from gone g where g.accepted_at is not null)
    )
    select id from gone`;
  return rows.map(({ id }) => id);
}

/** Beendet alles, woran eine Seite beteiligt ist, deren Inhaber sein Konto löscht. */
export async function endSplitsOfClosing(db: DbLike) {
  const closing = Prisma.sql`select c.id from creators c
    join deletion_requests d on d.user_id = c.owner_user_id and d.status = 'scheduled'`;
  await db.$executeRaw`
    update splits s set status = 'ended', ended_at = now()
    where (s.creator_id in (${closing}) or s.recipient_id in (${closing})) and s.status in ('invited', 'active')`;
  await db.$executeRaw`
    update guest_posts g set status = 'ended', ended_at = now()
    where (g.creator_id in (${closing}) or g.guest_id in (${closing})) and g.status = 'invited'`;
  await leaveBundles(db, Prisma.sql`p.creator_id in (${closing}) or p.partner_id in (${closing})`);
}
