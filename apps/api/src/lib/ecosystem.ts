import { addDays, toLocal } from '@aera/core/time';
import { STATS_ZONE } from './daily';
import { sponsoringUrl } from '@aera/core/page';
import { defaults, type Kit, type StudioKit } from '@aera/core/ecosystem';
import type { DbLike, creators } from '@aera/db';
import { features } from './creators';
import { view } from './episodes';
import { guideId } from './fan-pass';
import { notFound } from './problem';
import { requestOffers } from './requests';
import { BOLD, FONT, createSheet, pdfMoney } from './pdf';

export async function statistics(db: DbLike, creator_id: string) {
  const [followers, posts, episodes] = await Promise.all([
    db.follows.count({ where: { creator_id, unfollowed_at: null } }),
    db.posts.count({ where: { creator_id, status: 'published', deleted_at: null } }),
    db.creator_episodes.count({ where: { creator_id, published_at: { not: null } } }),
  ]);
  return { followers, posts, episodes };
}
export async function mediaKit(db: DbLike, handle: string): Promise<Kit> {
  const kit = await publicKit(db, handle);
  if (!kit) throw notFound();
  return kit;
}

// Use complete calendar days so the media kit and Studio totals refer to the same period.
async function audience(db: DbLike, creator_id: string) {
  const today = toLocal(new Date(), STATS_ZONE).day;
  const from = addDays(today, -30),
    to = addDays(today, -1);
  const [visits, members] = await Promise.all([
    db.analytics_daily.aggregate({
      where: { creator_id, metric: 'visits', day: { gte: new Date(from), lte: new Date(to) } },
      _sum: { value: true },
    }),
    db.$queryRaw<{ n: number }[]>`select count(distinct user_id)::int as n from member_activity
       where creator_id=${creator_id}::uuid and day between ${from}::date and ${to}::date`,
  ]);
  return { from, to, visits: Number(visits._sum.value ?? 0), members: members[0]?.n ?? 0 };
}
export async function publicKit(db: DbLike, handle: string, creatorId?: string): Promise<Kit | null> {
  const c = await db.creators.findUnique({
    where: {
      handle,
      users_creators_owner_user_idTousers: {
        status: 'active',
        deletion_requests: { isNot: { status: 'scheduled' } },
      },
    },
    include: { creator_ecosystems: true },
  });
  const setup = c?.creator_ecosystems;
  if (!c || (creatorId && c.id !== creatorId) || c.status !== 'published' || !setup?.listed) return null;
  const creator_id = c.id;
  const [reach, stats, channels, offers] = await Promise.all([
    setup.show_audience ? audience(db, c.id) : null,
    setup.show_stats ? statistics(db, c.id) : null,
    setup.show_channels
      ? db.integration_accounts.findMany({
          where: { creator_id, status: 'active' },
          select: { platform: true, title: true },
          orderBy: { platform: 'asc' },
        })
      : [],
    setup.package_ids.length ? requestOffers(db, c) : [],
  ]);
  return {
    handle,
    name: c.name,
    pitch: setup.pitch,
    fields: c.creator_types,
    stats,
    ...(reach && { audience: reach }),
    channels,
    packages: offers
      .filter((x) => setup.package_ids.includes(x.id))
      .map(({ id, title, description, delivery_days, prices }) => ({
        id,
        title,
        description,
        delivery_days,
        prices,
      })),
  };
}
export function kitPDF(kit: Kit, origin: string, de: boolean) {
  const { pdf, finish } = createSheet({
    title: 'Media Kit · ' + kit.name,
    author: 'Ovateo',
    lang: de ? 'de' : 'en',
  });
  const money = pdfMoney('CHF', de ? 'de' : 'en');
  const heading = (title: string) =>
    pdf.moveDown(0.8).font(BOLD).fontSize(15).fillColor('#212e55').text(title);
  pdf.font(BOLD).fontSize(12).fillColor('#354fd2').text('OVATEO    /    MEDIA KIT');
  pdf.moveDown().fontSize(28).fillColor('#131d39').text(kit.name);
  pdf
    .font(FONT)
    .fontSize(11)
    .text('@' + kit.handle + '    ·    ' + new Date().toISOString().slice(0, 10));
  pdf.moveDown().fontSize(12).text(kit.pitch, { lineGap: 3 });
  if (kit.stats)
    heading(
      [
        kit.stats.followers + ' Follower' + (de ? '' : 's'),
        kit.stats.posts + (de ? ' Beiträge' : ' posts'),
        kit.stats.episodes + (de ? ' Folgen' : ' episodes'),
      ].join('     /     '),
    );
  if (kit.audience) {
    const { from, to, visits, members } = kit.audience;
    pdf
      .moveDown()
      .font(FONT)
      .fontSize(11)
      .text(
        'Ovateo · ' +
          from +
          ' – ' +
          to +
          ' · ' +
          visits +
          (de ? ' Besuche · ' : ' visits · ') +
          members +
          (de ? ' aktive Mitglieder' : ' active members'),
      );
  }
  if (kit.channels.length)
    pdf
      .moveDown()
      .font(FONT)
      .fontSize(11)
      .text(kit.channels.map((x) => x.platform + ' · ' + x.title).join('    '));
  for (const offer of kit.packages) {
    if (pdf.y > 620) pdf.addPage();
    heading(offer.title);
    const prices = offer.prices.map((p) =>
      (p.currency === 'CHF' ? money : pdfMoney(p.currency, de ? 'de' : 'en'))(p.amount_minor),
    );
    pdf
      .font(BOLD)
      .fontSize(11)
      .fillColor('#354fd2')
      .text(prices.join('   ·   ') + '    /    ' + offer.delivery_days + (de ? ' Tage' : ' days'));
    if (offer.description)
      pdf.font(FONT).fontSize(11).fillColor('#131d39').text(offer.description, { lineGap: 2 });
  }
  const url = sponsoringUrl(origin, kit.handle);
  pdf.moveDown().font(FONT).fontSize(10).fillColor('#354fd2').text(url, { link: url, underline: true });
  return finish();
}
export async function activity(db: DbLike, creator_id: string) {
  const items = await db.creator_episodes.findMany({
    where: { creator_id, published_at: { not: null } },
    orderBy: { published_at: 'desc' },
  });
  const groups = await db.episode_progress.groupBy({
    by: ['episode_id', 'guide'],
    where: { episode_id: { in: items.map((e) => e.id) } },
    _count: { _all: true, completed_at: true },
  });
  const counts = new Map(groups.map((x) => [x.episode_id + ':' + x.guide, x._count]));
  return items.map((row) => {
    const { content } = view(row);
    const count = counts.get(row.id + ':' + guideId(content));
    return { id: row.id, title: content.title, saved: count?._all ?? 0, completed: count?.completed_at ?? 0 };
  });
}
export async function studioKit(db: DbLike, c: creators): Promise<StudioKit> {
  const creator_id = c.id;
  const [setup, available, posts, apps, on, stats] = await Promise.all([
    db.creator_ecosystems.findUnique({
      where: { creator_id },
      select: {
        revision: true,
        pitch: true,
        listed: true,
        show_stats: true,
        show_audience: true,
        show_channels: true,
        package_ids: true,
        challenge_goal: true,
      },
    }),
    requestOffers(db, c),
    db.posts.findMany({
      where: { creator_id, status: 'published', deleted_at: null },
      orderBy: { published_at: 'desc' },
      select: { id: true, title: true, sponsor_name: true },
    }),
    db.creator_apps.findMany({
      where: { creator_id },
      select: { id: true, name: true, scopes: true, created_at: true, last_used_at: true },
      orderBy: { created_at: 'desc' },
    }),
    features(db, creator_id),
    activity(db, creator_id),
  ]);
  const jobs = await db.requests.findMany({
    where: {
      creator_id,
      request_type_id: { in: setup?.package_ids ?? [] },
      status: { not: 'awaiting_payment' },
    },
    select: { id: true, title: true, status: true, created_at: true },
    orderBy: { created_at: 'desc' },
    take: 30,
  });
  return {
    handle: c.handle,
    setup: setup ?? defaults,
    online: c.status === 'published',
    available,
    posts,
    inbox: on.has('inbox'),
    activity: stats,
    jobs: jobs.map((row) => ({ ...row, created_at: row.created_at.toISOString() })),
    apps: apps.map((row) => ({
      ...row,
      created_at: row.created_at.toISOString(),
      last_used_at: row.last_used_at?.toISOString() ?? null,
    })),
  };
}
