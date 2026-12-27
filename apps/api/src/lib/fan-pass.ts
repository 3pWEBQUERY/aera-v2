import type { Content } from '@aera/core/episodes';
import type { SavedGuide, FanPass, PassItem, CommunityGoal } from '@aera/core/ecosystem';
import { creatorUrl } from '@aera/core/page';
import { hashToken } from '@aera/core/tokens';
import type { DbLike, episode_progress } from '@aera/db';
import { loyaltyStreaks } from '@aera/db/loyalty';
import { validEntitlement } from './library';
import { episodeSponsors } from './sponsors';
import { view } from './episodes';

// Nur Änderungen an der Anleitung entwerten die Häkchen. Ein Live-Start oder ein Rabatt ändert die Version ebenfalls.
export function guideId(content: Content) {
  return Buffer.from(hashToken(JSON.stringify([content.field, content.steps, content.servings]))).toString(
    'hex',
  );
}
export function progress(row: episode_progress, content: Content): SavedGuide {
  const changed = row.guide !== guideId(content);
  return {
    revision: row.revision,
    changed,
    done: changed ? [] : row.done,
    servings: changed ? content.servings : row.servings,
    planned_on: row.planned_on,
    note: row.note,
    completed_at: changed ? null : (row.completed_at?.toISOString() ?? null),
  };
}
export async function participation(
  db: DbLike,
  creator_id: string,
  episode_id: string,
  content: Content,
  user_id?: string,
) {
  const [config, row] = await Promise.all([
    db.creator_ecosystems.findUnique({ where: { creator_id }, select: { challenge_goal: true } }),
    user_id
      ? db.episode_progress.findUnique({ where: { user_id_episode_id: { episode_id, user_id } } })
      : null,
  ]);
  let challenge: CommunityGoal | null = null;
  if (config?.challenge_goal && content.steps.length)
    challenge = {
      goal: config.challenge_goal,
      count: await db.episode_progress.count({
        where: { episode_id, guide: guideId(content), completed_at: { not: null } },
      }),
    };
  return { progress: row ? progress(row, content) : null, challenge };
}
type Entry = Omit<PassItem, 'date'> & { date: Date };
const entry = (row: Entry): PassItem => ({ ...row, date: row.date.toISOString() });
export async function fanPass(db: DbLike, user_id: string, origin: string): Promise<FanPass> {
  const [guides, access, tickets, grants, votes, actions, streaks] = await Promise.all([
    db.episode_progress.findMany({
      where: {
        user_id,
        creator_episodes: { published_at: { not: null }, creators: { status: 'published' } },
      },
      include: { creator_episodes: { include: { creators: { select: { handle: true, name: true } } } } },
      orderBy: { updated_at: 'desc' },
    }),
    db.$queryRaw<(Entry & { kind: string })[]>`
  select * from (
  select distinct on (e.resource_type,e.resource_id) e.id,c.name as creator,e.resource_type as kind,coalesce(t.name,p.name,k.name) as title,
  e.starts_at as date,case when t.id is not null then '/mitgliedschaften' when p.id is not null then '/bibliothek/produkt/'||p.id else '/bibliothek/kurs/'||k.id end as url
  from entitlements e join creators c on c.id=e.creator_id
  left join tiers t on t.id=e.resource_id and e.resource_type='tier' and t.creator_id=c.id
  left join products p on p.id=e.resource_id and e.resource_type='product' and p.creator_id=c.id
  left join courses k on k.id=e.resource_id and e.resource_type='course' and k.creator_id=c.id
  where e.user_id=${user_id}::uuid and ${validEntitlement}
    and (t.id is not null or (coalesce(p.id,k.id) is not null and can_access(${user_id}::uuid,e.resource_type,e.resource_id)))
    order by e.resource_type,e.resource_id,e.starts_at desc,e.id desc
  ) items order by date desc`,
    db.$queryRaw<Entry[]>`
  select b.id,c.name as creator,b.title,b.starts_at as date,'/calls/'||b.id as url
  from bookings b join creators c on c.id=b.creator_id where b.user_id=${user_id}::uuid and b.status in ('booked','completed')
  union all
  select g.id,c.name,s.title,s.starts_at,'/calls/gruppe/'||s.id
  from group_seats g join group_sessions s on s.id=g.session_id join creators c on c.id=g.creator_id
  where g.user_id=${user_id}::uuid and g.status in ('booked','completed') and g.removed_at is null and s.status<>'canceled'
  order by date desc`,
    db.loyalty_grants.findMany({
      where: { user_id },
      include: { creators: { select: { name: true } }, loyalty_rules: true },
      orderBy: { granted_at: 'desc' },
    }),
    db.episode_votes.findMany({
      where: {
        user_id,
        creator_episodes: { published_at: { not: null }, creators: { status: 'published' } },
      },
      include: { creator_episodes: { include: { creators: { select: { handle: true, name: true } } } } },
    }),
    db.waitlist_entries.findMany({
      where: {
        user_id,
        confirmed_at: { not: null },
        campaign_pages: { status: 'published', deleted_at: null },
        creators: { status: 'published' },
      },
      include: { campaign_pages: true, creators: { select: { name: true, handle: true } } },
    }),
    loyaltyStreaks(db, user_id),
  ]);
  const sponsors = await episodeSponsors(
    db,
    guides.map((g) => g.episode_id),
  );
  const saved = guides.map((row) => {
    const item = view(row.creator_episodes);
    const { handle, name } = row.creator_episodes.creators;
    const saved = progress(row, item.content);
    const ingredients =
      item.content.field === 'cooking' && !saved.changed
        ? item.content.steps.flatMap(({ title, amount, unit }, i) =>
            saved.done.includes(i)
              ? []
              : [{ title, amount: (amount * saved.servings) / item.content.servings, unit }],
          )
        : undefined;
    return {
      ingredients,
      id: item.id,
      sponsor: sponsors.get(item.id),
      handle,
      creator: name,
      title: item.content.title,
      field: item.content.field,
      steps: item.content.steps.length,
      live: item.live,
      updated_at: row.updated_at.toISOString(),
      url: origin + '/c/' + handle + '/serie/' + item.id,
      ...saved,
    };
  });
  const memberships = access.filter((x) => x.kind === 'tier').map(entry);
  const library = access.filter((x) => x.kind !== 'tier').map(entry);
  const rewards = grants.map(({ id, creators, loyalty_rules: r, granted_at }) =>
    entry({
      id,
      creator: creators.name,
      title: r.badge ?? (r.percent_off ? r.percent_off / 100 + ' %' : r.reward),
      detail: r.reward,
      months: r.months,
      date: granted_at,
      url: r.product_id ? '/bibliothek/produkt/' + r.product_id : '/mitgliedschaften',
    }),
  );
  const history = [
    ...votes.map(({ creator_episodes: e, choice }) => {
      const { content } = view(e);
      return entry({
        id: e.id,
        creator: e.creators.name,
        title: content.title,
        detail: content.choices[choice],
        date: e.published_at!,
        url: creatorUrl(origin, e.creators.handle) + '/serie/' + e.id,
      });
    }),
    ...actions.map(({ id, creators: c, campaign_pages: p, confirmed_at }) =>
      entry({
        id,
        creator: c.name,
        title: p.title,
        date: confirmed_at!,
        url: creatorUrl(origin, c.handle) + '/aktion/' + p.slug,
      }),
    ),
  ].sort((a, b) => b.date.localeCompare(a.date));
  return { streaks, saved, memberships, library, tickets: tickets.map(entry), rewards, history };
}
