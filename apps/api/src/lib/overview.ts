import { addDays, fromLocal } from '@aera/core/time';
import type { TeamRole } from '@aera/core/team';
import { Prisma, type DbLike } from '@aera/db';
import type { Env } from '../env';
import { revenue, today } from './analytics';
import { imageView, userImage } from './images';
import { Problem } from './problem';
import { timeCursor, timeCursorOf } from './time-cursor';

type Allowed = (role: TeamRole) => boolean;

/** Tageswerte für das Diagramm der Übersicht (ST-2): der Zeitraum und davor noch einmal gleich viele Tage. */
export async function overview(
  db: DbLike,
  { creatorId, zone, days, may }: { creatorId: string; zone: string; days: number; may: Allowed },
) {
  const to = today(zone);
  const from = addDays(to, 1 - 2 * days);
  const list = Array.from({ length: 2 * days }, (_, i) => addDays(from, i));
  const fill = (rows: { day: string; value: number | bigint }[]) => {
    const values = new Map(rows.map((row) => [row.day, Number(row.value)]));
    return list.map((day) => values.get(day) ?? 0);
  };
  const [sales, members, views] = await Promise.all([
    may('finance')
      ? db.$queryRaw<{ currency: string; day: string; value: bigint }[]>`
          select currency, day, sum(amount)::bigint as value
          from (${revenue({ creatorId, zone, from, to })}) sales group by 1, 2 order by 1`
      : null,
    // Wer am Ende des Tages Mitglied war. Eine Person zählt einmal, auch wenn sie ging und wiederkam.
    db.$queryRaw<{ day: string; value: number }[]>`
      with life as (
        select s.user_id, min(e.occurred_at) filter (where e.type = 'started') as started,
          min(e.occurred_at) filter (where e.type = 'canceled') as canceled
        from subscription_events e join subscriptions s on s.id = e.subscription_id
        where e.creator_id = ${creatorId}::uuid group by e.subscription_id, s.user_id
      )
      select d.day, count(distinct life.user_id)::int as value
      from unnest(${list}::text[], ${list.map((day) => fromLocal(addDays(day, 1), '00:00', zone))}::timestamptz[])
        as d(day, ends)
      join life on life.started < d.ends and (life.canceled is null or life.canceled >= d.ends)
      group by 1`,
    may('editorial') || may('finance')
      ? db.$queryRaw<{ day: string; value: number }[]>`
          select day::text as day, sum(views)::int as value from post_stats_daily
          where creator_id = ${creatorId}::uuid and day between ${from}::date and ${to}::date group by 1`
      : null,
  ]);
  const currencies = [...new Set(sales?.map((row) => row.currency))];
  return {
    from,
    to,
    days,
    revenue:
      sales &&
      currencies.map((currency) => ({
        currency,
        values: fill(sales.filter((row) => row.currency === currency)),
      })),
    members: fill(members),
    post_views: views && fill(views),
  };
}

interface Event {
  id: string;
  kind: string;
  at: Date;
  user_id: string;
  named: boolean;
  name: string | null;
  label: string | null;
  amount: bigint | null;
  currency: string | null;
  conversation_id: string | null;
  open: boolean;
}

/** Was Fans zuletzt getan haben (ST-2), das Neuste zuerst. Jede Rolle im Team sieht nur ihren Teil davon. */
export async function activity(
  db: DbLike,
  env: Env,
  {
    creatorId,
    ownerId,
    team,
    may,
    names,
    cursor,
    limit,
  }: {
    creatorId: string;
    ownerId: string;
    /** Ob jemand aus dem Team fragt. */
    team: boolean;
    may: Allowed;
    /** Ohne zweiten Faktor bleiben Namen und Bilder bei Zahlungen und Followern verborgen, wie bei den Mitgliedern. */
    names: boolean;
    cursor?: string;
    limit: number;
  },
) {
  const after = cursor === undefined ? null : timeCursor.safeParse(cursor);
  if (after && !after.success) throw new Problem(400, 'bad_request', 'Cursor ist ungültig');
  /** Jede Quelle liefert höchstens eine Seite. Der Cursor kennt nur Millisekunden, darum gilt das auch hier. */
  const part = (source: Prisma.Sql) => Prisma.sql`(
    select * from (${source}) part
    ${after ? Prisma.sql`where (at, id) < (${new Date(after.data[0])}::timestamptz, ${after.data[1]}::uuid)` : Prisma.empty}
    order by at desc, id desc limit ${limit + 1})`;
  const none = Prisma.sql`null::bigint as amount, null::text as currency`;
  const creator = Prisma.sql`${creatorId}::uuid`;
  const time = (column: Prisma.Sql) => Prisma.sql`date_trunc('milliseconds', ${column}) as at`;
  const parts = [
    may('finance') &&
      Prisma.sql`
        select p.id, case
            when p.subscription_id is null then coalesce(i.kind, 'purchase')
            when exists (select from payments b where b.subscription_id = p.subscription_id
              and b.status in ('succeeded', 'partially_refunded', 'refunded') and b.paid_at < p.paid_at) then 'renewed'
            else 'joined' end as kind,
          ${time(Prisma.sql`p.paid_at`)}, p.user_id, ${names}::boolean as named,
          coalesce(p.item_name, o.title, r.name, k.name, b.name, t.name, n.title) as label,
          p.gross_minor as amount, p.currency::text as currency, null::uuid as conversation_id, false as open
        from payments p
        left join lateral (select * from order_items where order_id = p.order_id limit 1) i on true
        left join posts o on o.id = i.post_id
        left join products r on r.id = i.product_id
        left join courses k on k.id = i.course_id
        left join bundles b on b.id = i.bundle_id
        left join group_seats g on g.order_id = p.order_id
        left join group_sessions n on n.id = g.session_id
        left join subscriptions s on s.id = p.subscription_id
        left join tiers t on t.id = s.tier_id
        where p.creator_id = ${creator} and p.status in ('succeeded', 'partially_refunded') and p.paid_at is not null`,
    may('inbox') &&
      Prisma.sql`
        select m.id, 'message' as kind, ${time(Prisma.sql`m.created_at`)}, c.user_id, true as named,
          null::text as label, ${none}, c.id as conversation_id,
          not exists (select from messages r where r.conversation_id = c.id and r.from_creator and not r.automatic
            and r.broadcast_id is null and r.deleted_at is null and r.created_at > m.created_at) as open
        from conversations c
        join lateral (
          select id, created_at from messages
          where conversation_id = c.id and not from_creator and status = 'sent' and deleted_at is null
          order by created_at desc limit 1
        ) m on true
        where c.creator_id = ${creator} and c.blocked_at is null and c.archived_at is null`,
    may('moderation') &&
      Prisma.sql`
        select c.id, 'comment' as kind, ${time(Prisma.sql`c.created_at`)}, c.user_id, true as named,
          p.title as label, ${none}, null::uuid as conversation_id, false as open
        from comments c join posts p on p.id = c.post_id
        where c.creator_id = ${creator} and c.status = 'visible' and c.deleted_at is null and p.deleted_at is null
          and not c.by_team and c.user_id <> ${ownerId}::uuid`,
    // Wer folgt, sieht wie die Liste der Mitglieder nur der Inhaber.
    !team &&
      Prisma.sql`
        select f.user_id as id, 'follow' as kind, ${time(Prisma.sql`f.created_at`)}, f.user_id, ${names}::boolean as named,
          null::text as label, ${none}, null::uuid as conversation_id, false as open
        from follows f where f.creator_id = ${creator} and f.unfollowed_at is null`,
  ].filter((source) => source !== false);
  if (!parts.length) return { items: [], next_cursor: null };
  const rows = await db.$queryRaw<Event[]>`
    select e.id, e.kind, e.at, e.user_id, e.named, case when e.named then u.display_name end as name, e.label, e.amount,
      e.currency, e.conversation_id, e.open
    from (${Prisma.join(parts.map(part), ' union all ')}) e join users u on u.id = e.user_id
    order by e.at desc, e.id desc limit ${limit + 1}`;
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  const shown = rows.slice(0, limit);
  const users = await db.users.findMany({
    where: { id: { in: shown.filter((row) => row.named).map((row) => row.user_id) } },
    select: { id: true, ...userImage },
  });
  const faces = new Map(
    users.map((user) => [user.id, imageView(env, user.media_assets_users_avatar_media_idTomedia_assets)]),
  );
  return {
    items: shown.map(({ user_id, named, name, amount, currency, open, ...row }) => ({
      ...row,
      user_id,
      fan_name: name,
      fan_avatar: (named && faces.get(user_id)) || null,
      amount: amount === null ? null : { amount_minor: Number(amount), currency: currency! },
      needs_reply: open,
    })),
    next_cursor: last ? timeCursorOf(last.at, last.id) : null,
  };
}
