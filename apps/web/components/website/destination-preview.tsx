import type { Destination, PublishedWebsite } from '@aera/core/website';
import type { PublicPage } from '@/lib/types';
import { cardImagePath } from '@/lib/images';
import { CommunityPreview } from './community-preview';
import { RoomCardContent } from './room-card';
import { OfferPreview } from './offer-preview';
import { ArchivePreview } from './archive-preview';
import { PostPreview } from './post-preview';
import { PostDiscussionLink } from './post-discussion-link';
import { ContentList, WebsiteOffersList, type WebsiteOffers } from './content';
import { previewLink } from './view';
import { SliderSection } from './slider';

const groups: Record<string, string> = {
  'hub:posts': 'post:',
  'hub:forum': 'board:',
  'hub:chat': 'room:',
  'hub:shop': 'product:',
  'hub:courses': 'course:',
};

export function DestinationPreview({
  target,
  original,
  display,
  role,
  navigate,
  resolve,
  offers,
  tag,
  comments,
  onCommentCount,
  search = tag ?? '',
  onSearch,
}: {
  target: Destination;
  original: PublicPage;
  display: Pick<PublishedWebsite, 'site' | 'targets'>;
  role?: string;
  navigate: (key: string, tag?: string, comments?: boolean) => void;
  resolve: (target: Destination) => string;
  offers: WebsiteOffers;
  tag?: string;
  comments?: boolean;
  onCommentCount?: (count: number | undefined) => void;
  search?: string;
  onSearch: (search: string) => void;
}) {
  const { key, title } = target;
  const { site, targets } = display;
  const shared = { target, original, role, navigate };
  if (key.startsWith('post:'))
    return <PostPreview {...shared} display={display} comments={comments} onCommentCount={onCommentCount} />;
  if (key.startsWith('product:') || key.startsWith('course:'))
    return <OfferPreview {...shared} display={display} />;
  if (/^(board|thread|room):/.test(key))
    return <CommunityPreview {...shared} targets={targets} layout={site.hubs?.forum} />;
  const tier = key.startsWith('tier:');
  if (key === 'hub:club' || tier) {
    return (
      <div className="we-hub">
        <SliderSection heading={<h2>{title}</h2>}>
          <WebsiteOffersList
            offers={offers}
            label={title}
            preview
            layout={tier ? { view: 'card', order: 'manual', chosen: [key] } : site.hubs?.club}
          />
        </SliderSection>
      </div>
    );
  }
  const collection = key.startsWith('collection:');
  const posts = collection || key === 'hub:posts';
  const layout = posts
    ? {
        view: site.article?.list,
        cols: site.article?.cols,
        autoplaySeconds: site.article?.autoplaySeconds,
        sliderNav: site.article?.sliderNav,
        sliderRadius: site.article?.sliderRadius,
        sliderSize: site.article?.sliderSize,
      }
    : key === 'hub:forum'
      ? site.hubs?.forum
      : key === 'hub:chat'
        ? site.hubs?.chat
        : key === 'hub:shop'
          ? site.hubs?.shop
          : site.hubs?.courses;
  const query = search.trim().toLowerCase();
  const cards = targets.filter((d) => {
    if (
      collection
        ? !d.key.startsWith('post:') || !d.parents?.includes(key)
        : !d.key.startsWith(groups[key] ?? '!')
    )
      return false;
    if (!query) return true;
    if (tag && search === tag) return d.tags?.includes(tag);
    return [d.title, ...(d.tags ?? [])].some((text) => text.toLowerCase().includes(query));
  });
  const entry = (d: Destination, row: boolean) => {
    const image = !row && cardImagePath(d);
    const card = (
      <a
        key={d.key}
        className={row ? 'ow-row' : 'ow-card'}
        href={resolve(d)}
        {...previewLink(d.key, navigate)}
      >
        {key === 'hub:chat' ? (
          <RoomCardContent room={d} />
        ) : (
          <>
            {image && <img src={image} alt="" loading="lazy" />}
            <span>
              {posts && d.desc && (
                <small>
                  {d.desc}
                  {row && <br />}
                </small>
              )}
              {row ? d.title : <strong>{d.title}</strong>}
              {d.locked && <small>Geschützt</small>}
            </span>
            {row && <span aria-hidden="true">→</span>}
          </>
        )}
      </a>
    );
    return d.comments !== undefined && !d.locked && site.article?.forum !== false ? (
      <PostDiscussionLink
        href={resolve(d)}
        targetKey={d.key}
        key={d.key}
        title={d.title}
        count={d.comments}
        navigate={navigate}
        row={row}
      >
        {card}
      </PostDiscussionLink>
    ) : (
      card
    );
  };
  const entries = (shown: Destination[]) => (
    <>
      {key === 'hub:posts' &&
        !query &&
        targets.filter((d) => d.key.startsWith('collection:')).map((d) => entry(d, true))}
      {!shown.length ? (
        <p>{query ? 'Keine passenden Beiträge.' : 'Noch keine sichtbaren Einträge.'}</p>
      ) : layout?.view && layout.view !== 'list' ? (
        <ContentList layout={layout} label={title}>
          {shown.map((d) => entry(d, false))}
        </ContentList>
      ) : (
        shown.map((d) => entry(d, true))
      )}
    </>
  );
  if (key === 'hub:posts') {
    const byKey = new Map(targets.map((d) => [d.key, d]));
    return (
      <ArchivePreview {...{ original, display, role, title, resolve, navigate, tag, search, onSearch }}>
        {(ids) => entries(ids ? ids.flatMap((id) => byKey.get(id) ?? []) : cards)}
      </ArchivePreview>
    );
  }
  return (
    <div className="we-hub">
      <SliderSection heading={<h2>{title}</h2>}>
        {posts && (
          <input
            type="search"
            className="we-search"
            placeholder="Beiträge durchsuchen"
            aria-label="Beiträge durchsuchen"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
          />
        )}
        {entries(cards)}
      </SliderSection>
    </div>
  );
}
