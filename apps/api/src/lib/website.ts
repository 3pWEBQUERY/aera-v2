import { formatLocale } from '@aera/core/translation';
import type { Platform } from '@aera/core/channels';
import {
  entriesFor,
  isSocialPostsShortcut,
  recommendationsFor,
  references,
  available,
  hubPaths,
  localTargets,
  managedAreas,
  website,
  type Destination,
  type PublishedWebsite,
  type Website,
  type SiteLink,
  type SocialProfile,
} from '@aera/core/website';
import type { creators, DbLike, Prisma } from '@aera/db';
import { commentCounts } from './comments';
import { features } from './creators';
import { excerptOf, forumRights } from './forum';
import { inboxSettings } from './inbox';
import { readable, type Viewer } from './posts';

const hubs = {
  posts: 'Beiträge',
  forum: 'Forum',
  chat: 'Chat',
  shop: 'Shop',
  courses: 'Kurse',
  club: 'Mitgliedschaft',
  links: 'Link-Seite',
};
type Audience = {
  viewer: Viewer;
  on: Set<string>;
  offers: boolean;
  hasPass?: boolean;
  messages?: boolean;
  forum?: boolean;
  chat?: boolean;
  where: Prisma.postsWhereInput | null;
  level: number;
  translate: (s: string) => string;
  locale?: string;
  wanted?: ReturnType<typeof references>;
  visiblePosts?: Prisma.Sql;
};

/** In der Rollen-Vorschau gelten die Leseregeln des Forums, ohne die Rechte des angemeldeten Inhabers. */
export function previewReadsForum(
  view: Exclude<Viewer, { kind: 'user' }>,
  rules: { kind: string; tier_id: string | null }[],
) {
  return rules.some(
    (r) =>
      r.kind === 'public' ||
      (view.kind !== 'visitor' && r.kind === 'follower') ||
      (view.kind === 'tier' && r.kind === 'tier' && r.tier_id === view.tierId),
  );
}

const cardMedia = {
  id: true,
  post_media: {
    where: {
      media_assets: { kind: { in: ['image', 'video', 'audio'] }, status: 'ready', deleted_at: null },
    },
    orderBy: { position: 'asc' },
    select: {
      media_id: true,
      media_assets: { select: { kind: true } },
      media_assets_post_media_creator_id_cover_media_idTomedia_assets: {
        select: { id: true, status: true, deleted_at: true },
      },
    },
  },
} satisfies Prisma.postsSelect;

/** Erst nach Sortierung und Begrenzung laden. Für Milchglas genügen die Medien-IDs, niemals der Text. */
async function postCards(db: DbLike, creator_id: string, targets: Destination[]) {
  const cards = new Map(targets.filter((d) => d.key.startsWith('post:')).map((d) => [d.key.slice(5), d]));
  if (!cards.size) return;
  const open: string[] = [];
  const locked: string[] = [];
  for (const [id, card] of cards) (card.locked ? locked : open).push(id);
  const where = { creator_id, status: 'published', deleted_at: null };
  const [rows, blurred] = await Promise.all([
    open.length
      ? db.posts.findMany({
          where: { ...where, id: { in: open } },
          select: {
            ...cardMedia,
            excerpt: true,
            post_blocks: {
              where: { kind: { in: ['paragraph', 'heading', 'list', 'quote'] } },
              select: { kind: true, content: true },
              orderBy: { position: 'asc' },
              take: 4,
            },
          },
        })
      : [],
    locked.length
      ? db.posts.findMany({
          where: { ...where, id: { in: locked }, locked_visibility: 'blurred' },
          select: cardMedia,
        })
      : [],
  ]);
  for (const row of rows) {
    const text = row.excerpt?.trim();
    cards.get(row.id)!.excerpt =
      excerptOf(text ? [{ kind: 'paragraph', content: { text } }] : row.post_blocks) || undefined;
  }
  for (const row of [...rows, ...blurred]) {
    const card = cards.get(row.id)!;
    // Wie in der Beitragsübersicht haben Fotos Vorrang vor Covern und Video-Standbildern.
    const media = row.post_media;
    const cover = media
      .map((m) => m.media_assets_post_media_creator_id_cover_media_idTomedia_assets)
      .find((c) => c?.status === 'ready' && !c.deleted_at);
    card[card.locked ? 'blurredImg' : 'img'] =
      media.find((m) => m.media_assets.kind === 'image')?.media_id ??
      cover?.id ??
      media.find((m) => m.media_assets.kind === 'video')?.media_id;
  }
}

async function postTargets(
  db: DbLike,
  c: creators,
  where: Prisma.postsWhereInput,
  view: Viewer | undefined,
  withTags: boolean,
  language?: string,
) {
  const creator_id = c.id;
  const out: Destination[] = [];
  const rows = await db.posts.findMany({
    where,
    select: {
      id: true,
      title: true,
      slug: true,
      sponsor_name: true,
      locked_visibility: true,
      published_at: true,
      comments_enabled: true,
      post_access_rules: true,
      _count: { select: { reactions: true } },
      collection_posts: { select: { collection_id: true } },
    },
    orderBy: [{ published_at: 'desc' }, { id: 'desc' }],
  });
  const [rights, owner] = await Promise.all([
    view ? readable(db, c, rows, view) : null,
    rows.length
      ? db.users.findUniqueOrThrow({ where: { id: c.owner_user_id }, select: { time_zone: true } })
      : null,
  ]);
  // Der Kalendertag gehört zur Zeitzone des Creators. Die Schreibweise folgt der Seitensprache.
  const locale = formatLocale(language ?? c.locale);
  const date =
    owner &&
    new Intl.DateTimeFormat(locale, {
      timeZone: owner.time_zone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  const dateLabel =
    owner && new Intl.DateTimeFormat(locale, { timeZone: owner.time_zone, day: 'numeric', month: 'long' });
  const comments = await commentCounts(
    db,
    rows.filter((p) => p.comments_enabled && (!rights || rights.has(p.id))).map((p) => p.id),
  );
  // Suche und Empfehlungen benötigen Schlagwörter nur für tatsächlich lesbare Beiträge.
  const tags = new Map<string, string[]>();
  if (withTags && rows.length) {
    const postIds = rows.filter((p) => !rights || rights.has(p.id)).map((p) => p.id);
    for (const tag of await db.post_tags.findMany({
      where: { creator_id, post_id: { in: postIds } },
      select: { post_id: true, tags: { select: { name: true } } },
    })) {
      tags.set(tag.post_id, [...(tags.get(tag.post_id) ?? []), tag.tags.name]);
    }
  }
  const visibleCollections = new Set<string>();
  for (const p of rows) {
    const locked = !!rights && !rights.has(p.id);
    if (locked && p.locked_visibility === 'hidden') continue;
    const parents = p.collection_posts.map((e) => {
      visibleCollections.add(e.collection_id);
      return 'collection:' + e.collection_id;
    });
    out.push({
      key: 'post:' + p.id,
      title: p.title,
      sponsor_name: p.sponsor_name ?? undefined,
      path: '/beitrag/' + p.slug,
      group: 'Beiträge',
      locked,
      parents,
      tags: tags.get(p.id),
      desc: p.published_at ? date?.format(p.published_at) : undefined,
      dateLabel: p.published_at ? dateLabel?.format(p.published_at) : undefined,
      likes: locked ? undefined : p._count.reactions,
      comments: !locked && p.comments_enabled ? (comments.get(p.id) ?? 0) : undefined,
    });
  }
  return { out, visibleCollections };
}

/** Gleiche Sichtbarkeit wie im Archiv. Erst die ausgewählten Karten erhalten Bilder und Auszüge. */
export async function recommendedPosts(
  db: DbLike,
  creator: creators,
  viewer: Viewer,
  where: Prisma.postsWhereInput,
  current: string,
  locale?: string,
) {
  const { out } = await postTargets(db, creator, where, viewer, true, locale);
  const result = recommendationsFor(out, current);
  const cards = [...new Set([...result.similar, ...result.popular])];
  await postCards(db, creator.id, cards);
  for (const card of cards) {
    delete card.tags;
    delete card.parents;
  }
  return result;
}

// Nur aus dem aktuellen Mandanten auflösen. Der Entwurf enthält weder Zugriffstoken noch fertige Inhaltskopien.
export async function destinations(db: DbLike, c: creators, a?: Audience): Promise<Destination[]> {
  const creator_id = c.id,
    on = a?.on ?? (await features(db, c.id)),
    offers = a?.offers ?? true;
  const out: Destination[] = [];
  const requested = (prefix: string) =>
    a?.wanted
      ? [...a.wanted.keys].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length))
      : undefined;
  const include = (prefix: string) =>
    !a?.wanted || a.wanted.automatic.has(prefix) || !!requested(prefix)?.length;
  const only = (prefix: string) =>
    a?.wanted && !a.wanted.automatic.has(prefix) ? { id: { in: requested(prefix) } } : {};

  const t = a?.translate ?? ((s: string) => s);
  const add = (k: keyof typeof hubs) =>
    out.push({ key: 'hub:' + k, title: hubs[k], path: '/' + hubPaths[k], group: 'Bereiche' });
  if (on.has('posts')) add('posts');
  const boards =
    on.has('forum') && (include('board:') || include('thread:') || include('room:'))
      ? await db.forums.findMany({
          where: { creator_id, deleted_at: null },
          select: {
            id: true,
            name: true,
            slug: true,
            description: true,
            icon: true,
            cover_media_id: true,
            kind: true,
            titles_public: true,
            forum_access_rules: { where: { action: 'read' }, select: { kind: true, tier_id: true } },
          },
          orderBy: [{ position: 'asc' }, { id: 'asc' }],
        })
      : [];
  if (a?.forum ?? boards.some((b) => b.kind === 'forum')) add('forum');
  if (a?.chat ?? boards.some((b) => b.kind === 'chat')) add('chat');
  if (on.has('shop') && offers) add('shop');
  if (on.has('courses') && offers) add('courses');
  // Zeitpässe gehören zu den Beiträgen und können das einzige Angebot der Seite sein.
  if (
    offers &&
    (on.has('memberships') ||
      on.has('tips') ||
      on.has('inbox') ||
      (on.has('posts') &&
        (a?.hasPass ?? (await db.passes.count({ where: { creator_id, status: 'published' } })))))
  )
    add('club');
  if (await db.pages.count({ where: { creator_id, kind: 'links', slug: '' } })) add('links');
  if (a?.messages ?? (on.has('inbox') && (await inboxSettings(db, creator_id)).who_can_write !== 'nobody'))
    out.push({ key: 'hub:message', title: 'Kontakt', path: '/nachricht/' + c.handle, group: 'Bereiche' });
  const view = a?.viewer;
  if (on.has('posts') && (!a || a.where) && (include('post:') || include('collection:'))) {
    // Für Profil-Highlights reicht pro Sammlung der erste sichtbare Beitrag.
    // Auch sehr grosse Sammlungen dürfen den Website-Aufruf nicht zum Katalog machen.
    const collectionIds = requested('collection:');
    const compact =
      a?.visiblePosts &&
      a.wanted &&
      !a.wanted.automatic.has('post:') &&
      !a.wanted.automatic.has('collection:');
    const covers =
      a?.visiblePosts && collectionIds?.length
        ? await db.$queryRaw<{ collection_id: string; post_id: string }[]>`
      select c.id as collection_id, item.post_id from collections c
      cross join lateral (
        select cp.post_id from collection_posts cp join posts p on p.id=cp.post_id
        where cp.collection_id=c.id and ${a.visiblePosts}
        order by cp.position, cp.post_id limit 1
      ) item where c.creator_id=${creator_id}::uuid and c.id=any(${collectionIds}::uuid[])`
        : [];
    const posts = await postTargets(
      db,
      c,
      {
        ...(a?.where ?? { creator_id, status: 'published', deleted_at: null }),
        ...(compact
          ? { id: { in: [...(requested('post:') ?? []), ...covers.map((r) => r.post_id)] } }
          : !include('collection:') && only('post:')),
      },
      view,
      !a?.wanted,
      a?.locale,
    );
    for (const post of posts.out) out.push(post);
    const { visibleCollections } = posts;
    const collections = include('collection:')
      ? await db.collections.findMany({
          where: { creator_id, ...only('collection:') },
          select: { id: true, title: true, slug: true },
          orderBy: { position: 'asc' },
        })
      : [];
    const coverCards = new Map(
      covers.map(({ collection_id, post_id }) => [
        collection_id,
        posts.out.find((d) => d.key === 'post:' + post_id),
      ]),
    );
    const coverIds = new Set(coverCards.values());
    if (coverIds.size)
      await postCards(
        db,
        creator_id,
        posts.out.filter((d) => coverIds.has(d)),
      );
    for (const row of collections)
      if (!a || visibleCollections.has(row.id))
        out.push({
          key: 'collection:' + row.id,
          title: row.title,
          path: '/?sammlung=' + encodeURIComponent(row.slug),
          group: 'Sammlungen',
          img: coverCards.get(row.id)?.img,
        });
  }
  if (boards.length) {
    const reader = view?.kind === 'user' ? view.userId : null;
    const rights = await forumRights(
      db,
      { readerId: reader, userId: reader, role: reader ? 'fan' : 'visitor' },
      boards.map((b) => b.id),
    );
    const allowed = new Map<string, boolean>();
    for (const b of boards) {
      const read =
        !view ||
        (view.kind === 'user' ? !!rights.get(b.id)?.read : previewReadsForum(view, b.forum_access_rules));
      if (!read && !b.titles_public) continue;
      const chat = b.kind === 'chat';
      if (!chat) allowed.set(b.id, read);
      out.push({
        key: (chat ? 'room:' : 'board:') + b.id,
        title: b.name,
        path: (chat ? '/chat/' : '/forum/') + b.slug,
        group: chat ? 'Chat' : 'Forum',
        ...(chat && read && b.icon && { roomIcon: b.icon }),
        ...(chat &&
          !read && {
            roomAccess: b.forum_access_rules.some((rule) => rule.kind === 'follower') ? 'follower' : 'member',
          }),
        desc: read ? (b.description ?? undefined) : undefined,
        img: read ? (b.cover_media_id ?? undefined) : undefined,
        locked: !read,
      });
    }
    if (allowed.size && include('thread:')) {
      const rows = await db.forum_threads.findMany({
        where: {
          creator_id,
          ...only('thread:'),
          forum_id: { in: [...allowed.keys()] },
          status: 'visible',
          deleted_at: null,
          post_id: null,
          type: { not: 'chat' },
        },
        select: {
          id: true,
          forum_id: true,
          title: true,
          slug: true,
          forums: { select: { name: true, slug: true } },
        },
        orderBy: { id: 'desc' },
      });
      for (const r of rows)
        out.push({
          key: 'thread:' + r.id,
          title: r.title,
          path: '/forum/' + r.forums.slug + '/' + r.slug,
          desc: r.forums.name,
          group: 'Diskussionen',
          parents: ['board:' + r.forum_id],
          locked: !allowed.get(r.forum_id),
        });
    }
  }
  if (offers && on.has('memberships') && include('tier:'))
    for (const tier of await db.tiers.findMany({
      where: { creator_id, status: 'published', ...only('tier:') },
      select: { id: true, name: true },
      orderBy: { rank: 'asc' },
    }))
      out.push({
        key: 'tier:' + tier.id,
        title: t(tier.name),
        path: '/mitgliedschaft#stufe-' + tier.id,
        group: 'Mitgliedschaften',
      });
  const select = { id: true, name: true, slug: true, cover_media_id: true };
  if (offers && on.has('shop') && include('product:'))
    for (const r of await db.products.findMany({
      where: { creator_id, ...only('product:'), status: 'published', deleted_at: null },
      select,
      orderBy: { id: 'desc' },
    }))
      out.push({
        key: 'product:' + r.id,
        title: t(r.name),
        path: '/produkt/' + r.slug,
        group: 'Produkte',
        img: r.cover_media_id ?? undefined,
      });
  if (offers && on.has('courses') && include('course:'))
    for (const r of await db.courses.findMany({
      where: { creator_id, ...only('course:'), status: 'published' },
      select,
      orderBy: { id: 'desc' },
    }))
      out.push({
        key: 'course:' + r.id,
        title: t(r.name),
        path: '/kurs/' + r.slug,
        group: 'Kurse',
        img: r.cover_media_id ?? undefined,
      });
  if (!a?.wanted) await postCards(db, creator_id, out);
  return out;
}

export function project(
  site: Website,
  targets: Destination[],
  level: number,
  t: (v: string) => string,
  live: { platform: Platform }[] = [],
) {
  const managed = managedAreas(site);
  const pages = site.pages
    .map((p) => ({
      ...p,
      name: t(p.name),
      // Ohne Stream oder sichtbare Chat-Kanäle entfallen auch die zugehörigen Sprungziele.
      blocks: p.blocks.filter(
        (b) =>
          b.visible &&
          (b.level ?? 0) <= level &&
          (b.kind !== 'live' || live.some((c) => !b.streamPlatform || c.platform === b.streamPlatform)) &&
          (!['rooms', 'post'].includes(b.kind) || entriesFor(b, targets).length > 0),
      ),
    }))
    .filter((p) => p.id === 'home' || p.blocks.length);
  const visible = new Set([...localTargets({ ...site, pages }), ...targets].map((d) => d.key));
  const keep = (k?: string) => available(k, visible);
  function profile(s: SocialProfile): SocialProfile {
    const board = targets.find(
      (d) => d.key.startsWith('board:') && !d.locked && (!s.board || d.key === s.board),
    );
    const tabs = s.tabs
      .filter(
        (tab) =>
          (tab.level ?? 0) <= level &&
          (tab.key !== 'club' || board) &&
          (tab.key !== 'chat' || targets.some((d) => d.key.startsWith('room:') && !d.locked)) &&
          (tab.key !== 'live' || live.length),
      )
      .map((tab) => ({ ...tab, label: tab.label ? t(tab.label) : undefined }));
    return {
      ...s,
      tabs,
      hiddenPosts: undefined,
      board: tabs.some((tab) => tab.key === 'club') ? board?.key : undefined,
      highlights: s.highlights.filter(keep),
      crops: s.crops?.filter((c) => keep(c.post)),
      start: tabs.some((tab) => tab.key === s.start) ? s.start : (tabs[0]?.key ?? 'gallery'),
    };
  }
  const links = (list: SiteLink[]) =>
    list.filter((l) => !l.hidden && keep(l.target)).map((l) => ({ ...l, label: t(l.label) }));
  return {
    ...site,
    ...(managed.length && { managedAreas: managed }),
    footerTitle: site.footerTitle ? t(site.footerTitle) : undefined,
    footerText: site.footerText ? t(site.footerText) : undefined,
    nav: links(site.nav),
    foot: links(site.foot),
    pages: pages.map((p) => ({
      ...p,
      blocks: p.blocks.map((b) => ({
        ...b,
        ...(b.social && { social: profile(b.social) }),
        alt: b.alt ? t(b.alt) : undefined,
        title: t(b.title),
        galleryAlts: b.galleryAlts?.map((alt) => (alt ? t(alt) : alt)),
        text: b.text ? t(b.text) : undefined,
        kicker: b.kicker ? t(b.kicker) : undefined,
        bookButton: b.bookButton ? t(b.bookButton) : undefined,
        entries: b.entries?.map((e) => ({
          heading: t(e.heading),
          body: b.kind === 'faq' ? t(e.body) : e.body,
        })),
        items: b.items ? links(b.items) : undefined,
        chosen: b.chosen?.filter(keep),
        ...(b.filter && !keep(b.filter) ? { filter: undefined, order: 'manual' as const, chosen: [] } : {}),
        ...(!b.button || isSocialPostsShortcut(b) || !keep(b.target)
          ? { target: undefined, button: undefined }
          : { button: t(b.button) }),
        ...(!b.second || !keep(b.secondTarget)
          ? { second: undefined, secondTarget: undefined }
          : { second: t(b.second) }),
      })),
    })),
  };
}

export async function liveWebsite(
  db: DbLike,
  c: creators,
  a: Audience,
  listed: () => Promise<{ where: Prisma.postsWhereInput; visible: Prisma.Sql } | null>,
  live: { platform: Platform }[],
): Promise<PublishedWebsite | undefined> {
  const row = await db.creator_websites.findUnique({
    where: { creator_id: c.id },
    select: { live: true, aliases: true },
  });
  if (!row?.live) return;
  const parsed = website.safeParse(row.live);
  if (!parsed.success) return;
  const source = parsed.data;
  const wanted = references({
    ...source,
    pages: source.pages.map((p) => ({ ...p, blocks: p.blocks.filter((b) => (b.level ?? 0) <= a.level) })),
  });
  const needPosts =
    wanted.automatic.has('post:') ||
    [...wanted.keys].some((k) => k.startsWith('post:') || k.startsWith('collection:'));
  const listing = needPosts ? await listed() : null;
  const targets = await destinations(db, c, {
    ...a,
    wanted,
    where: listing?.where ?? null,
    visiblePosts: listing?.visible,
  });
  const site = project(parsed.data, targets, a.level, a.translate, live);
  const aliases = Object.fromEntries(
    Object.entries(row.aliases as Record<string, string>).filter(([, id]) =>
      site.pages.some((p) => p.id === id),
    ),
  );
  // Nur die tatsächlich verlinkten oder angezeigten Inhalte an den Browser geben.
  // Ein Bildausschnitt braucht nur die bereits geprüfte Beitrags-ID.
  const { keys, automatic } = references(site, { includeCrops: false });
  for (const p of site.pages)
    for (const b of p.blocks) for (const d of entriesFor(b, targets)) keys.add(d.key);
  const visible = targets.filter(
    (d) =>
      keys.has(d.key) ||
      d.key.startsWith('hub:') ||
      (automatic.has('room:') && d.key.startsWith('room:') && !d.locked),
  );
  await postCards(db, c.id, visible);
  return { site, targets: visible, aliases };
}
