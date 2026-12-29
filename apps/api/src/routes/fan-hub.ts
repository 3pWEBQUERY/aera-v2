import { channelUrl, type Platform } from '@aera/core/channels';
import type { FanHub } from '@aera/core/fan-hub';
import { creatorUrl } from '@aera/core/page';
import { libraryCreators, validEntitlement } from '../lib/library';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

type Hub = FanHub<Date>;

/** Persönlicher Einstieg für Fans. Auch bei einer Team-Sitzung zählt nur das eigene Konto. */
export async function fanHubRoutes(app: App) {
  const { db, env } = app.ctx;
  app.get('/me/fan-hub', { config: { access: 'user' } }, async (request, reply): Promise<Hub> => {
    reply.header('cache-control', 'private, no-store');
    const { userId } = requireAuth(request);
    const known = libraryCreators(userId);
    // Ein einheitlicher Stand aller Freigaben und nur eine Datenbankverbindung je Übersicht.
    const [
      courses,
      exclusive,
      appointments,
      announcements,
      episodes,
      streams,
      orders,
      memberships,
      saved,
      rewards,
    ] = await db.$transaction(
      [
        // Die Kursseite wählt beim Öffnen die nächste Lektion anhand des aktuellen Fortschritts.
        // Kurse mit ausschliesslich noch gesperrten Restlektionen erst nach ihrer Freigabe zeigen.
        db.$queryRaw<Hub['courses']>`
          select k.id, k.name as title, c.name as creator, count(*)::int as lessons,
            count(p.completed_at)::int as done
          from (select course_id, max(opened_at) as recent from lesson_progress
                where user_id = ${userId}::uuid group by course_id) seen
          join courses k on k.id = seen.course_id join creators c on c.id = k.creator_id
          join lessons l on l.course_id = k.id
          left join lesson_progress p on p.lesson_id = l.id and p.user_id = ${userId}::uuid
          where c.owner_user_id <> ${userId}::uuid and can_access(${userId}::uuid, 'course', k.id)
          group by k.id, c.id, seen.recent
          having bool_or(p.completed_at is null and can_access(${userId}::uuid, 'lesson', l.id))
          order by seen.recent desc, k.id desc limit 3`,
        db.$queryRaw<Hub['exclusive']>`
          select p.id, p.title, c.name as creator, c.handle, p.slug, p.published_at
          from posts p join creators c on c.id = p.creator_id
          where c.status = 'published' and c.id in (${known})
            and p.status = 'published' and p.deleted_at is null and p.published_at <= now()
            and exists (select from creator_features f where f.creator_id = c.id and f.feature = 'posts' and f.enabled)
            and not exists (select from post_access_rules r where r.post_id = p.id
              and r.kind = 'public' and (r.available_from is null or r.available_from <= now()))
            and can_access(${userId}::uuid, 'post', p.id)
          order by p.published_at desc, p.id desc limit 3`,
        db.$queryRaw<Hub['appointments']>`
          select b.id, b.title, c.name as creator, 'call' as kind, b.starts_at
          from bookings b join creators c on c.id = b.creator_id
          where b.user_id = ${userId}::uuid and b.status = 'booked' and b.closed_at is null and b.ends_at > now()
          union all
          select s.id, s.title, c.name, 'group', s.starts_at
          from group_seats g join group_sessions s on s.id = g.session_id join creators c on c.id = s.creator_id
          where g.user_id = ${userId}::uuid and g.status = 'booked' and g.removed_at is null
            and s.status = 'published' and s.closed_at is null and s.ends_at > now()
          order by starts_at, id limit 4`,
        // Termine und Stream-Ankündigungen auf sichtbaren Link-Seiten sind reine Kalendertage.
        // Derselbe Sichtbarkeitszeitraum wie bei planState, ohne die externen Links zu übernehmen.
        db.$queryRaw<Hub['announcements']>`
          select b.id::text || '-' || d.position as id, d.item->>'title' as title, c.name as creator,
            c.handle, p.slug, d.item->>'date' as date
          from page_sections b join pages p on p.id = b.page_id join creators c on c.id = p.creator_id
          cross join lateral jsonb_array_elements(b.content->'items') with ordinality d(item, position)
          where c.status = 'published' and c.id in (${known}) and p.kind = 'links' and b.kind = 'dates' and b.is_visible
            and (b.content->>'from' is null or (b.content->>'from')::timestamptz <= now())
            and (b.content->>'until' is null or (b.content->>'until')::timestamptz > now())
            and (d.item->>'date')::date >= (select (now() at time zone time_zone)::date from users where id = ${userId}::uuid)
          order by date, id limit 3`,
        db.$queryRaw<(Omit<Hub['live'][number], 'url'> & { handle: string })[]>`
          select e.id, e.content->>'title' as title, c.name as creator, c.handle, e.started_at
          from creator_episodes e join creators c on c.id = e.creator_id
          where c.status = 'published' and c.id in (${known})
            and e.published_at <= now() and e.started_at <= now() and e.ended_at is null
            and exists (select from creator_features f where f.creator_id = c.id and f.feature = 'stream_tools' and f.enabled)
          order by e.started_at desc, e.id desc limit 4`,
        db.$queryRaw<
          (Omit<Hub['live'][number], 'url'> & { platform: Platform; login: string; external_id: string })[]
        >`
          select a.id, coalesce(nullif(a.live_title, ''), a.title) as title, c.name as creator,
            a.platform, a.login, a.external_id, a.live_started_at as started_at
          from integration_accounts a join creators c on c.id = a.creator_id
          where c.status = 'published' and c.id in (${known}) and a.show_live and a.status = 'active'
            and a.live_started_at <= now()
            and exists (select from creator_features f where f.creator_id = c.id and f.feature = 'stream_tools' and f.enabled)
          order by a.live_started_at desc, a.id desc limit 4`,
        // Der Vorgänger in /me/shipments öffnet auch ältere Bestellungen direkt auf der richtigen Seite.
        db.$queryRaw<Hub['orders']>`
          select id, title, creator, created_at, status, pickup, before from (
            select o.id, c.name as creator, o.created_at, o.status as payment, s.status,
              coalesce(s.details #>> '{lines,0,name}', '') as title, coalesce(s.details->>'pickup' = 'true', false) as pickup,
              lag(o.id) over (order by o.id desc) as before
            from orders o join shipments s on s.order_id = o.id join creators c on c.id = o.creator_id
            where o.user_id = ${userId}::uuid and o.status in ('paid', 'partially_refunded', 'refunded', 'disputed')
          ) list where status not in ('done', 'returned') and (payment in ('paid', 'partially_refunded')
                or status in ('return_requested', 'return_approved'))
          order by id desc limit 3`,
        db.$queryRaw<Hub['memberships']>`
          select * from (
            select distinct on (t.id) t.id, t.name as title, t.benefits, c.handle, c.name as creator, e.ends_at
            from entitlements e join tiers t on t.id = e.resource_id and t.creator_id = e.creator_id
            join creators c on c.id = t.creator_id
            where e.user_id = ${userId}::uuid and e.resource_type = 'tier' and ${validEntitlement}
              and c.owner_user_id <> ${userId}::uuid
            order by t.id, e.ends_at desc nulls first
          ) rights order by ends_at asc nulls last, creator, id limit 4`,
        db.episode_progress.count({
          where: {
            user_id: userId,
            creator_episodes: { published_at: { not: null }, creators: { status: 'published' } },
          },
        }),
        db.loyalty_grants.count({ where: { user_id: userId } }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const live = [
      ...episodes.map(({ handle, ...e }) => ({
        ...e,
        url: creatorUrl(env.WEB_ORIGIN, handle) + '/serie/' + e.id,
      })),
      ...streams.map(({ platform, login, external_id, ...s }) => ({
        ...s,
        url: channelUrl(platform, login, external_id),
      })),
    ]
      .sort((a, b) => b.started_at.getTime() - a.started_at.getTime())
      .slice(0, 4);
    return {
      courses,
      exclusive,
      appointments,
      announcements,
      live,
      orders,
      memberships,
      pass: { saved, rewards },
    };
  });
}
