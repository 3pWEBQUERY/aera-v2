import { glassPath, imagePath, mediaPath } from '@/lib/images';
import type { FeedItem } from '@/lib/types';
import type { Locale, Messages } from '@/messages';
import { initials } from './creator-page';
import { Icon } from './icons';
import { behindGlass, firstImage, POST_ICONS } from './site';

/** Anfang des Textes: die Kurzfassung, sonst die ersten lesbaren Absätze. */
const opening = ({ excerpt, blocks }: FeedItem['post']) =>
  excerpt ??
  blocks
    .flatMap(({ content }) => ('text' in content && typeof content.text === 'string' ? content.text : []))
    .join(' ')
    .slice(0, 400);

/** Neue Beiträge aller Creator, denen man folgt (F-10). Gesperrtes zeigt, was es zum Öffnen braucht. */
export function Feed({
  items,
  t,
  locale,
  page,
}: {
  items: FeedItem[];
  t: Messages;
  locale: Locale;
  page: (handle: string) => string;
}) {
  const date = new Intl.DateTimeFormat(locale === 'de' ? 'de-CH' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return (
    <ul className="feed">
      {items.map(({ creator, post }) => {
        const own = firstImage(post.media);
        const blurred = behindGlass(post);
        const image = own ? mediaPath(own) : blurred && glassPath(blurred);
        const text = opening(post);
        const way = post.locked?.cheapest_offer?.kind;
        const home = page(creator.handle);
        return (
          <li key={post.id} className="panel feed-post">
            <div className="feed-by">
              <span className="face" aria-hidden="true">
                {creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
              </span>
              <span>
                <a href={home}>{creator.name}</a>
                <small>
                  <time dateTime={post.published_at}>{date.format(new Date(post.published_at))}</time>
                </small>
              </span>
              <Icon name={POST_ICONS[post.type]} size={18} />
            </div>
            {image && (
              <span className={own ? 'art' : 'art glass'}>
                <img src={image} alt="" loading="lazy" />
              </span>
            )}
            <div className="feed-text">
              <h3>
                <a href={`${home}/beitrag/${post.slug}`}>{post.title}</a>
              </h3>
              {text && <p>{text}</p>}
              {!post.has_access && (
                <span className="tag">
                  <Icon name="lock" size={14} />
                  {way === 'follow' ? t.site.follower : way === 'purchase' ? t.site.single : t.site.member}
                </span>
              )}
              {post.has_access && Boolean(post.comment_count) && (
                <small>{t.comments.title(post.comment_count ?? 0)}</small>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
