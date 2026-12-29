import { titlePlace, type PostDetail, type PostDisplay } from '@aera/core/post-display';
import { glassPath, imagePath, mediaPath } from '@/lib/images';
import { formatPrice } from '@/lib/money';
import { plainText, postFact } from '@/lib/post-facts';
import { postDate, postTime, timeAgo } from '@/lib/post-time';
import type { ApiImage, PostDraft, PostView } from '@/lib/types';
import type { Locale, Messages } from '@/messages';
import { initials } from './creator-page';
import { Icon, type IconName } from './icons';
import { Slider } from './website/slider';
import type { Block } from '@aera/core/website';

/** Bild einer Kachel, solange der Beitrag kein eigenes hat. */
export const POST_ICONS: Record<PostDraft['type'], IconName> = {
  text: 'writing',
  image: 'art',
  video: 'film',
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
  excerpt || plainText(blocks).replaceAll('\n', ' ').slice(0, 400);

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
  children,
  columns = display.columns,
  slider,
  autoplaySeconds,
  sliderNav,
  sliderRadius,
  sliderSize,
}: {
  display: PostDisplay;
  children: React.ReactNode;
  columns?: number | null;
  slider?: string;
  autoplaySeconds?: number;
  sliderNav?: Block['sliderNav'];
  sliderRadius?: number;
  sliderSize?: number;
}) {
  const { view, corners, spacing } = display;
  const phone = columns === 1 ? 1 : display.phone_columns;
  // Ohne eigene Wahl sind es Karten. Im Feed trennt eine feine Linie die Beiträge.
  const frame = display.frame === 'auto' ? (view === 'feed' ? 'none' : 'card') : display.frame;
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
        {slider ? (
          <Slider
            label={slider}
            cols={columns ?? 1}
            autoplaySeconds={autoplaySeconds}
            sliderNav={sliderNav}
            sliderRadius={sliderRadius}
            sliderSize={sliderSize}
          >
            {children}
          </Slider>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

/** Inhalt einer Kachel. Den Rahmen, also Link oder Schaltfläche, gibt die Seite vor. */
export function TileBody({
  image,
  type,
  glass,
  lock,
  kind,
  fact,
  hideText,
  children,
}: {
  image?: string;
  type: PostDraft['type'];
  glass?: boolean;
  lock?: React.ReactNode;
  /** Name der Art in der Ecke, sofern gewählt. */
  kind?: string;
  /** Dauer, Zahl der Bilder und Ähnliches, neben der Art. */
  fact?: string;
  /** Der Titel bleibt für Screenreader. */
  hideText?: boolean;
  children: React.ReactNode;
}) {
  const plays = type === 'video' || type === 'audio';
  // «4 Bilder» sagt die Art schon selbst.
  const speaks = Boolean(fact) && type === 'image';
  return (
    <>
      <span className={glass ? 'art glass' : 'art'}>
        {image && <img src={image} alt="" loading="lazy" />}
        {(!image || lock || plays) && (
          <span className="medal" aria-hidden="true">
            <Icon name={lock ? 'lock' : plays ? 'play' : POST_ICONS[type]} size={22} />
          </span>
        )}
        {lock && (
          <span className="lock">
            <Icon name="lock" size={14} />
            {lock}
          </span>
        )}
        {kind && (
          <span className="kind">
            <Icon name={POST_ICONS[type]} size={15} />
            <span className={speaks ? 'vh' : fact ? 'kind-name' : undefined}>{kind}</span>
            {fact && <span className="fact">{fact}</span>}
          </span>
        )}
      </span>
      <span className={hideText ? 'vh' : 'post-text'}>{children}</span>
    </>
  );
}

/** Text einer Kachel: wer und wann, Titel, Anfang, Schlagworte und darunter die Zahlen. Was fehlt, steht nicht da. */
export function TileText({
  by,
  at,
  extra,
  pinned,
  title,
  text,
  note,
  tags = [],
  reactions = 0,
  comments = 0,
  commentsHref,
  end,
  t,
  locale,
}: {
  by?: { name: string; avatar: ApiImage | null };
  at?: string | null;
  /** Weitere Angabe neben der Zeit, zum Beispiel der Gast. */
  extra?: React.ReactNode;
  pinned?: boolean;
  title: string;
  text?: string | null;
  note?: string | null;
  tags?: string[];
  reactions?: number;
  comments?: number | null;
  commentsHref?: string;
  /** Rechts unten: was der Klick bringt. */
  end?: React.ReactNode;
  t: Messages;
  locale: Locale;
}) {
  return (
    <>
      {(by || at || extra) && (
        <span className="post-by">
          {by && (
            <>
              <span className="face" aria-hidden="true">
                {by.avatar ? <img src={imagePath(by.avatar)} alt="" /> : initials(by.name)}
              </span>
              <b>{by.name}</b>
            </>
          )}
          {at && (
            <time dateTime={at} title={postTime(at, 'Europe/Zurich', locale)}>
              {timeAgo(at, 'Europe/Zurich', locale)}
            </time>
          )}
          {extra && <span>{extra}</span>}
        </span>
      )}
      <strong>
        {pinned && (
          <>
            <Icon name="pin" size={15} />
            <span className="vh">{t.studio.pinned}: </span>
          </>
        )}
        {title}
      </strong>
      {text && <span className="post-excerpt">{text}</span>}
      {note && (
        <span className="post-note">
          <Icon name="clock" size={15} />
          {note}
        </span>
      )}
      {tags.length > 0 && (
        <span className="post-tags">
          {tags.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </span>
      )}
      {(reactions > 0 || Boolean(comments) || commentsHref || end) && (
        <span className="post-foot">
          {reactions > 0 && (
            <span>
              <Icon name="heart" size={16} />
              {reactions}
              <span className="vh"> {t.comments.reactions}</span>
            </span>
          )}
          {commentsHref ? (
            <span>
              <a className="post-discussion" href={commentsHref} aria-description={title}>
                <Icon name="comment" size={16} />
                {comments ?? 0}
                <span className="vh"> {t.comments.title(0)}</span>
              </a>
            </span>
          ) : (
            Boolean(comments) && (
              <span>
                <Icon name="comment" size={16} />
                <span aria-hidden="true">{comments}</span>
                <span className="vh">{t.comments.title(comments!)}</span>
              </span>
            )
          )}
          {end}
        </span>
      )}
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
  by,
  display,
  t,
  locale,
  href,
  picture,
  discussion,
}: {
  post: PostView;
  by: { name: string; avatar: ApiImage | null };
  display: PostDisplay;
  t: Messages;
  locale: Locale;
  href?: string;
  /** Individuelle Website mit einem direkten Link zu den Kommentaren. */
  discussion?: boolean;
  /** Festes Bild für die Beispiele der Vorschau, samt Dauer oder Grösse. */
  picture?: { src: string; width: number; height: number; fact?: string };
}) {
  const own = firstImage(post.media);
  const blurred = behindGlass(post);
  const shows = (detail: PostDetail) => display.details.includes(detail);
  const below = titlePlace(display) === 'below';
  const { locked } = post;
  const offer = locked?.cheapest_offer?.kind;
  const { go } = t.postDisplay;
  const ended = Boolean(post.poll?.closes_at && Date.parse(post.poll.closes_at) < Date.now());
  const direct =
    discussion &&
    href &&
    post.has_access &&
    post.comments_enabled &&
    shows('comments') &&
    titlePlace(display) !== 'hidden';
  const Card = direct ? 'div' : 'a';
  return (
    <Card
      className="post"
      href={direct ? undefined : href}
      style={tileStyle(picture ? shapeOf(picture) : postShape(post))}
    >
      {direct && <a className="post-hit" href={href} aria-label={post.title} />}
      <TileBody
        image={picture?.src ?? (own ? mediaPath(own) : blurred && glassPath(blurred))}
        type={post.type}
        glass={!post.has_access}
        kind={shows('type') ? t.postDisplay.kinds[post.type] : undefined}
        fact={picture?.fact ?? postFact(post, t, locale)}
        hideText={titlePlace(display) === 'hidden'}
        lock={!post.has_access && <LockLabel post={post} price={shows('price')} t={t} />}
      >
        <TileText
          by={shows('author') ? by : undefined}
          at={shows('date') ? post.published_at : null}
          // Die ganze Kachel ist schon ein Link, darum hier nur der Name.
          extra={post.guest && `${t.guests.by} ${post.guest.name}`}
          pinned={post.pinned}
          title={
            post.sponsor_name
              ? (locale === 'de' ? 'Anzeige' : 'Sponsored') + ' · ' + post.sponsor_name + ' — ' + post.title
              : post.title
          }
          text={shows('excerpt') && below ? opening(post) || locked?.message : null}
          note={
            below && locked?.opens
              ? t.site.opens[locked.opens.kind](
                  postDate(locked.opens.at, 'Europe/Zurich', locale),
                  locked.opens.tier_name,
                )
              : null
          }
          tags={shows('tags') && below ? post.tags : []}
          reactions={shows('reactions') ? post.reactions.reduce((sum, { count }) => sum + count, 0) : 0}
          comments={shows('comments') ? post.comment_count : 0}
          commentsHref={direct ? href + '#kommentare' : undefined}
          end={
            below && (
              // Der Titel nennt das Ziel schon, das hier ist nur der sichtbare Hinweis darauf.
              <span className="post-go" aria-hidden="true">
                {post.has_access
                  ? ended
                    ? go.image
                    : go[post.type]
                  : offer === 'follow'
                    ? go.follow
                    : offer === 'purchase'
                      ? t.site.unlock
                      : t.page.join}
                <Icon name="right" size={14} />
              </span>
            )
          }
          t={t}
          locale={locale}
        />
      </TileBody>
    </Card>
  );
}
