import { isMark, opensLater } from '@aera/core/page';
import type { PostRow } from './posts';
import { invalidField } from './problem';

export const textOf = (block: { content: unknown }) => (block.content as { text?: string }).text ?? '';

export interface AccessRule {
  kind: string;
  tier_id?: string | null;
  available_from?: Date | string | null;
}
/** Darf den Beitrag jeder lesen, der die Seite öffnet? */
export const isPublic = (access: AccessRule[]) =>
  access.some((rule) => rule.kind === 'public' && !opensLater(rule));

/** Was ein Beitrag braucht, damit er erscheinen kann. */
export function requireComplete(post: PostRow) {
  if (!post.title) throw invalidField('title', 'missing', 'Ein Beitrag braucht einen Titel');
  const has = (kind: string) => post.post_media.some((m) => m.media_assets.kind === kind);
  if (['image', 'video', 'audio', 'file'].includes(post.type) && !has(post.type)) {
    throw invalidField('media', 'missing', 'Zu diesem Beitrag gehört eine Datei');
  }
  if (post.post_media.some((m) => m.media_assets.status === 'failed'))
    throw invalidField('media', 'failed', 'Ein Video liess sich nicht umwandeln');
  if (post.type === 'poll' && !post.polls) throw invalidField('poll', 'missing', 'Die Umfrage fehlt');
  const texts = post.post_blocks.filter((b) => !isMark(b));
  const whole = Boolean(post.polls || post.link_url);
  if (!texts.length && !post.post_media.length && !whole) {
    throw invalidField('blocks', 'missing', 'Ein Beitrag braucht Text oder ein Bild');
  }
  if (post.post_access_rules.some((r) => r.kind === 'purchase') && !post.prices.length) {
    throw invalidField('prices', 'missing', 'Ein einzeln verkaufter Beitrag braucht einen Preis');
  }
  // Umfrage und Link sind immer ganz gesperrt.
  if (
    !isPublic(post.post_access_rules) &&
    !whole &&
    ![...texts, ...post.post_media].some((part) => part.is_locked)
  ) {
    throw invalidField('blocks', 'nothing_locked', 'Vom Beitrag ist nichts gesperrt');
  }
}
