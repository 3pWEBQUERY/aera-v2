import type { creators, DbLike, posts, Prisma } from '@aera/db';
import type { Locale } from '@aera/core/queues';
import type { Env } from '../env';
import { mediaView } from './media';
import { priceView } from './prices';
import { byPrice, monthlyPrice, tierInclude } from './tiers';

export const postInclude = {
  post_blocks: { orderBy: { position: 'asc' } },
  post_media: { orderBy: { position: 'asc' }, include: { media_assets: true } },
  post_access_rules: { orderBy: { id: 'asc' } },
} satisfies Prisma.postsInclude;
export type PostRow = Prisma.postsGetPayload<{ include: typeof postInclude }>;

const blockView = ({ kind, content, is_locked }: PostRow['post_blocks'][number]) => ({
  kind,
  content,
  is_locked,
});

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
  })),
  poll: null,
  access: post.post_access_rules.map(({ kind, tier_id, available_from }) => ({
    kind,
    tier_id,
    available_from,
  })),
  prices: [],
  locked_visibility: post.locked_visibility,
  preview_settings: null,
  lock_message: post.lock_message,
  comments_enabled: post.comments_enabled,
  send_as_email: post.send_as_email,
  tags: [],
  collection_ids: [],
  seo_title: post.seo_title,
  seo_description: post.seo_description,
  updated_at: post.updated_at,
});

/** Wer die Seite ansieht. In der Vorschau spielt der Creator eine Rolle, ohne dass es sie als Konto gibt. */
export type Viewer =
  | { kind: 'visitor' | 'follower' }
  | { kind: 'tier'; tierId: string }
  | { kind: 'user'; userId: string | null };

type Access = 'public' | 'follower' | 'tier' | 'purchase' | 'owner';

/** Entscheidet je Beitrag, ob ihn die Person lesen darf, und nennt den Grund. */
async function readable(db: DbLike, creator: creators, rows: PostRow[], viewer: Viewer) {
  const result = new Map<string, Access>();
  const rule = (post: PostRow, kind: string, tierId?: string) =>
    post.post_access_rules.some((r) => r.kind === kind && (!tierId || r.tier_id === tierId));
  if (viewer.kind !== 'user') {
    for (const post of rows) {
      if (rule(post, 'public')) result.set(post.id, 'public');
      else if (viewer.kind !== 'visitor' && rule(post, 'follower')) result.set(post.id, 'follower');
      else if (viewer.kind === 'tier' && rule(post, 'tier', viewer.tierId)) result.set(post.id, 'tier');
    }
    return result;
  }
  const { userId } = viewer;
  // Echte Zugriffe entscheidet nur can_access.
  const allowed = await db.$queryRaw<{ id: string }[]>`
    select id from posts where id = any(${rows.map((r) => r.id)}::uuid[]) and can_access(${userId}::uuid, 'post', id)`;
  for (const { id } of allowed) {
    const post = rows.find((r) => r.id === id)!;
    result.set(
      id,
      rule(post, 'public')
        ? 'public'
        : creator.owner_user_id === userId
          ? 'owner'
          : rule(post, 'tier')
            ? 'tier'
            : rule(post, 'follower')
              ? 'follower'
              : 'purchase',
    );
  }
  return result;
}

const LINE = 64;
const MAX_LINES = 12;
/** Länge der Platzhalterzeilen. Sie stammt aus der Zahl der Zeichen, nie aus dem Text (M-2). */
function placeholderLines(blocks: PostRow['post_blocks']) {
  const lines: number[] = [];
  for (const { char_count } of blocks) {
    for (let rest = char_count; rest > 0 && lines.length < MAX_LINES; rest -= LINE)
      lines.push(Math.min(rest, LINE));
  }
  return lines;
}

const LABELS = {
  de: { locked: 'Gesperrter Inhalt', follow: 'Kostenlos folgen', join: 'Mitglied werden' },
  en: { locked: 'Locked content', follow: 'Follow for free', join: 'Become a member' },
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
  const labels = LABELS[locale];
  const tiers = rows.some((r) => !access.has(r.id))
    ? (
        await db.tiers.findMany({
          where: { creator_id: creator.id, status: 'published' },
          include: tierInclude,
        })
      ).sort(byPrice(creator.default_currency))
    : [];

  const locked = (post: PostRow) => {
    const media = post.post_media.filter((m) => m.is_locked);
    const follow = post.post_access_rules.some((r) => r.kind === 'follower');
    const tier = tiers.find((t) => post.post_access_rules.some((r) => r.tier_id === t.id));
    const price = tier && monthlyPrice(tier, creator.default_currency);
    return {
      blurred_images: media
        .filter((m) => m.media_assets.kind === 'image')
        .map(({ media_id, media_assets: { width, height } }) => ({
          media_id,
          url: `${env.WEB_ORIGIN}/v1/images/${media_id}/blur`,
          width,
          height,
          alt: null,
        })),
      placeholder_line_lengths: placeholderLines(post.post_blocks.filter((b) => b.is_locked)),
      hidden_media_count: media.length,
      duration_ms: null,
      files: [],
      preview_clip_url: null,
      message: post.lock_message,
      accessible_label: labels.locked,
      cheapest_offer: follow
        ? { kind: 'follow', tier_id: null, price: null, action_label: labels.follow }
        : tier
          ? {
              kind: 'tier',
              tier_id: tier.id,
              price: price ? priceView(price) : null,
              action_label: labels.join,
            }
          : null,
    };
  };

  return rows.map((post) => {
    const reason = access.get(post.id) ?? null;
    const open = <T extends { is_locked: boolean }>(items: T[]) =>
      reason ? items : items.filter((item) => !item.is_locked);
    return {
      id: post.id,
      creator_id: post.creator_id,
      type: post.type,
      title: post.title,
      slug: post.slug,
      excerpt: post.excerpt,
      link_url: reason ? post.link_url : null,
      published_at: post.published_at ?? post.created_at,
      pinned: post.pinned_at !== null,
      has_access: reason !== null,
      access_reason: reason,
      blocks: open(post.post_blocks).map(blockView),
      media: open(post.post_media).map((m) => mediaView(m.media_assets)),
      poll: null,
      locked: reason ? null : locked(post),
      tags: [],
      reactions: [],
      comment_count: null,
      comments_enabled: post.comments_enabled,
    };
  });
}

/** Einzelverkaufte Beiträge bleiben Käufern erhalten und lassen sich nur archivieren (AN-14). */
export const wasSold = async (db: DbLike, post: Pick<posts, 'id'>) =>
  (await db.entitlements.count({ where: { resource_type: 'post', resource_id: post.id } })) > 0;
