import { CoverImage } from './cover-image';
import Link from 'next/link';
import { brandColors } from '@/lib/color';
import { imagePath } from '@/lib/images';
import type { DiscoveredCreator } from '@/lib/types';
import type { Messages } from '@/messages';
import { initials } from './creator-page';
import { Icon } from './icons';
import { TILE_NAMES, TILES, type Tile } from './onboarding/form';

/** Karten von Creatorn. Die ganze Karte führt auf die Seite. */
export function CreatorCards({
  creators,
  t,
  page,
  heading: Heading = 'h2',
}: {
  creators: DiscoveredCreator[];
  t: Messages;
  /** Öffentliche Seite des Creators. */
  page: (handle: string) => string;
  heading?: 'h2' | 'h3';
}) {
  return (
    <ul className="creators">
      {creators.map((creator) => {
        const topics = topicsOf(creator.creator_types);
        return (
          <li key={creator.id} className="creator" style={brandColors(creator.accent_color)}>
            <span className="creator-cover">
              {creator.cover && <CoverImage image={creator.cover} lazy />}
            </span>
            <span className="face" aria-hidden="true">
              {creator.avatar ? (
                <img src={imagePath(creator.avatar)} alt="" loading="lazy" />
              ) : (
                initials(creator.name)
              )}
            </span>
            <Heading>
              <a href={page(creator.handle)}>{creator.name}</a>
            </Heading>
            {topics.length > 0 && (
              <small>{topics.map((topic) => t.onboarding.types[topic]).join(', ')}</small>
            )}
            {creator.bio && <p>{creator.bio}</p>}
            {(creator.membership_tier_id || creator.following) && (
              <span className="tag">
                <Icon name="ok" size={14} />
                {creator.membership_tier_id ? t.member.isMember : t.site.following}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const topicsOf = (types: string[]) =>
  TILE_NAMES.filter((tile) => (TILES[tile] as readonly string[]).some((type) => types.includes(type)));

export function Discover({
  t,
  creators,
  types,
  topic,
  query,
  links,
  page,
}: {
  t: Messages;
  creators: DiscoveredCreator[];
  /** Tätigkeiten, zu denen es Seiten gibt. */
  types: string[];
  topic: Tile | null;
  query?: string;
  links: { topic: (value: Tile | undefined) => string; more: string | null; first: string | null };
  page: (handle: string) => string;
}) {
  const { member } = t;
  const topics = topicsOf(types);
  return (
    <>
      <form role="search" className="search wide" action="/entdecken">
        {topic && <input type="hidden" name="thema" value={topic} />}
        <input
          type="search"
          name="suche"
          aria-label={member.search}
          placeholder={member.search}
          maxLength={100}
          defaultValue={query}
          key={query}
        />
        <button className="icon-btn" aria-label={t.studio.searchAction}>
          <Icon name="search" size={18} />
        </button>
      </form>
      {topics.length > 1 && (
        <nav className="choices" aria-label={member.topics}>
          <Link href={links.topic(undefined)} aria-current={topic ? undefined : 'true'}>
            {t.library.all}
          </Link>
          {topics.map((value) => (
            <Link key={value} href={links.topic(value)} aria-current={value === topic ? 'true' : undefined}>
              {t.onboarding.types[value]}
            </Link>
          ))}
        </nav>
      )}
      {query && <h2 className="found">{t.library.results(query)}</h2>}
      {creators.length ? (
        <CreatorCards creators={creators} t={t} page={page} heading={query ? 'h3' : 'h2'} />
      ) : (
        <div className="blank">
          <Icon name="search" size={26} />
          <span>
            <strong>{member.nobody}</strong>
            <small>{query || topic ? member.nobodyFound : member.nobodyYet}</small>
          </span>
          {(query || topic) && (
            <Link className="btn small" href="/entdecken">
              {member.showAll}
            </Link>
          )}
        </div>
      )}
      {(links.first || links.more) && (
        <div className="actions start">
          {links.first && (
            <Link className="btn small" href={links.first}>
              {member.toFirst}
            </Link>
          )}
          {links.more && (
            <Link className="btn small" href={links.more}>
              {member.more}
            </Link>
          )}
        </div>
      )}
    </>
  );
}
