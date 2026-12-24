import { Prisma, type DbLike } from '@aera/db';
import { bounds, type Range } from './analytics';

/** Unter so vielen Personen sagt ein Vergleich nichts aus, und er verriete einzelne. */
export const RETENTION_GROUP_MIN = 5;
/** Wer in dieser Zeit vor dem Anfang des Zeitraums im Forum etwas tat, gilt dort als aktiv. */
export const RETENTION_ACTIVE_DAYS = 30;

const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 10_000) : null);

/** Auswertung der Foren (FO-20). Kanäle zählen nicht mit, denn dort zeigt schon der Chat selbst, was läuft. */
export async function forumStats(db: DbLike, range: Range & { forumId?: string }) {
  const { creatorId, forumId, zone } = range;
  const { start, end } = bounds(range);
  const forums = Prisma.sql`(select id from forums where creator_id = ${creatorId}::uuid and kind = 'forum'
    and deleted_at is null ${forumId ? Prisma.sql`and id = ${forumId}::uuid` : Prisma.empty})`;
  const owner = Prisma.sql`(select owner_user_id from creators where id = ${creatorId}::uuid)`;
  /** Was jemand im Forum tat: ein Thema, eine Antwort oder eine Stimme. */
  const deeds = (from: Prisma.Sql, to: Prisma.Sql) => Prisma.sql`
    select t.user_id, t.forum_id, t.created_at, 'thread' as kind from forum_threads t
      where t.forum_id in ${forums} and t.status = 'visible' and t.deleted_at is null
        and t.created_at >= ${from} and t.created_at < ${to}
    union all select c.user_id, c.forum_id, c.created_at, 'reply' from forum_comments c
      where c.forum_id in ${forums} and c.status = 'visible' and c.deleted_at is null
        and c.created_at >= ${from} and c.created_at < ${to}
    union all select v.user_id, coalesce(t.forum_id, c.forum_id), v.created_at, 'vote' from forum_votes v
      left join forum_threads t on t.id = v.thread_id left join forum_comments c on c.id = v.comment_id
      where v.creator_id = ${creatorId}::uuid and coalesce(t.forum_id, c.forum_id) in ${forums}
        and v.created_at >= ${from} and v.created_at < ${to}`;
  const [from, to] = [Prisma.sql`${start}::timestamptz`, Prisma.sql`${end}::timestamptz`];
  const counts = Prisma.sql`count(distinct user_id) filter (where user_id <> ${owner})::int as active,
    count(*) filter (where kind = 'thread')::int as threads, count(*) filter (where kind = 'reply')::int as replies`;
  interface Counts {
    active: number;
    threads: number;
    replies: number;
  }
  const [[all], days, perForum, [answers], retention] = await Promise.all([
    db.$queryRaw<Counts[]>`select ${counts} from (${deeds(from, to)}) d`,
    db.$queryRaw<(Counts & { day: string })[]>`
      select (created_at at time zone ${zone})::date::text as day, ${counts} from (${deeds(from, to)}) d
      group by 1 order by 1`,
    db.$queryRaw<(Counts & { id: string; name: string })[]>`
      select f.id, f.name, d.active, d.threads, d.replies from forums f join (
        select forum_id, ${counts} from (${deeds(from, to)}) d group by 1) d on d.forum_id = f.id
      order by d.active desc, d.replies desc, f.name`,
    // Gezählt wird ab dem Thema oder, in einer Fragerunde, ab der Frage bis zur ersten Antwort des Creators.
    db.$queryRaw<{ asked: number; answered: number; median: number | null }[]>`
      select count(*)::int as asked, count(first)::int as answered,
        percentile_cont(0.5) within group (order by extract(epoch from first - created_at))
          filter (where first is not null)::float8 as median
      from (
        select t.created_at, (select min(c.created_at) from forum_comments c where c.thread_id = t.id
          and c.user_id = ${owner} and c.status = 'visible' and c.deleted_at is null) as first
        from forum_threads t where t.forum_id in ${forums} and t.status = 'visible' and t.deleted_at is null
          and t.user_id <> ${owner} and t.created_at >= ${from} and t.created_at < ${to}
        union all select q.created_at, (select min(c.created_at) from forum_comments c where c.parent_id = q.id
          and c.user_id = ${owner} and c.status = 'visible' and c.deleted_at is null)
        from forum_comments q join forum_threads t on t.id = q.thread_id and t.type = 'questions'
        where q.forum_id in ${forums} and q.parent_id is null and q.status = 'visible' and q.deleted_at is null
          and t.status = 'visible' and t.deleted_at is null
          and q.user_id <> ${owner} and q.created_at >= ${from} and q.created_at < ${to}
      ) x`,
    // Wer am Anfang des Zeitraums Mitglied war, und ob er es am Ende noch ist.
    db.$queryRaw<{ active: boolean; members: number; stayed: number }[]>`
      with life as (
        select s.user_id, e.subscription_id,
          min(e.occurred_at) filter (where e.type = 'started') as started,
          min(e.occurred_at) filter (where e.type = 'canceled') as canceled
        from subscription_events e join subscriptions s on s.id = e.subscription_id
        where e.creator_id = ${creatorId}::uuid group by 1, 2
      ), members as (
        select distinct user_id from life where started < ${from} and (canceled is null or canceled >= ${from})
      ), busy as (
        select distinct user_id from (${deeds(
          Prisma.sql`(${start}::timestamptz - make_interval(days => ${RETENTION_ACTIVE_DAYS}::int))`,
          from,
        )}) d
      )
      select m.user_id in (select user_id from busy) as active, count(*)::int as members,
        count(*) filter (where exists (select 1 from life l where l.user_id = m.user_id
          and l.started < ${to} and (l.canceled is null or l.canceled >= least(${to}, now()))))::int as stayed
      from members m group by 1`,
  ]);
  const group = (active: boolean) => {
    const row = retention.find((r) => r.active === active);
    return row && row.members >= RETENTION_GROUP_MIN
      ? { members: row.members, stayed_bps: share(row.stayed, row.members)! }
      : null;
  };
  const [active, others] = [group(true), group(false)];
  return {
    from: range.from,
    to: range.to,
    active_members: all!.active,
    new_threads: all!.threads,
    replies: all!.replies,
    asked: answers!.asked,
    answered_bps: share(answers!.answered, answers!.asked),
    answer_seconds: answers!.median === null ? null : Math.round(answers!.median),
    // Nur zusammen, denn eine Zahl allein ist kein Vergleich.
    retention: active && others ? { active, others } : null,
    forums: perForum.map((row) => ({
      id: row.id,
      name: row.name,
      active_members: row.active,
      new_threads: row.threads,
      replies: row.replies,
    })),
    series: days.map((row) => ({
      day: row.day,
      active_members: row.active,
      new_threads: row.threads,
      replies: row.replies,
    })),
  };
}
