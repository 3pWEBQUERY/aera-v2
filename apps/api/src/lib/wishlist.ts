import { isDemoCreator } from '@aera/core/demo';
import { wishFits } from '@aera/core/goals';
import { Prisma, type DbLike } from '@aera/db';
import type { Env } from '../env';
import { imageView } from './images';
import { Problem } from './problem';

export function wishMode(env: Env) {
  // Die Plattform akzeptiert bis zur Freigabe von Stripe nur Testschlüssel.
  return /^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY ?? '') ? 'test' : 'off';
}

export const unavailableWish = () =>
  new Problem(409, 'not_for_sale', 'Dieser Wunsch ist nicht mehr verfügbar');

interface Progress {
  id: string;
  raised: number;
  reserved: number;
  contributors: number;
}

const netAmount = Prisma.sql`(greatest(0, c.amount_minor - round(c.amount_minor::numeric * coalesce((
            select sum(r.amount_minor) from refunds r where r.payment_id=p.id and r.status='succeeded'
          ),0) / nullif(p.gross_minor,0))))::int`;

// Eine offene Stripe-Sitzung reserviert den Restbetrag. Rückerstattungen und Rückbuchungen
// zählen anteilig, die Servicegebühr zählt nie zum erreichten Betrag.
export async function wishProgress(db: DbLike, creatorId: string, id?: string) {
  return db.$queryRaw<Progress[]>`
    with amounts as (
      select w.id, o.user_id,
        case when p.status in ('succeeded','partially_refunded') then
          ${netAmount} else 0 end as paid,
        case when o.status='pending' and (o.stripe_checkout_session_id is not null or o.created_at > now() - interval '5 minutes')
          then c.amount_minor else 0 end as reserved
      from wishes w join wish_contributions c on c.wish_id=w.id
      join orders o on o.id=c.order_id left join payments p on p.order_id=o.id and p.status <> 'failed'
      where w.creator_id=${creatorId}::uuid and (${id ?? null}::uuid is null or w.id=${id ?? null}::uuid)
    )
    select id, sum(paid)::int as raised, sum(reserved)::int as reserved,
      count(distinct user_id) filter(where paid>0)::int as contributors from amounts group by id`;
}

export async function checkWish(db: DbLike, creatorId: string, currency: string, id: string, amount: number) {
  const row = await db.wishes.findFirst({ where: { id, creator_id: creatorId, currency, archived: false } });
  const settings = await db.wishlist_settings.findUnique({ where: { creator_id: creatorId } });
  if (!row || !settings?.enabled) throw unavailableWish();
  const [progress] = await wishProgress(db, creatorId, id);
  const remaining = row.target_minor - (progress?.raised ?? 0) - (progress?.reserved ?? 0);
  // Nach einer Teilerstattung darf der gesamte offene Rest erneut finanziert werden.
  if (!wishFits(amount, remaining, row.collective)) throw unavailableWish();
  return { title: row.title, thanks: settings.thanks };
}

export async function wishlist(db: DbLike, env: Env, creator_id: string, manage: boolean, paid: boolean) {
  const settings = await db.wishlist_settings.findUnique({ where: { creator_id } });
  if (!manage && !settings?.enabled) return null;
  const [rows, progress] = await Promise.all([
    db.wishes.findMany({
      where: { creator_id, ...(!manage && { archived: false }) },
      include: { media_assets: true },
      orderBy: [{ position: 'asc' }, { id: 'desc' }],
    }),
    wishProgress(db, creator_id),
  ]);
  const totals = new Map(progress.map((x) => [x.id, x]));
  const items = rows.map(
    ({
      id,
      title,
      description,
      url,
      media_assets,
      currency,
      target_minor,
      collective,
      birthday,
      archived,
    }) => {
      const p = totals.get(id);
      return {
        id,
        title,
        description,
        url,
        image: imageView(env, media_assets),
        currency,
        target_minor,
        collective,
        birthday,
        archived,
        raised_minor: p?.raised ?? 0,
        reserved_minor: p?.reserved ?? 0,
        contributors: p?.contributors ?? 0,
      };
    },
  );
  return {
    enabled: settings?.enabled ?? false,
    suggestions: (manage || !isDemoCreator(creator_id)) && (settings?.suggestions ?? false),
    birthday: settings?.birthday ?? null,
    mode: paid && !isDemoCreator(creator_id) ? wishMode(env) : 'off',
    items,
    ...(manage && {
      thanks: settings?.thanks ?? '',
      stream: settings?.stream ?? false,
      proposals: await db.wish_suggestions.findMany({
        where: { creator_id },
        select: { id: true, title: true, url: true },
        orderBy: { id: 'desc' },
        take: 100,
      }),
      contributions: await db.$queryRaw<
        {
          id: string;
          title: string;
          message: string;
          name: string | null;
          amount_minor: number;
          currency: string;
          paid_at: Date;
        }[]
      >`
        select p.id, c.title, c.message, case when not c.anonymous then u.display_name end as name,
          ${netAmount} as amount_minor, p.currency, p.paid_at
        from wish_contributions c join payments p on p.order_id=c.order_id join users u on u.id=p.user_id
        where p.creator_id=${creator_id}::uuid and p.status in ('succeeded','partially_refunded')
        order by p.paid_at desc limit 50`,
    }),
  };
}
