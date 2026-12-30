import { offerState, rulesOf } from '@aera/core/sales-rules';
import type { creators, DbLike, posts, Prisma } from '@aera/db';
import { isMark, opensLater, placeholderLines } from '@aera/core/page';
import type { PageLocale as Locale } from '@aera/core/translation';
import { teaserOf } from '@aera/core/rich-text';
import type { Env } from '../env';
import { guestsOf } from './guest-posts';
import { commentCounts, reactionCounts } from './comments';
import { postPrice, runningSales, salePrice } from './discount';
import { mediaView } from './media';
import { validEntitlement } from './library';
import { isRelease, memberTiers, soldFor } from './post-rules';
import type { PreviewSettings } from './sales';
import { currentPrices, priceView } from './prices';
import { byPrice, monthlyPrice, tierInclude } from './tiers';

const mediaParts = {
  media_captions: { orderBy: { created_at: 'asc' } },
  media_variants: { where: { kind: 'preview_clip' } },
} satisfies Prisma.media_assetsInclude;

export const postInclude = {
  post_blocks: { orderBy: { position: 'asc' } },
  post_media: { orderBy: { position: 'asc' }, include: { media_assets: { include: mediaParts } } },
  post_access_rules: { orderBy: { id: 'asc' } },
  prices: currentPrices,
  post_tags: { include: { tags: true } },
  collection_posts: true,
  // Von wem ein Gast-Beitrag stammt (P-4).
  guest_posts_guest_posts_creator_id_post_idToposts: {
    select: { creators_guest_posts_guest_idTocreators: { select: { name: true, status: true } } },
  },
  polls: {
    include: {
      poll_options: { orderBy: { position: 'asc' }, include: { _count: { select: { poll_votes: true } } } },
    },
  },
} satisfies Prisma.postsInclude;
export type PostRow = Prisma.postsGetPayload<{ include: typeof postInclude }>;

const tagNames = (post: PostRow) =>
  post.post_tags.map((t) => t.tags.name).sort((a, b) => a.localeCompare(b, 'de'));

const blockView = ({ kind, content, is_locked }: PostRow['post_blocks'][number]) => ({
  kind,
  content,
  is_locked,
});

/** Was jemand heute bezahlt. */
const pays = (price: ReturnType<typeof priceView>) => price.sale?.amount_minor ?? price.amount_minor;

/** Schema `Poll`. Das Ergebnis sieht, wer abgestimmt hat, und nach dem Ende jeder. */
export function pollView(poll: PostRow['polls'], mine: string[], always = false) {
  if (!poll) return null;
  const open = always || mine.length > 0 || isClosed(poll);
  return {
    question: poll.question,
    multiple_choice: poll.multiple_choice,
    closes_at: poll.closes_at,
    options: poll.poll_options.map((o) => ({
      id: o.id,
      label: o.label,
      votes: open ? o._count.poll_votes : null,
    })),
    my_option_ids: mine,
  };
}
export const isClosed = (poll: { closes_at: Date | null }) =>
  poll.closes_at !== null && poll.closes_at <= new Date();

/** Name des Gasts, solange es sein Konto gibt. */
const guestName = (post: PostRow) => {
  const guest =
    post.guest_posts_guest_posts_creator_id_post_idToposts?.creators_guest_posts_guest_idTocreators;
  return guest && guest.status !== 'deleted' ? guest.name : null;
};

/** Schema `PostDraft` aus openapi.yaml: alles, was der Editor braucht. */
export const draftView = (post: PostRow) => ({
  id: post.id,
  type: post.type,
  title: post.title,
  slug: post.slug,
  excerpt: post.excerpt,
  link_url: post.link_url,
  status: post.status,
  publish_at: post.publish_at,
  published_at: post.published_at,
  pinned: post.pinned_at !== null,
  blocks: post.post_blocks.map(blockView),
  media: post.post_media.map((m) => ({
    media: mediaView(m.media_assets),
    is_locked: m.is_locked,
    show_file_details: m.show_file_details,
    title: m.title,
    cover_media_id: m.cover_media_id,
  })),
  poll: pollView(post.polls, [], true),
  access: post.post_access_rules
    .filter((rule) => !isRelease(post, rule))
    .map(({ kind, tier_id, available_from }) => ({ kind, tier_id, available_from })),
  sales_rules: rulesOf(post),
  prices: post.prices.map((price) => priceView(price)),
  locked_visibility: post.locked_visibility,
  preview_settings: post.preview_settings,
  lock_message: post.lock_message,
  comments_enabled: post.comments_enabled,
  send_as_email: post.send_as_email,
  tags: tagNames(post),
  collection_ids: post.collection_posts.map((c) => c.collection_id),
  seo_title: post.seo_title,
  seo_description: post.seo_description,
  updated_at: post.updated_at,
  guest_name: guestName(post),
});

/** Wer die Seite ansieht. In der Vorschau spielt der Creator eine Rolle, ohne dass es sie als Konto gibt. */
export type Viewer =
  | { kind: 'visitor' | 'follower' }
  | { kind: 'tier'; tierId: string }
  | { kind: 'user'; userId: string | null };

/** Öffnen sich zwei Wege gleichzeitig, zählt der weitere. */
const reach = (rule: { kind: string }) => ['public', 'follower', 'tier'].indexOf(rule.kind);

type Access = 'public' | 'follower' | 'tier' | 'purchase' | 'owner';

/** Entscheidet je Beitrag, ob ihn die Person lesen darf, und nennt den Grund. */
export async function readable(
  db: DbLike,
  creator: creators,
  rows: Pick<PostRow, 'id' | 'post_access_rules'>[],
  viewer: Viewer,
) {
  const result = new Map<string, Access>();
  const rule = (post: (typeof rows)[number], kind: string, tierId?: string) =>
    post.post_access_rules.some(
      (r) => r.kind === kind && (!tierId || r.tier_id === tierId) && !opensLater(r),
    );
  if (viewer.kind !== 'user') {
    for (const post of rows) {
      if (rule(post, 'public')) result.set(post.id, 'public');
      else if (viewer.kind !== 'visitor' && rule(post, 'follower')) result.set(post.id, 'follower');
      else if (viewer.kind === 'tier' && rule(post, 'tier', viewer.tierId)) result.set(post.id, 'tier');
    }
    return result;
  }
  const { userId } = viewer;
  if (!rows.length) return result;
  // Nur can_access öffnet einen Beitrag. Für die Anzeige zählt die tatsächlich wirksame Regel.
  const allowed = await db.$queryRaw<{ id: string; reason: Access }[]>`
    select p.id, coalesce((
      select r.kind from post_access_rules r
      where r.post_id = p.id and p.status = 'published' and c.status = 'published'
        and (r.available_from is null or r.available_from <= now())
        and (
          r.kind = 'public'
          or (c.owner_user_id <> ${userId}::uuid and (
            (r.kind = 'tier' and exists (select 1 from entitlements e
              where e.user_id = ${userId}::uuid and e.resource_type = 'tier' and e.resource_id = r.tier_id and ${validEntitlement}))
            or (r.kind = 'follower' and (
              exists (select 1 from follows f where f.creator_id = p.creator_id and f.user_id = ${userId}::uuid and f.unfollowed_at is null)
              or exists (select 1 from entitlements e
                where e.creator_id = p.creator_id and e.user_id = ${userId}::uuid and e.resource_type = 'tier' and ${validEntitlement})
            ))
          ))
        )
      order by case r.kind when 'public' then 1 when 'tier' then 2 else 3 end
      limit 1
    ), case when c.owner_user_id = ${userId}::uuid then 'owner' else 'purchase' end) as reason
    from posts p join creators c on c.id = p.creator_id
    where p.creator_id = ${creator.id}::uuid and p.id = any(${rows.map((r) => r.id)}::uuid[]) and can_access(${userId}::uuid, 'post', p.id)`;
  for (const { id, reason } of allowed) result.set(id, reason);
  return result;
}

const LABELS = {
  de: {
    locked: 'Gesperrter Inhalt',
    follow: 'Kostenlos folgen',
    join: 'Mitglied werden',
    buy: 'Freischalten',
    rent: 'Leihen',
  },
  en: {
    locked: 'Locked content',
    follow: 'Follow for free',
    join: 'Become a member',
    buy: 'Unlock',
    rent: 'Rent',
  },
  es: {
    locked: 'Contenido bloqueado',
    follow: 'Seguir gratis',
    join: 'Hazte miembro',
    buy: 'Desbloquear',
    rent: 'Alquilar',
  },
  fr: {
    locked: 'Contenu verrouillé',
    follow: 'Suivre gratuitement',
    join: 'Devenir membre',
    buy: 'Déverrouiller',
    rent: 'Louer',
  },
  it: {
    locked: 'Contenuto bloccato',
    follow: 'Segui gratis',
    join: 'Diventa membro',
    buy: 'Sblocca',
    rent: 'Noleggia',
  },
  nl: {
    locked: 'Vergrendelde inhoud',
    follow: 'Gratis volgen',
    join: 'Lid worden',
    buy: 'Ontgrendelen',
    rent: 'Huren',
  },
  pt: {
    locked: 'Conteúdo bloqueado',
    follow: 'Seguir grátis',
    join: 'Tornar-se membro',
    buy: 'Desbloquear',
    rent: 'Alugar',
  },
};

/** Schema `PostView` aus openapi.yaml. Gesperrtes steht nur als Vorschau darin. */
export async function postViews(
  db: DbLike,
  env: Env,
  creator: creators,
  rows: PostRow[],
  viewer: Viewer,
  locale: Locale,
) {
  const access = await readable(db, creator, rows, viewer);
  const [guests, reactions, comments] = await Promise.all([
    guestsOf(
      db,
      env,
      rows.filter(guestName).map((r) => r.id),
    ),
    reactionCounts(db, 'post_id', [...access.keys()], viewer.kind === 'user' ? viewer.userId : null),
    commentCounts(
      db,
      rows.filter((r) => r.comments_enabled).map((r) => r.id),
    ),
  ]);
  const votes =
    viewer.kind === 'user' && viewer.userId && rows.some((r) => r.polls)
      ? await db.poll_votes.findMany({
          where: { user_id: viewer.userId, post_id: { in: rows.map((r) => r.id) } },
        })
      : [];
  const played = rows.flatMap((r) =>
    r.post_media.filter((m) => ['audio', 'video'].includes(m.media_assets.kind)),
  );
  const heard =
    viewer.kind === 'user' && viewer.userId && played.length
      ? await db.content_progress.findMany({
          where: {
            user_id: viewer.userId,
            media_id: { in: played.map((m) => m.media_id) },
            completed_at: null,
          },
        })
      : [];
  const labels = LABELS[locale];
  const userId = viewer.kind === 'user' ? viewer.userId : null;
  const purchases = [...access].filter(([, why]) => why === 'purchase').map(([id]) => id);
  const now = new Date();
  const [sold, member, rented] = await Promise.all([
    soldFor(db, rows),
    viewer.kind === 'tier' ? [viewer.tierId] : memberTiers(db, creator.id, userId),
    userId && purchases.length
      ? db.entitlements.findMany({
          where: {
            user_id: userId,
            creator_id: creator.id,
            revoked_at: null,
            starts_at: { lte: now },
            OR: [
              {
                resource_type: 'post',
                resource_id: { in: purchases },
                OR: [{ ends_at: null }, { ends_at: { gt: now } }],
              },
              { resource_type: 'pass', ends_at: { gt: now } },
            ],
          },
          select: { resource_type: true, resource_id: true, ends_at: true },
        })
      : [],
  ]);
  /** Ein unbefristeter Kauf bleibt bestehen. Sonst reicht der längste noch gültige Zugang (V-12). */
  const accessEnds = (post: PostRow) => {
    const inPass = post.status === 'published' && rulesOf(post).in_pass;
    const mine = rented.filter((e) => (e.resource_type === 'pass' ? inPass : e.resource_id === post.id));
    if (!mine.length || mine.some((e) => !e.ends_at)) return null;
    return new Date(Math.max(...mine.map((e) => e.ends_at!.getTime())));
  };
  const priceOf = (post: PostRow) =>
    post.prices.find((p) => p.currency === creator.default_currency) ?? post.prices[0];
  /** Einzelkauf eines Beitrags, Schema `PostOffer`. */
  const offerOf = (post: PostRow) => {
    const price = priceOf(post);
    const single = post.post_access_rules.some((r) => r.kind === 'purchase' && !opensLater(r));
    if (!price || !single || access.get(post.id) === 'public') return null;
    const rules = rulesOf(post);
    const count = sold.get(post.id) ?? 0;
    return {
      state: offerState(rules, count),
      left: rules.quantity === null ? null : Math.max(0, rules.quantity - count),
      ends_at: rules.offer_ends_at,
      access_hours: rules.access_hours,
      giftable: rules.giftable,
      currency: price.currency,
    } as const;
  };
  const sales = rows.some((r) => !access.has(r.id)) ? await runningSales(db, creator.id) : [];
  const tiers = rows.some((r) => !access.has(r.id))
    ? (
        await db.tiers.findMany({
          where: { creator_id: creator.id, status: 'published' },
          include: tierInclude,
        })
      ).sort(byPrice(creator.default_currency))
    : [];

  const previewOf = (post: PostRow) => (post.preview_settings ?? creator.preview_defaults) as PreviewSettings;
  /** Vor dem Milchglas zählt, was der Creator zeigen will (M-7). */
  const countShown = (post: PostRow) =>
    access.has(post.id) ||
    (post.locked_visibility === 'blurred' && previewOf(post).show.includes('comment_count'));

  /** Ein Video, das der Worker noch umwandelt, erscheint erst danach. */
  const shown = (post: PostRow) =>
    post.post_media.filter((m) => m.media_assets.kind !== 'video' || m.media_assets.status === 'ready');

  /** Setzt keine Marke die Grenze, ist je nach Einstellung der Anfang des Textes frei (M-7). */
  const teaser = (post: PostRow) =>
    teaserOf(post.post_blocks, post.post_blocks.some(isMark) ? 0 : previewOf(post).teaser_length);

  const bestPrice = (post: PostRow, price: PostRow['prices'][number]) =>
    postPrice(creator, post, price, { sales, sold: sold.get(post.id) ?? 0, mine: member, locale });

  const locked = (post: PostRow) => {
    const now = post.post_access_rules.filter((r) => !opensLater(r));
    const [next] = post.post_access_rules
      .filter(opensLater)
      .sort((a, b) => a.available_from!.getTime() - b.available_from!.getTime() || reach(a) - reach(b));
    const media = shown(post).filter((m) => m.is_locked);
    const follow = now.some((r) => r.kind === 'follower');
    const tier = tiers.find((t) => now.some((r) => r.tier_id === t.id));
    const monthly = tier && monthlyPrice(tier, creator.default_currency);
    const offer = offerOf(post);
    const single = offer?.state === 'open' && priceOf(post);
    // Gezeigt wird der günstigste Weg (M-9). Einmal kaufen geht bei gleichem Preis vor.
    const once = single && priceView(single, bestPrice(post, single));
    const joined = monthly && priceView(monthly, salePrice(sales, { kind: 'tier', id: tier.id }, monthly));
    const buy = once && (!joined || pays(once) <= pays(joined));
    // «Nur Titel» verrät weder Bild noch Umfang (M-8).
    const glass = post.locked_visibility === 'blurred';
    const { show } = previewOf(post);
    const clip = glass && media.find((m) => m.media_assets.media_variants.length);
    const count = glass && show.includes('media_count');
    return {
      blurred_images: media
        .filter((m) => glass && m.media_assets.kind === 'image')
        .map(({ media_id, media_assets: { width, height } }) => ({
          media_id,
          url: `${env.WEB_ORIGIN}/v1/images/${media_id}/blur`,
          width,
          height,
          alt: null,
        })),
      // Auch hinter Milchglas: Die Adresse des Bildes liefert ohne Zugang nur die unkenntliche Fassung.
      // Ein Video ohne Cover zeigt sein Standbild.
      cover_media_id:
        (glass &&
          media
            .map((m) => m.cover_media_id ?? (m.media_assets.kind === 'video' ? m.media_id : null))
            .find(Boolean)) ||
        null,
      placeholder_line_lengths: glass
        ? placeholderLines(
            post.post_blocks.some(isMark)
              ? post.post_blocks.filter((b) => b.is_locked).map((b) => b.char_count)
              : teaser(post).hidden,
          )
        : [],
      hidden_media_count: count ? media.length : 0,
      duration_ms:
        glass && show.includes('duration')
          ? media.reduce((sum, m) => sum + Number(m.media_assets.duration_ms ?? 0), 0) || null
          : null,
      files: media
        .filter((m) => count && m.media_assets.kind === 'file')
        .map(({ show_file_details: show, title, media_assets: file }) => ({
          name: show ? (title ?? file.file_name) : null,
          mime_type: show ? file.mime_type : null,
          size_bytes: show ? Number(file.size_bytes) : null,
        })),
      preview_clip_url: clip ? `${env.WEB_ORIGIN}/v1/media/${clip.media_id}/preview` : null,
      message: post.lock_message,
      accessible_label: labels.locked,
      in_pass: rulesOf(post).in_pass,
      opens: next
        ? {
            at: next.available_from!,
            kind: next.kind,
            tier_name: tiers.find((t) => t.id === next.tier_id)?.name ?? null,
          }
        : null,
      cheapest_offer: follow
        ? { kind: 'follow', tier_id: null, price: null, action_label: labels.follow }
        : buy
          ? {
              kind: 'purchase',
              tier_id: null,
              price: once,
              action_label: rulesOf(post).access_hours ? labels.rent : labels.buy,
            }
          : tier
            ? {
                kind: 'tier',
                tier_id: tier.id,
                price: joined ?? null,
                action_label: labels.join,
              }
            : null,
    };
  };

  return rows.map((post) => {
    const reason = access.get(post.id) ?? null;
    const open = <T extends { is_locked: boolean }>(items: T[]) =>
      reason ? items : post.locked_visibility === 'blurred' ? items.filter((item) => !item.is_locked) : [];
    return {
      id: post.id,
      creator_id: post.creator_id,
      type: post.type,
      title: post.title,
      slug: post.slug,
      ...(post.sponsor_name && { sponsor_name: post.sponsor_name }),
      guest: guests.get(post.id) ?? null,
      excerpt: reason || post.locked_visibility === 'blurred' ? post.excerpt : null,
      link_url: reason ? post.link_url : null,
      published_at: post.published_at ?? post.created_at,
      pinned: post.pinned_at !== null,
      has_access: reason !== null,
      access_reason: reason,
      access_ends_at: reason === 'purchase' ? accessEnds(post) : null,
      offer: offerOf(post),
      blocks: [
        ...(!reason && post.locked_visibility === 'blurred'
          ? teaser(post).shown.map((block) => ({ ...block, is_locked: false }))
          : []),
        ...open(post.post_blocks.filter((b) => !isMark(b))).map(blockView),
      ],
      media: open(shown(post)).map((m) => ({
        ...mediaView(m.media_assets),
        title: m.title,
        cover_media_id: m.cover_media_id,
        progress_ms: Number(heard.find((h) => h.media_id === m.media_id)?.position_ms ?? 0),
      })),
      poll: reason
        ? pollView(
            post.polls,
            votes.filter((v) => v.post_id === post.id).map((v) => v.option_id),
            reason === 'owner',
          )
        : null,
      locked: reason ? null : locked(post),
      tags: tagNames(post),
      reactions: reactions.get(post.id) ?? [],
      comment_count: post.comments_enabled && countShown(post) ? (comments.get(post.id) ?? 0) : null,
      comments_enabled: post.comments_enabled,
    };
  });
}

/** Einzelverkaufte Beiträge bleiben Käufern erhalten und lassen sich nur archivieren (AN-14). */
export const wasSold = async (db: DbLike, post: Pick<posts, 'id'>) =>
  (await db.entitlements.count({ where: { resource_type: 'post', resource_id: post.id } })) > 0 ||
  (await db.gifts.count({
    where: { post_id: post.id, order_items: { orders: { paid_at: { not: null } } } },
  })) > 0;
