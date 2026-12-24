import Link from 'next/link';
import { duration } from '@/lib/files';
import { imagePath } from '@/lib/images';
import type { CreatorRef, LibraryCreator, LibraryItem } from '@/lib/types';
import type { Locale, Messages } from '@/messages';
import { initials } from './creator-page';
import { Icon } from './icons';
import { POST_ICONS } from './post-tiles';

interface Links {
  creator: (handle: string | undefined) => string;
  kind: (value: string | undefined) => string;
  older: string | null;
  newest: string | null;
  /** Öffentliche Seite des Creators. */
  page: (handle: string) => string;
}

/** Arten, wie sie in der Adresse stehen. */
export const KIND_PATHS = { post: 'beitraege', product: 'produkte', course: 'kurse' } as const;

const Face = ({ creator }: { creator: CreatorRef }) => (
  <span className="face" aria-hidden="true">
    {creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
  </span>
);

/** Reihe der Creator, denen man folgt oder bei denen man etwas gekauft hat. */
export const People = ({
  creators,
  label,
  href,
  current,
  children,
}: {
  creators: CreatorRef[];
  label: string;
  href: (handle: string) => string;
  current?: string;
  children?: React.ReactNode;
}) => (
  <nav className="people" aria-label={label}>
    {children}
    {creators.map((creator) => (
      <Link
        key={creator.id}
        href={href(creator.handle)}
        aria-current={creator.id === current ? 'true' : undefined}
      >
        <Face creator={creator} />
        {creator.name}
      </Link>
    ))}
  </nav>
);
const address = (item: LibraryItem, links: Links) =>
  item.kind !== 'post'
    ? `/bibliothek/${item.kind === 'product' ? 'produkt' : 'kurs'}/${item.id}`
    : `${links.page(item.creator.handle)}/beitrag/${item.slug}`;

function Art({ item }: { item: LibraryItem }) {
  return item.cover ? (
    <img src={imagePath(item.cover)} alt="" loading="lazy" />
  ) : (
    <Icon
      name={item.post_type ? POST_ICONS[item.post_type] : item.kind === 'course' ? 'education' : 'shop'}
      size={26}
    />
  );
}

/** Zuletzt Angefangenes mit der Stelle, an der es weitergeht. */
function Started({ item, t, links }: { item: LibraryItem; t: Messages['library']; links: Links }) {
  const course = item.lessons !== null;
  const [at, of] = course
    ? [item.lessons_done ?? 0, item.lessons!]
    : [item.progress_ms ?? 0, item.duration_ms ?? 0];
  return (
    <a className="resume" href={address(item, links)}>
      <span className="art">
        <Art item={item} />
      </span>
      <span>
        <strong>{item.title}</strong>
        <small>
          {item.creator.name}
          {course ? ` · ${t.lessons(at, of)}` : of > at && ` · ${t.left(duration(of - at))}`}
        </small>
        {of > 0 && (
          <i aria-hidden="true">
            <b style={{ width: `${Math.min(100, (at / of) * 100)}%` }} />
          </i>
        )}
      </span>
    </a>
  );
}

export function Library({
  t: messages,
  locale,
  creators,
  creator,
  items,
  started,
  kind,
  kinds,
  query,
  links,
}: {
  t: Messages;
  locale: Locale;
  creators: LibraryCreator[];
  creator: LibraryCreator | null;
  items: LibraryItem[];
  started: LibraryItem[];
  kind: LibraryItem['kind'] | null;
  /** Arten, die es hier gibt. Mit nur einer braucht es keine Auswahl. */
  kinds: LibraryItem['kind'][];
  query?: string;
  links: Links;
}) {
  const t = messages.library;
  if (!creators.length) {
    return (
      <div className="blank">
        <Icon name="library" size={26} />
        <span>
          <strong>{t.empty}</strong>
          <small>{t.emptyText}</small>
        </span>
        <Link className="btn small" href="/entdecken">
          {messages.member.discover}
        </Link>
      </div>
    );
  }
  const date = new Intl.DateTimeFormat(locale === 'de' ? 'de-CH' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return (
    <>
      <People creators={creators} label={t.creators} href={links.creator} current={creator?.id}>
        <Link href={links.creator(undefined)} aria-current={creator ? undefined : 'true'}>
          <span className="face" aria-hidden="true">
            <Icon name="library" />
          </span>
          {t.all}
        </Link>
      </People>

      {creator && (
        <div className="panel person">
          <Face creator={creator} />
          <span>
            <strong>{creator.name}</strong>
            <small>
              {!creator.online
                ? t.offline
                : creator.membership
                  ? t.member(creator.membership)
                  : creator.following && t.following}
            </small>
          </span>
          {creator.membership && (
            <Link className="btn small" href="/mitgliedschaften">
              {t.manage}
            </Link>
          )}
          {creator.online && (
            <a className="btn small" href={links.page(creator.handle)}>
              {t.toPage}
            </a>
          )}
        </div>
      )}

      {started.length > 0 && (
        <section className="group" aria-labelledby="angefangen">
          <h2 id="angefangen">{t.goOn}</h2>
          <div className="resumes">
            {started.map((item) => (
              <Started key={item.id} item={item} t={t} links={links} />
            ))}
          </div>
        </section>
      )}

      <section className="group" aria-labelledby="inhalte">
        <div className="library-head">
          <h2 id="inhalte">{query ? t.results(query) : creator ? t.from(creator.name) : t.latest}</h2>
          {kinds.length > 1 && (
            <nav className="segments" aria-label={t.latest}>
              {(['all', ...kinds] as const).map((value) => (
                <Link
                  key={value}
                  href={links.kind(value === 'all' ? undefined : KIND_PATHS[value])}
                  aria-current={value === (kind ?? 'all') ? 'true' : undefined}
                >
                  {t.kinds[value]}
                </Link>
              ))}
            </nav>
          )}
          <form role="search" className="search">
            {creator && <input type="hidden" name="creator" value={creator.handle} />}
            {kind && <input type="hidden" name="art" value={KIND_PATHS[kind]} />}
            <input
              type="search"
              name="suche"
              aria-label={t.search}
              placeholder={t.search}
              maxLength={100}
              defaultValue={query}
            />
            <button className="icon-btn" aria-label={messages.studio.searchAction}>
              <Icon name="search" size={18} />
            </button>
          </form>
        </div>
        {items.length ? (
          <div className="shelf">
            {items.map((item) => (
              <a key={item.id} className="post" href={address(item, links)}>
                <span className="art">
                  <Art item={item} />
                </span>
                <strong>{item.title}</strong>
                <small>
                  {!creator && `${item.creator.name} · `}
                  {item.kind === 'product' && `${t.product} · `}
                  {item.kind === 'course' && `${t.course} · `}
                  {item.source === 'order' && `${t.bought} · `}
                  <time dateTime={item.added_at}>{date.format(new Date(item.added_at))}</time>
                </small>
              </a>
            ))}
          </div>
        ) : (
          <p className="sub">{query || kind ? t.nothing : t.nothingYet}</p>
        )}
        {(links.newest || links.older) && (
          <div className="actions start">
            {links.newest && (
              <Link className="btn small" href={links.newest}>
                {t.newest}
              </Link>
            )}
            {links.older && (
              <Link className="btn small" href={links.older}>
                {t.older}
              </Link>
            )}
          </div>
        )}
      </section>
    </>
  );
}
