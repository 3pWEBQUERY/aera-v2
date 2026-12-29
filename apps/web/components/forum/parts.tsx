import { THREAD_TYPES } from '@aera/core/forum';
import type { ContentLayout } from '@aera/core/website';
import type { CommunityAuthor, ForumFlair, ForumThread } from '@/lib/community';
import { glassPath, imagePath, mediaPath } from '@/lib/images';
import { postTime } from '@/lib/post-time';
import type { PublicPage } from '@/lib/types';
import type { Locale, Messages } from '@/messages';
import { Badges } from '../badges';
import { initials } from '../creator-page';
import { Icon, type IconName } from '../icons';
import { SiteFrame, type SiteLinks } from '../site';
import { ContentList } from '../website/content';
import { SliderSection } from '../website/slider';

export interface ForumShared {
  page: PublicPage;
  links: SiteLinks;
  signedIn: boolean;
  t: Messages;
  locale: Locale;
  /** Zeitzone für Termine. Ohne Konto gilt die der Plattform. */
  zone: string;
}

export function ForumBack({ href, label }: { href: string; label: string }) {
  return (
    <a className="forum-back" href={href} aria-label={label} title={label}>
      <Icon name="back" size={22} />
    </a>
  );
}

/** Rahmen jeder Seite im Forum: Kopf mit dem Weg zurück, der Weg durch die Foren und der Fuss. */
export function ForumFrame({
  page,
  links,
  signedIn,
  t,
  path,
  trail,
  wide = false,
  children,
}: Omit<ForumShared, 'locale' | 'zone'> & {
  /** Adresse dieser Seite ab der Startseite des Creators. */
  path: string;
  trail?: { label: string; href: string }[];
  /** Mehr Platz, für den Chat. */
  wide?: boolean;
  children: React.ReactNode;
}) {
  const frame = wide
    ? 'article forum chat-page wide'
    : path === '/chat'
      ? 'article forum chat-page'
      : 'article forum';
  const parent = path.startsWith('/forum') && trail?.at(-1);
  return (
    <SiteFrame page={page} t={t} links={links} signedIn={signedIn} path={path}>
      <div className={frame}>
        {trail && (
          <nav className="crumbs" aria-label={t.forum.trail}>
            {parent && <ForumBack href={parent.href} label={t.onboarding.back} />}
            {trail.map(({ label, href }) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
          </nav>
        )}
        {!wide && page.website?.site.hubs?.[path === '/chat' ? 'chat' : 'forum']?.sliderNav === 'title' ? (
          <SliderSection>{children}</SliderSection>
        ) : (
          children
        )}
      </div>
    </SiteFrame>
  );
}

export const ZONE = 'Europe/Zurich';
const stamp = (at: string, locale: Locale) => postTime(at, ZONE, locale);
export const Time = ({ at, locale }: { at: string; locale: Locale }) => (
  <time dateTime={at}>{stamp(at, locale)}</time>
);

/** Kennzeichen in der Farbe, die der Creator gewählt hat. Die Schrift bleibt in der Farbe des Textes. */
export const Flair = ({ flair }: { flair: Pick<ForumFlair, 'label' | 'color'> }) => (
  <span className="flair">
    <i style={{ background: flair.color }} aria-hidden="true" />
    {flair.label}
  </span>
);

/** Name mit Rolle, Stufe und Dauer der Mitgliedschaft (FO-9, C-4). */
export function Author({
  author,
  t,
  small,
  onOpen,
}: {
  author: CommunityAuthor;
  t: Messages;
  small?: boolean;
  /** Öffnet das Profil. Fehlt es, ist der Name nur Text. */
  onOpen?: () => void;
}) {
  const f = t.forum;
  const name = author.name || t.comments.unnamed;
  return (
    <span className="author">
      {!small && (
        <span className="face" aria-hidden="true">
          {author.avatar ? <img src={imagePath(author.avatar)} alt="" /> : initials(name)}
        </span>
      )}
      {onOpen ? (
        <button type="button" className="author-name" aria-label={f.profile.open(name)} onClick={onOpen}>
          {name}
        </button>
      ) : (
        <strong>{name}</strong>
      )}
      {author.role !== 'member' && <span className="tag">{f.roles[author.role]}</span>}
      {author.badge && (
        <span className="fbadge" title={f.memberSince(author.badge.months)}>
          {author.badge.tier}
          <small>{f.months(author.badge.months)}</small>
        </span>
      )}
      {/* Alle stehen im Profil. */}
      <Badges list={author.loyalty.slice(0, 1)} />
      {author.flair && <Flair flair={author.flair} />}
      {!small && author.role !== 'creator' && author.reputation !== 0 && (
        <small>
          {f.reputation} {author.reputation}
        </small>
      )}
    </span>
  );
}

export const TYPE_ICONS: Record<(typeof THREAD_TYPES)[number], IconName> = {
  text: 'text',
  image: 'art',
  video: 'film',
  link: 'link',
  poll: 'poll',
  post: 'posts',
  questions: 'help',
};

/** Hinweise zum Zustand eines Themas. */
export function Marks({ thread, t }: { thread: ForumThread; t: Messages }) {
  const f = t.forum;
  return (
    <>
      {thread.pinned && (
        <span className="fmark">
          <Icon name="pin" size={14} />
          {f.pinned}
        </span>
      )}
      {thread.announcement && <span className="tag">{f.announcement}</span>}
      {thread.round && (
        <span className={thread.round.state === 'open' ? 'fmark good' : 'fmark'}>
          <Icon name="clock" size={14} />
          {f.types.questions}: {f.round.state[thread.round.state]}
        </span>
      )}
      {thread.answered && (
        <span className="fmark good">
          <Icon name="ok" size={14} />
          {f.answered}
        </span>
      )}
      {thread.closed && !thread.round && (
        <span className="fmark">
          <Icon name="lock" size={14} />
          {f.closed}
        </span>
      )}
      {thread.status !== 'visible' && <span className="tag warn">{f.status[thread.status]}</span>}
      {thread.flair && <Flair flair={thread.flair} />}
    </>
  );
}

function preview({ media, blurred_images, post }: ForumThread) {
  const [blurred] = blurred_images;
  if (blurred) return glassPath(blurred);
  const own = media.find((m) => m.kind === 'image' || m.kind === 'video');
  if (own) return mediaPath(own.id, 'thumbnail');
  const shown = post?.media.find((m) => m.kind === 'image');
  if (shown) return mediaPath(shown.id, 'thumbnail');
  const behind = post?.locked?.blurred_images[0];
  return behind && glassPath(behind);
}

/** Ein Thema in einer Liste. */
export function ThreadLine({
  thread,
  hit,
  showForum = false,
  links,
  t,
  locale,
}: Pick<ForumShared, 'links' | 't' | 'locale'> & {
  thread: ForumThread;
  /** Treffer der Suche in einer Antwort. */
  hit?: { id: string; excerpt: string } | null;
  showForum?: boolean;
}) {
  const f = t.forum;
  const picture = preview(thread);
  const href = `${links.forum}/${thread.forum.slug}/${thread.slug}`;
  const locked = thread.locked || Boolean(thread.post?.locked);
  return (
    <li className={thread.pinned ? 'thread-line pinned' : 'thread-line'}>
      <span className="points" title={f.points}>
        {thread.score === null ? (
          <Icon name="lock" size={16} />
        ) : (
          <>
            <b>{thread.score}</b>
            <span className="vh"> {f.points}</span>
          </>
        )}
      </span>
      <div>
        <h2>
          <a href={href}>{thread.title}</a>
        </h2>
        {thread.excerpt && !hit && <p className="clamp">{thread.excerpt}</p>}
        {hit && (
          <p className="clamp">
            <a href={`${href}?ast=${hit.id}`}>{f.hit}</a> {hit.excerpt}
          </p>
        )}
        <p className="thread-meta">
          <Marks thread={thread} t={t} />
          <Icon name={TYPE_ICONS[thread.type]} size={14} />
          <span className="vh">{f.types[thread.type]}</span>
          {showForum && <span>{thread.forum.name}</span>}
          {thread.author && <Author author={thread.author} t={t} small />}
          <Time at={thread.created_at} locale={locale} />
          <span>{f.answers(thread.comment_count)}</span>
        </p>
      </div>
      {picture && (
        <span className={locked ? 'art glass' : 'art'}>
          <img src={picture} alt="" />
        </span>
      )}
    </li>
  );
}

export const Threads = ({
  threads,
  layout,
  ...shared
}: Pick<ForumShared, 'links' | 't' | 'locale'> & {
  threads: { thread: ForumThread; comment?: { id: string; excerpt: string } | null }[];
  layout?: ContentLayout;
  showForum?: boolean;
}) => (
  <ContentList as="ul" className="threads" label={shared.t.forum.threads(threads.length)} layout={layout}>
    {threads.map(({ thread, comment }) => (
      <ThreadLine key={thread.id} thread={thread} hit={comment} {...shared} />
    ))}
  </ContentList>
);

/** Ohne eigenes Ziel: Die Suche bleibt auf der Adresse, unter der das Forum gerade offen ist. */
export const ForumSearch = ({ t, value }: { t: Messages; value?: string }) => (
  <form role="search" className="search wide">
    <input
      type="search"
      name="suche"
      aria-label={t.forum.search}
      placeholder={t.forum.search}
      maxLength={100}
      defaultValue={value}
      required
    />
    <button className="icon-btn" aria-label={t.studio.searchAction}>
      <Icon name="search" size={18} />
    </button>
  </form>
);
