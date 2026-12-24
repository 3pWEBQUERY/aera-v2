import { PRICE_MIN } from '@aera/core/onboarding';
import { isMark, lockBlocks, opensLater, placeholderLines } from '@aera/core/page';
import { teaserOf, textBlocks, trimText, type TextBlock } from '@aera/core/rich-text';
import { offerState, ruleName, rulePrice, type SalesRules } from '@aera/core/sales-rules';
import { parseChapters } from '@aera/core/video';
import type { Locale } from '@/messages';
import type {
  Caption,
  Creator,
  MediaItem,
  Poll,
  Price,
  PostBlock,
  PostDraft,
  PostView,
  PreviewSettings,
  Tier,
} from './types';
import { monthlyPrice } from '@/components/area/offers';

/** Der Text zwischen den Paywall-Marken, abwechselnd frei und gesperrt. Ohne Marke ist es ein Teil. */
export function toParts(blocks: PostBlock[]): TextBlock[][] {
  const parts: PostBlock[][] = [[]];
  for (const block of blocks) {
    if (isMark(block)) parts.push([]);
    else parts.at(-1)!.push(block);
  }
  return parts.map(textBlocks);
}

export const toBlocks = (parts: TextBlock[][]): PostBlock[] =>
  parts.flatMap((part, i) => [
    ...(i ? [{ kind: i % 2 ? 'paywall_start' : 'paywall_end', content: {} }] : []),
    ...part.map(({ kind, content }) => ({ kind, content: trimText(content) })),
  ]);

export interface EditedImage {
  id: string;
  locked: boolean;
}
export interface Attachment extends Pick<
  MediaItem,
  'id' | 'file_name' | 'size_bytes' | 'duration_ms' | 'status'
> {
  kind: 'video' | 'audio' | 'file';
  /** Leer heisst: der Dateiname. */
  title: string;
  cover_media_id: string | null;
  locked: boolean;
  /** Nur bei Videos. */
  details?: VideoDetails;
}
export interface VideoDetails {
  /** Je Zeile ein Kapitel, so wie getippt. */
  chapters: string;
  preview_seconds: number | null;
  captions: Caption[];
  /** Kapitel oder Ausschnitt sind noch nicht gesichert. */
  edited?: boolean;
}
/** Durchscheint hinter Milchglas: das Cover, bei einem Video ohne Cover sein Standbild. */
const shines = (file: Attachment) => file.cover_media_id ?? (file.kind === 'video' ? file.id : null);
export type Role = 'visitor' | 'follower' | { tier: string };

/** Was jemand vom Beitrag sieht, so wie ihn die API nach dem Speichern ausliefert (V-5). Null: gar nichts. */
export function previewOf(
  post: {
    type: PostDraft['type'];
    title: string;
    tags: string[];
    parts: TextBlock[][];
    images: EditedImage[];
    files: Attachment[];
    showDetails: boolean;
    link: string | null;
    poll: Poll | null;
    access: { kind: string; tier_id?: string | null; available_from?: string | null }[];
    prices: Price[];
    rules: SalesRules;
    visibility: 'blurred' | 'title_only' | 'hidden';
    message: string;
    glass: PreviewSettings;
  },
  role: Role,
  creator: Creator,
  tiers: Tier[],
  locale: Locale,
): PostView | null {
  const rule = (kind: string, tier?: string) =>
    post.access.some((r) => r.kind === kind && (!tier || r.tier_id === tier) && !opensLater(r));
  const { rules } = post;
  // Ein Entwurf ist noch nicht erschienen, die Tage zählen darum ab jetzt.
  const next = rules.free_after_days
    ? {
        kind: 'public',
        tier_id: null,
        available_from: new Date(Date.now() + rules.free_after_days * 86_400_000).toISOString(),
      }
    : post.access.find(opensLater);
  const open = rule('public');
  const has_access =
    open || (role !== 'visitor' && rule('follower')) || (typeof role === 'object' && rule('tier', role.tier));
  if (!has_access && post.visibility === 'hidden') return null;

  const glass = post.visibility === 'blurred';
  const count = post.glass.show.includes('media_count');
  const blocks = lockBlocks(toBlocks(post.parts), open);
  // Ohne Marke ist je nach Einstellung der Anfang des Textes frei (M-7).
  const teaser = teaserOf(blocks, has_access || blocks.some(isMark) ? 0 : post.glass.teaser_length);
  const shown = <T>(items: T[], locked: (item: T) => boolean) =>
    has_access ? items : glass ? items.filter((item) => !locked(item)) : [];
  const shut = glass ? post.images.filter((image) => image.locked) : [];
  // Ein Video erscheint erst, wenn es umgewandelt ist.
  const files = post.files.filter((file) => file.kind !== 'video' || file.status === 'ready');
  const shutFiles = glass ? files.filter((file) => file.locked) : [];
  const monthly = tiers
    .filter((tier) => tier.status === 'published' && rule('tier', tier.id))
    .flatMap((tier) => monthlyPrice(tier, creator.default_currency) ?? [])
    .sort((a, b) => a.amount_minor - b.amount_minor)[0];
  const [normal] = post.prices;
  const special =
    normal?.model === 'fixed' &&
    rulePrice(
      rules,
      { amount_minor: normal.amount_minor, own_currency: true },
      { sold: 0, mine: typeof role === 'object' ? [role.tier] : [], least: PRICE_MIN },
    );
  const single: Price | undefined =
    normal && special
      ? { ...normal, sale: { ...special, name: ruleName(locale, rules, special), months: null } }
      : normal;
  const buy = single && (!monthly || single.amount_minor <= monthly.amount_minor);
  return {
    id: 'vorschau',
    type: post.type,
    title: post.title,
    tags: post.tags,
    slug: '',
    published_at: new Date().toISOString(),
    pinned: false,
    has_access,
    offer:
      normal && !open && rule('purchase')
        ? {
            state: offerState(rules, 0),
            left: rules.quantity,
            ends_at: rules.offer_ends_at,
            access_hours: rules.access_hours,
            giftable: rules.giftable,
            currency: normal.currency,
          }
        : null,
    blocks: [
      ...(glass ? teaser.shown : []),
      ...shown(
        blocks.filter((block) => !isMark(block)),
        (block) => block.is_locked,
      ),
    ],
    link_url: has_access ? post.link : null,
    // Reaktionen und Kommentare gibt es erst nach dem Erscheinen.
    reactions: [],
    comment_count: null,
    comments_enabled: true,
    poll: has_access ? post.poll : null,
    media: [
      ...shown(post.images, (image) => image.locked).map(({ id }) => ({
        id,
        kind: 'image' as const,
        file_name: '',
        size_bytes: 0,
        duration_ms: null,
      })),
      ...shown(files, (file) => file.locked).map((file) => ({
        ...file,
        title: file.title.trim() || null,
        chapters: parseChapters(file.details?.chapters ?? '', null) ?? [],
        captions: file.details?.captions,
      })),
    ].map((media) => ({ ...media, width: null, height: null, alt_text: null })),
    locked: has_access
      ? null
      : {
          blurred_images: shut.map(({ id }) => ({ media_id: id, blur: post.glass.blur })),
          cover_media_id: shutFiles.map(shines).find(Boolean) ?? null,
          cover_blur: post.glass.blur,
          in_pass: rules.in_pass,
          placeholder_line_lengths: glass
            ? placeholderLines(
                blocks.some(isMark)
                  ? blocks.filter((b) => b.is_locked).map((b) => b.content.text?.length ?? 0)
                  : teaser.hidden,
              )
            : [],
          hidden_media_count: count ? shut.length + shutFiles.length : 0,
          duration_ms:
            (post.glass.show.includes('duration') &&
              shutFiles.reduce((sum, file) => sum + (file.duration_ms ?? 0), 0)) ||
            null,
          files: shutFiles
            .filter((file) => count && file.kind === 'file')
            .map(({ title, file_name, size_bytes }) => ({
              name: post.showDetails ? title.trim() || file_name : null,
              size_bytes: post.showDetails ? size_bytes : null,
            })),
          message: post.message || null,
          opens: next
            ? {
                at: next.available_from!,
                kind: next.kind as 'public' | 'follower' | 'tier',
                tier_name:
                  tiers.filter((tier) => tier.status === 'published').find((tier) => tier.id === next.tier_id)
                    ?.name ?? null,
              }
            : null,
          cheapest_offer: rule('follower')
            ? { kind: 'follow', price: null }
            : buy
              ? { kind: 'purchase', price: single }
              : monthly
                ? { kind: 'tier', price: monthly }
                : null,
        },
  };
}
