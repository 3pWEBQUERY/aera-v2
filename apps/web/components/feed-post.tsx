import { textBlocks, textLines } from '@aera/core/rich-text';
import type { PostDisplay } from '@aera/core/post-display';
import { glassPath, imagePath, mediaPath } from '@/lib/images';
import { postTime, timeAgo } from '@/lib/post-time';
import type { ApiImage, PostView } from '@/lib/types';
import type { Locale, Messages } from '@/messages';
import { AudioPlayer } from './audio-player';
import { initials } from './creator-page';
import { FeedActions, FeedText } from './feed-actions';
import { Icon } from './icons';
import { FileDownload, PollBox } from './post-media';
import {
  behindGlass,
  firstImage,
  GuestName,
  LockLabel,
  POST_ICONS,
  postShape,
  shapeOf,
  tileStyle,
} from './post-tiles';
import { RichText } from './rich-text';
import { VideoPlayer } from './video-player';

/** Text ohne Auszeichnungen, Zeile um Zeile. Verdecktes bleibt weg, bis jemand den ganzen Text öffnet. */
const plainText = (blocks: PostView['blocks']) =>
  textBlocks(blocks)
    .flatMap(({ kind, content }) =>
      kind === 'code'
        ? content.text
        : textLines(content).map((runs) => runs.map((run) => (run.spoiler ? '…' : run.text)).join('')),
    )
    .filter((line) => line.trim())
    .join('\n');

/** Kopf eines Beitrags im Feed: wer, wann und was. */
export const FeedHead = ({
  by,
  children,
}: {
  by: { name: string; avatar: ApiImage | null };
  children: React.ReactNode;
}) => (
  <>
    <span className="face" aria-hidden="true">
      {by.avatar ? <img src={imagePath(by.avatar)} alt="" /> : initials(by.name)}
    </span>
    <span className="feed-who">
      <b>{by.name}</b>
      <small>{children}</small>
    </span>
  </>
);

/** Ein Beitrag im Feed: gross, zum Abspielen, Lesen und Reagieren, ohne die Seite zu verlassen. */
export function FeedPost({
  post,
  by,
  display,
  t,
  locale,
  action,
  heading: Heading = 'h3',
  href,
  tag,
  signIn = null,
  report,
  signedIn,
  saved = false,
  preview,
  picture,
}: {
  post: PostView;
  by: { name: string; avatar: ApiImage | null };
  display: PostDisplay;
  t: Messages;
  locale: Locale;
  /** Beitreten oder Folgen, rechts im Kopf. */
  action?: React.ReactNode;
  heading?: 'h2' | 'h3';
  href?: string;
  /** Adresse der Liste zu einem Schlagwort. */
  tag?: (name: string) => string;
  /** Anmeldung mit Rückweg zum Beitrag. */
  signIn?: string | null;
  report?: string;
  signedIn?: boolean;
  /** Steht auf der eigenen Leseliste. */
  saved?: boolean;
  /** Schaltflächen zeigen sich, bleiben aber ohne Wirkung. */
  preview?: boolean;
  /** Festes Bild für die Beispiele der Vorschau. */
  picture?: { src: string; width: number; height: number };
}) {
  const of = (kind: string) => (post.has_access ? post.media.filter((media) => media.kind === kind) : []);
  const videos = of('video');
  const images = of('image');
  const own = firstImage(post.media);
  const blurred = behindGlass(post);
  const image = picture?.src ?? (own ? mediaPath(own) : blurred && glassPath(blurred));
  const text = plainText(post.blocks);
  const alt = images[0]?.alt_text;
  return (
    <article className="feed-item" style={tileStyle(picture ? shapeOf(picture) : postShape(post))}>
      <header>
        <FeedHead by={by}>
          <time dateTime={post.published_at} title={postTime(post.published_at, 'Europe/Zurich', locale)}>
            {timeAgo(post.published_at, 'Europe/Zurich', locale)}
          </time>
          {post.guest && (
            <span>
              <GuestName guest={post.guest} t={t} />
            </span>
          )}
          {display.details.includes('type') && <span>{t.postDisplay.kinds[post.type]}</span>}
          {post.pinned && (
            <span>
              <Icon name="pin" size={14} /> {t.studio.pinned}
            </span>
          )}
        </FeedHead>
        {action}
      </header>

      {!post.has_access ? (
        <a className={image ? 'art glass' : 'art glass bare'} href={href}>
          {image && <img src={image} alt="" loading="lazy" />}
          <span className="lock">
            <Icon name="lock" size={16} />
            <LockLabel post={post} price={display.details.includes('price')} t={t} />
          </span>
          <span className="vh">: {post.title}</span>
        </a>
      ) : videos.length ? (
        videos.map((media) => (
          <VideoPlayer key={media.id} media={media} artist={by.name} remember={signedIn} />
        ))
      ) : (
        image &&
        !of('audio').length && (
          <a className="art" href={href}>
            <img src={image} alt={alt || post.title} loading="lazy" />
            {images.length > 1 && (
              <span className="count">
                <Icon name="art" size={14} />
                {images.length}
              </span>
            )}
            {picture && post.type !== 'image' && (
              <span className="count">
                <Icon name={POST_ICONS[post.type]} size={16} />
              </span>
            )}
          </a>
        )
      )}
      {of('audio').map((media) => (
        <AudioPlayer key={media.id} media={media} artist={by.name} remember={signedIn} />
      ))}

      <div className="feed-body">
        <Heading>
          <a href={href}>{post.title}</a>
        </Heading>
        {(post.excerpt || text) && (
          <FeedText text={post.excerpt || text} more={Boolean(post.excerpt && text)}>
            {text && <RichText blocks={post.blocks} />}
          </FeedText>
        )}
      </div>
      {post.link_url && (
        <a className="attached link" href={post.link_url} rel="noopener nofollow">
          <Icon name="link" />
          <span>
            <strong>{new URL(post.link_url).hostname.replace(/^www\./, '')}</strong>
            <small>{post.link_url}</small>
          </span>
          <Icon name="external" size={16} />
        </a>
      )}
      {post.poll && <PollBox postId={post.id} poll={post.poll} signIn={signIn} preview={preview} />}
      {of('file').map((media) => (
        <FileDownload key={media.id} media={media} />
      ))}
      {display.details.includes('tags') && post.tags.length > 0 && (
        <nav className="feed-tags" aria-label={t.site.tags}>
          {post.tags.map((name) => (
            <a key={name} href={tag?.(name)}>
              #{name}
            </a>
          ))}
        </nav>
      )}
      <FeedActions
        post={{
          id: post.id,
          title: post.title,
          open: post.has_access,
          reactions: post.reactions,
          comments: post.comments_enabled ? post.comment_count : null,
        }}
        href={href}
        signIn={signedIn ? null : signIn}
        report={report}
        saved={saved}
        preview={preview}
      />
    </article>
  );
}
