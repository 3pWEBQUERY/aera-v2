import { titlePlace, type PostDetail, type PostDisplay } from '@aera/core/post-display';
import { glassPath, mediaPath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import { postDate } from '@/lib/post-time';
import type { PostDraft, PostView, Theme } from '@/lib/types';
import type { Locale, Messages } from '@/messages';
import { Icon, type IconName } from './icons';

/** Bild einer Kachel, solange der Beitrag kein eigenes hat. */
export const POST_ICONS: Record<PostDraft['type'], IconName> = {
  text: 'writing',
  image: 'art',
  video: 'video',
  audio: 'music',
  file: 'file',
  poll: 'poll',
  link: 'link',
};
/** Das erste Bild, sonst das erste Cover, sonst das Standbild des ersten Videos. */
export const firstImage = (media: { id: string; kind: string; cover_media_id?: string | null }[]) =>
  media.find((m) => m.kind === 'image')?.id ??
  media.find((m) => m.cover_media_id)?.cover_media_id ??
  media.find((m) => m.kind === 'video')?.id;
/** Was unkenntlich durchscheint. Die Stärke gilt für Bilder und Cover gleich. */
export const behindGlass = ({ locked }: PostView) =>
  locked?.blurred_images[0] ??
  (locked?.cover_media_id ? { media_id: locked.cover_media_id, blur: locked.cover_blur } : undefined);

/** Anfang des Textes: die Kurzfassung, sonst die ersten lesbaren Absätze. */
export const opening = ({ excerpt, blocks }: Pick<PostView, 'excerpt' | 'blocks'>) =>
  excerpt ??
  blocks
    .flatMap(({ content }) => ('text' in content && typeof content.text === 'string' ? content.text : []))
    .join(' ')
    .slice(0, 400);

const LANDSCAPE = 4 / 3;
/** Breite durch Höhe. Sehr schmale und sehr breite Bilder werden beschnitten, damit keine Reihe aus der Form fällt. */
export const shapeOf = (size?: { width?: number | null; height?: number | null }) =>
  size?.width && size.height ? Math.min(2.2, Math.max(0.6, size.width / size.height)) : LANDSCAPE;
/** Form dessen, was die Kachel zeigt: eigenes Bild, sonst das unkenntliche. Von einem Cover kennen wir sie nicht. */
export const postShape = (post: PostView) => {
  const own = firstImage(post.media);
  return shapeOf(own ? post.media.find((m) => m.id === own) : post.locked?.blurred_images[0]);
};

const RATIOS = { landscape: '4 / 3', wide: '16 / 9', square: '1', portrait: '4 / 5' };

/** Rahmen um die Kacheln: Anordnung, Form und Abstände, wie sie der Creator eingestellt hat (post-views.css). */
export function PostTiles({
  display,
  layout,
  children,
}: {
  display: PostDisplay;
  layout: Theme['layout'];
  children: React.ReactNode;
}) {
  const { view, columns, phone_columns: phone, corners, spacing } = display;
  // Ohne eigene Wahl gilt, was zur Ansicht der Seite passt.
  // Im Feed trennt eine feine Linie die Beiträge.
  const frame =
    display.frame === 'auto' ? (layout === 'banner' && view !== 'feed' ? 'card' : 'none') : display.frame;
  const ratio = display.ratio === 'auto' && view === 'feed' ? 'original' : display.ratio;
  const classes = [
    'cp-posts',
    `view-${view}`,
    `frame-${view === 'gallery' ? 'none' : frame}`,
    `title-${titlePlace(display)}`,
    `corners-${corners}`,
    `space-${spacing}`,
    columns && 'own-columns',
    phone === 1 && 'one-phone-column',
    view !== 'gallery' && ratio !== 'auto' && 'shaped',
  ];
  const style = {
    '--phone': phone,
    '--middle': Math.min(columns ?? 3, 3),
    '--wide': columns ?? 3,
    '--shape': ratio === 'original' || ratio === 'auto' ? undefined : RATIOS[ratio],
  } as React.CSSProperties;
  return (
    <div className="posts-box">
      <div className={classes.filter(Boolean).join(' ')} style={style}>
        {children}
      </div>
    </div>
  );
}

/** Inhalt einer Kachel. Den Rahmen, also Link oder Schaltfläche, gibt die Seite vor. */
export function TileBody({
  image,
  icon,
  glass,
  lock,
  badge,
  hideText,
  children,
}: {
  image?: string;
  icon: IconName;
  glass?: boolean;
  lock?: React.ReactNode;
  /** Art des Beitrags in der Ecke, sofern gewählt. */
  badge?: string;
  /** Der Titel bleibt für Screenreader. */
  hideText?: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      <span className={glass ? 'art glass' : 'art'}>
        {image ? <img src={image} alt="" loading="lazy" /> : <Icon name={icon} size={26} />}
        {lock && (
          <span className="lock">
            <Icon name="lock" size={14} />
            {lock}
          </span>
        )}
        {badge && image && (
          <span className="kind">
            <Icon name={icon} size={16} />
            <span className="vh">{badge}</span>
          </span>
        )}
      </span>
      <span className={hideText ? 'vh' : 'post-text'}>{children}</span>
    </>
  );
}
/** Wer den Beitrag sehen darf, auf Wunsch mit dem Preis. */
export function LockLabel({ post, price, t }: { post: PostView; price: boolean; t: Messages }) {
  const offer = post.locked?.cheapest_offer;
  const cost = price && offer?.price;
  return (
    <span>
      {offer?.kind === 'follow'
        ? t.site.follower
        : offer?.kind === 'purchase'
          ? t.site.single
          : t.site.member}
      {cost && ` · ${formatPrice(cost.sale?.amount_minor ?? cost.amount_minor, cost.currency)}`}
    </span>
  );
}
/** Wer einen Gast-Beitrag geschrieben hat, mit Link auf die eigene Seite (P-4). */
export const GuestName = ({ guest, t }: { guest: NonNullable<PostView['guest']>; t: Messages }) => (
  <>
    {t.guests.by} {guest.url ? <a href={guest.url}>{guest.name}</a> : guest.name}
  </>
);
export const tileStyle = (shape: number) => ({ '--own': shape.toFixed(3) }) as React.CSSProperties;

export function PostCard({
  post,
  display,
  t,
  locale,
  href,
  picture,
}: {
  post: PostView;
  display: PostDisplay;
  t: Messages;
  locale: Locale;
  href?: string;
  /** Festes Bild für die Beispiele der Vorschau. */
  picture?: { src: string; width: number; height: number };
}) {
  const own = firstImage(post.media);
  const blurred = behindGlass(post);
  const shows = (detail: PostDetail) => display.details.includes(detail);
  const text = shows('excerpt') && titlePlace(display) === 'below' && opening(post);
  const reactions = post.reactions.reduce((sum, { count }) => sum + count, 0);
  const meta = [
    // Die ganze Kachel ist schon ein Link, darum hier nur der Name.
    post.guest && (
      <span key="guest">
        {t.guests.by} {post.guest.name}
      </span>
    ),
    shows('date') && (
      <time key="date" dateTime={post.published_at}>
        {postDate(post.published_at, 'Europe/Zurich', locale)}
      </time>
    ),
    shows('reactions') && reactions > 0 && (
      <span key="reactions">
        <Icon name="memberships" size={14} />
        {reactions}
        <span className="vh"> {t.comments.reactions}</span>
      </span>
    ),
    shows('comments') && Boolean(post.comment_count) && (
      <span key="comments">
        <Icon name="chat" size={14} />
        <span aria-hidden="true">{post.comment_count}</span>
        <span className="vh">{t.comments.title(post.comment_count!)}</span>
      </span>
    ),
  ].filter(Boolean);
  return (
    <a className="post" href={href} style={tileStyle(picture ? shapeOf(picture) : postShape(post))}>
      <TileBody
        image={picture?.src ?? (own ? mediaPath(own) : blurred && glassPath(blurred))}
        icon={POST_ICONS[post.type]}
        glass={!post.has_access}
        badge={shows('type') ? t.postDisplay.kinds[post.type] : undefined}
        hideText={titlePlace(display) === 'hidden'}
        lock={!post.has_access && <LockLabel post={post} price={shows('price')} t={t} />}
      >
        <strong>
          {post.pinned && (
            <>
              <Icon name="pin" size={15} />
              <span className="vh">{t.studio.pinned}: </span>
            </>
          )}
          {post.title}
        </strong>
        {text && <span className="post-excerpt">{text}</span>}
        {meta.length > 0 && <small className="post-meta">{meta}</small>}
        {shows('tags') && post.tags.length > 0 && (
          <small className="post-tags">{post.tags.map((tag) => `#${tag}`).join(' ')}</small>
        )}
      </TileBody>
    </a>
  );
}
