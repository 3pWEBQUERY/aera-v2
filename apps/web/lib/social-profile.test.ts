import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { it, expect, vi } from 'vitest';
import { PAGE_LOCALES } from '@aera/core/translation';
import { POST_DISPLAY } from '@aera/core/post-display';
import { socialTabs, type SocialProfile } from '@aera/core/website';
import { Feed } from '../components/feed';
import { FeedPost } from '../components/feed-post';
import { PostCard } from '../components/website/post-card';
import { SocialProfileView } from '../components/website/social-profile';
import { socialLabels } from '../components/website/social-labels';
import { de } from '../messages/de';
import type { FeedItem, PostView, PublicPage } from './types';

vi.mock('../components/i18n', async () => {
  const { de } = await import('../messages/de');
  return { useLocale: () => 'de', useMessages: () => de };
});
const post: PostView = {
  id: 'test',
  title: 'Musik im Tram',
  slug: 'tram',
  type: 'text',
  sponsor_name: 'Atelier AG',
  has_access: true,
  media: [],
  blocks: [],
  tags: [],
  published_at: '2026-10-01T12:00:00Z',
  pinned: false,
  locked: null,
  comments_enabled: false,
  comment_count: null,
  link_url: null,
  reactions: [],
  poll: null,
  offer: null,
};
const creator = { id: 'creator', name: 'Mira', handle: 'mira', avatar: null };
const item = { creator, post } as FeedItem;
const profile: SocialProfile = {
  variant: 'gallery',
  start: 'gallery',
  tabs: [{ key: 'gallery' }, { key: 'feed' }, { key: 'club' }],
  highlights: [],
};
const home = 'https://mira.example';
const source = {
  creator,
  group_offers: [],
  courses: [],
  bundles: [],
  products: [],
  tiers: [],
  live: [],
  theme: { post_display: POST_DISPLAY },
} as unknown as PublicPage;
const render = (posts: PostView[], active?: string, discussion = true) =>
  renderToStaticMarkup(
    createElement(SocialProfileView, {
      block: { kind: 'hero', visible: true, id: 'profile', title: 'Mira' },
      profile,
      source,
      home,
      slug: '',
      data: {
        posts,
        cursor: null,
        platform: 'https://www.example',
        owner: false,
        signedIn: false,
        discussion,
        active,
        saved: [],
      },
      targets: [],
      titleStyle: {},
      panels: {},
      events: [],
    }),
  );

it('kennzeichnet Sponsoring in Übersicht, Feed, Galerie und Website-Karten unabhängig von Datum und Auszug', () => {
  const ad = 'Anzeige · Atelier AG';
  expect(
    renderToStaticMarkup(createElement(Feed, { items: [item], locale: 'de', t: de, page: () => home })),
  ).toContain(ad);
  expect(
    renderToStaticMarkup(
      createElement(FeedPost, { post, by: creator, t: de, locale: 'de', display: POST_DISPLAY }),
    ),
  ).toContain(ad);
  expect(
    renderToStaticMarkup(
      createElement(PostCard, {
        b: { kind: 'post', visible: true, id: 'one', title: '', meta: false, showExcerpt: false },
        d: {
          title: 'Tram',
          sponsor_name: post.sponsor_name,
          key: 'post:test',
          path: '/beitrag/tram',
          group: 'Beiträge',
        },
        href: home,
        discussion: false,
      }),
    ),
  ).toContain(ad);
  expect(render([post])).toContain(ad);
  expect(render([post], 'feed')).toContain(ad);
});
it.each(PAGE_LOCALES)('enthält Reiter und Werbehinweis auf %s', (locale) => {
  for (const key of socialTabs) expect(socialLabels[locale][key]).toBeTruthy();
  expect(
    renderToStaticMarkup(createElement(Feed, { items: [item], locale, t: de, page: () => home })),
  ).toContain(' · Atelier AG');
});
it('zeigt bei leerem Profil keine leeren Reiter und ignoriert unerlaubte Ziele', () => {
  expect(render([])).not.toContain('aria-pressed');
  expect(render([post], 'club')).toContain('data-view="gallery"');
  expect(render([post], 'club')).not.toContain('>Club<');
  expect(render([post], 'feed')).toContain('data-view="feed"');
});

it('respektiert im Social-Feed auch die websiteweite Einstellung für Kommentare', () => {
  const open = { ...post, comments_enabled: true, comment_count: 2 };
  expect(render([open], 'feed')).toContain('#kommentare');
  expect(render([open], 'feed', false)).not.toContain('#kommentare');
});
