import type { Destination, PublishedWebsite } from '@aera/core/website';
import type { PublicPage } from '@/lib/types';
import { mediaPath } from '@/lib/images';
import { CommunityPreview } from './community-preview';
import { OfferPreview } from './offer-preview';
import { PostPreview } from './post-preview';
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
  search = tag ?? '',
  onSearch,
}: {
  target: Destination;
  original: PublicPage;
  display: Pick<PublishedWebsite, 'site' | 'targets'>;
  role?: string;
  navigate: (key: string, tag?: string) => void;
  resolve: (target: Destination) => string;
  offers: WebsiteOffers;
  tag?: string;
  search?: string;
  onSearch: (search: string) => void;
}) {
  const { key, title } = target;
  const { site, targets } = display;
  const shared = { target, original, role, navigate };
  if (key.startsWith('post:')) return <PostPreview {...shared} display={display} />;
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
  const row = (d: Destination) => (
    <a key={d.key} className="ow-row" href={resolve(d)} {...previewLink(d.key, navigate)}>
      {d.title}
      {d.locked && <small>Geschützt</small>} <span aria-hidden="true">→</span>
    </a>
  );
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
        {key === 'hub:posts' && !query && targets.filter((d) => d.key.startsWith('collection:')).map(row)}
        {!cards.length ? (
          <p>{query ? 'Keine passenden Beiträge.' : 'Noch keine sichtbaren Einträge.'}</p>
        ) : layout?.view && layout.view !== 'list' ? (
          <ContentList layout={layout} label={title}>
            {cards.map((d) => (
              <a key={d.key} className="ow-card" href={resolve(d)} {...previewLink(d.key, navigate)}>
                {d.img && <img src={mediaPath(d.img)} alt="" loading="lazy" />}
                <span>
                  <strong>{d.title}</strong>
                  {d.locked && <small>Geschützt</small>}
                </span>
              </a>
            ))}
          </ContentList>
        ) : (
          cards.map(row)
        )}
      </SliderSection>
    </div>
  );
}
