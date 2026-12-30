import { expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  website,
  blockKinds,
  moveBlock,
  entriesFor,
  publicationIssue,
  localTargets,
  validSlug,
  templates,
  type EditorState,
  type Destination,
} from '@aera/core/website';
import {
  applyPreset,
  fromProfile,
  homeAnchorLabels,
  resetWebsite,
  reviewSections,
  withEditableAreas,
} from '../components/website/presets';
import { offerItems } from '../components/website/content';
import { Blocks, WebsiteFrame, homeHero } from '../components/website/view';
import type { AreaData } from './area';
import type { PublicPage } from './types';

vi.mock('@/lib/images', () => import('./images'));
vi.mock('../components/i18n', async () => {
  const { de } = await import('../messages/de');
  return { useLocale: () => 'de', useMessages: () => de };
});
vi.mock('../components/wishlist/public', () => ({
  PublicWishlist: ({ url, anchorPrefix }: { url: string; anchorPrefix: string }) =>
    url + '#' + anchorPrefix + 'wunsch-test',
}));
const cover = '20ab9538-240a-43cc-b4cc-bf4d2dbdb59c';
const data = {
  creator: { name: 'Atelier <Linde>', bio: 'Eigener Text', cover: { media_id: cover } },
  theme: { accent_color: '#3057ee', layout: 'banner', font: 'newsreader' },
  page: {
    sections: [
      {
        kind: 'header',
        is_visible: true,
        content: {
          menu: [
            { kind: 'link', title: 'Extern', url: 'https://atelier.example/ausstellung' },
            { kind: 'about', title: 'Über mich' },
          ],
        },
      },
      { kind: 'about', is_visible: true, content: { text: 'Meine Werkstatt' } },
      { kind: 'events', is_visible: true, content: { items: [{ title: 'Vernissage', date: '2030-05-01' }] } },
      {
        kind: 'faq',
        is_visible: false,
        content: { items: [{ question: 'Intern', answer: 'Nicht zeigen' }] },
      },
      { kind: 'posts', is_visible: true, content: {} },
    ],
  },
} as unknown as AreaData;
const posts: Destination[] = [1, 2, 3].map((i) => ({
  title: 'Holz ' + i,
  key: 'post:20ab9538-240a-43cc-b4cc-bf4d2dbdb59' + i,
  path: '/beitrag/holz-' + i,
  group: 'Beiträge',
  parents: ['collection:' + i],
}));
const state: EditorState = {
  images: [cover],
  templates: [],
  draft: null,
  live: null,
  history: [],
  revision: 0,
  basis: '',
  targets: [{ key: 'hub:posts', path: '/beitraege', title: 'Beiträge', group: 'Bereiche' }, ...posts],
};
it('leert nur die Startseite und benennt verwaiste Sprungziele vor dem Wechsel', () => {
  const site = fromProfile(data, state);
  const news = {
    id: 'news',
    name: 'News',
    slug: 'news',
    blocks: [{ id: 'n1', kind: 'text' as const, title: 'Neu', visible: true }],
  };
  site.pages.push(news);
  site.foot.push({ id: 'foot', label: 'News', target: 'page:news' });
  expect(homeAnchorLabels(site)).toEqual(['Über mich']);
  const empty = applyPreset(site, 'empty', data, state);
  expect(empty.pages[0]!.blocks).toEqual([]);
  expect(empty.pages[1]).toEqual(news);
  expect(empty.nav).toEqual(site.nav);
  expect(empty.foot).toEqual(site.foot);
  expect(publicationIssue(empty, state.targets)).toContain('Über mich');
  const reset = resetWebsite({ ...site, footerTitle: 'Bisherige Fusszeile', logo: cover });
  expect(reset.footerTitle).toBeUndefined();
  expect(reset.logo).toBeUndefined();
  expect(website.safeParse(reset).success).toBe(true);
  expect(reset.pages).toHaveLength(1);
  expect(reset.nav).toEqual([]);
  expect(reset.foot).toEqual([]);
  expect(site.pages[0]!.blocks.length).toBeGreaterThan(0);
});

it('prüft Titelfarben vor Veröffentlichung auf jeder wirksamen Fläche', () => {
  const site = fromProfile(data, state);
  const b = site.pages[0]!.blocks[0]!;
  for (const tone of ['plain', 'soft', 'flip', 'accent', 'custom'] as const) {
    b.tone = tone;
    b.background = '#292928';
    b.foreground = '#ffffff';
    b.titleColor =
      tone === 'custom'
        ? b.background
        : tone === 'flip'
          ? site.style.ink
          : tone === 'accent'
            ? site.style.color
            : site.style.bg;
    expect(publicationIssue(site, state.targets), tone).toContain('Titelkontrast');
    delete b.titleColor;
    expect(publicationIssue(site, state.targets), tone).toBeNull();
  }
  b.arrange = 'cinema';
  b.titleColor = '#101114';
  expect(publicationIssue(site, state.targets)).toContain('Titelkontrast');
  expect(reviewSections(site)).toContainEqual({ page: site.pages[0], block: b, panel: 'title' });
  b.titleColor = '#ffffff';
  expect(publicationIssue(site, state.targets)).toBeNull();
  site.headerColor = site.style.bg;
  expect(publicationIssue(site, state.targets)).toContain('Kopfzeile');
  delete site.headerColor;
  site.footerTitle = 'Kontakt';
  site.footerBackground = site.footerTitleColor = '#212121';
  expect(publicationIssue(site, state.targets)).toContain('Fusszeile');
});

it('unterscheidet Bildbeschreibungen, dekorative Bilder und bestehende Galerie-Texte', () => {
  const site = fromProfile(data, state);
  const page = site.pages[0]!;
  page.blocks = [
    {
      id: 'serie',
      kind: 'series',
      title: 'Serie',
      visible: true,
      gallery: [cover, cover, cover],
      alt: 'Bisherige Beschreibung',
      galleryAlts: ['Abendlicht', '', null],
    },
  ];
  expect(website.safeParse(site).success).toBe(true);
  const html = renderToStaticMarkup(createElement(Blocks, { site, page, targets: [], home: '/' }));
  expect(html).toContain('alt="Abendlicht"');
  expect(html).toContain('alt=""');
  expect(html.match(/alt="Bisherige Beschreibung"/g)).toHaveLength(1);
  expect(reviewSections(site).map((entry) => entry.panel)).toEqual(['gallery']);
  page.blocks[0]!.galleryAlts![2] = 'Blick auf die Werkstatt';
  expect(reviewSections(site)).toEqual([]);
  page.blocks[0]!.galleryAlts = ['a'.repeat(301)];
  expect(website.safeParse(site).success).toBe(false);
});

it('übernimmt eine Kopie des bisherigen Profils und rendert alle 16 Designs mit eigenen Daten', () => {
  const original = fromProfile(data, state);
  const before = structuredClone(original);
  for (const type of templates.filter((t) => t !== 'empty')) {
    const site = applyPreset(original, type, data, state);
    expect(website.safeParse(site).success, type).toBe(true);
    expect(publicationIssue(site, state.targets), type).toBeNull();
    const settings = { site, home: 'https://atelier.example', targets: state.targets };
    const html = renderToStaticMarkup(
      createElement(WebsiteFrame, {
        ...settings,
        children: createElement(Blocks, { ...settings, page: site.pages[0]! }),
      }),
    );
    expect(html).toContain('Atelier &lt;Linde&gt;');
    expect(html).toContain('Meine Werkstatt');
    expect(html).toContain('Vernissage');
    expect(html).not.toContain('Nicht zeigen');
    expect(html).toContain('href="https://atelier.example/#abschnitt-about"');
    expect(html).toContain('href="https://atelier.example/beitrag/holz-1"');
    expect(html).toContain('href="https://atelier.example/ausstellung"');
    expect(original).toEqual(before);
  }
});
it('übernimmt automatische Bereiche einmalig mit ihrem bisherigen Layout und erhält vorhandene Abschnitte', () => {
  const original = fromProfile(data, state);
  const available = { football: true, wishlist: true };
  original.hubs = {
    wishlist: { view: 'slider', cols: 2, sliderNav: 'title', autoplaySeconds: 5 },
    football: { view: 'list' },
  };
  original.pages[0]!.blocks.push({ id: 'auto-wishlist', kind: 'text', visible: true, title: 'Intro' });
  const before = structuredClone(original);
  const site = withEditableAreas(original, available);
  expect(original).toEqual(before);
  const home = site.pages[0]!;
  expect(home.blocks.slice(-2)).toMatchObject([
    { kind: 'football', visible: true, ...original.hubs.football },
    { kind: 'wishlist', visible: true, ...original.hubs.wishlist },
  ]);
  expect(website.safeParse(site).success).toBe(true);
  expect(withEditableAreas(site, available)).toBe(site);
  const empty = applyPreset(site, 'empty', data, state);
  expect(withEditableAreas(empty, available).pages[0]!.blocks).toEqual([]);
  const team = { id: 'club', slug: 'team', name: 'Team', blocks: [] };
  const moved = moveBlock({ ...site, pages: [home, team] }, home, home.blocks.at(-1)!, team);
  moved.pages[0]!.blocks.find((b) => b.kind === 'football')!.visible = false;
  expect(withEditableAreas(moved, available)).toBe(moved);
});

it('übernimmt den automatischen Stream einmalig und lässt entfernte Streams entfernt', () => {
  const original = fromProfile(data, state);
  original.hubs = { live: { view: 'slider', cols: 1 } };
  original.extraStyles = { live: { titleSize: 28, sectionDivider: true } };
  const available = { football: false, wishlist: false, live: true };
  const site = website.parse(withEditableAreas(original, available));
  expect(site.pages[0]?.blocks.at(-1)).toMatchObject({
    kind: 'live',
    title: 'Jetzt live',
    ...original.hubs.live,
    ...original.extraStyles.live,
  });
  expect(withEditableAreas(site, available)).toBe(site);
  const empty = applyPreset(site, 'empty', data, state);
  expect(withEditableAreas(empty, available).pages[0]!.blocks).toEqual([]);
});

it('zeigt den Stream offline nur im Aufbau und lädt online keinen Player vor dem Klick', () => {
  const site = fromProfile(data, state);
  const page = site.pages[0]!;
  page.blocks = [{ id: 'show', kind: 'live', title: 'Auf Sendung', visible: true, streamPlatform: 'kick' }];
  const source = { live: [], channels: [] } as unknown as PublicPage;
  const render = (edit?: () => void) =>
    renderToStaticMarkup(
      createElement(Blocks, {
        site,
        page,
        source,
        edit,
        targets: [],
        home: 'https://atelier.example',
        support: 'Unterstützen',
      }),
    );
  expect(render()).toBe('');
  expect(render(() => {})).toContain('/studio/kanaele');
  for (const platform of ['twitch', 'kick'] as const) {
    source.live.push({
      platform,
      title: 'Konzert auf ' + platform,
      channel: 'Atelier',
      player_url: 'https://player.example',
      url: 'https://channel.example/' + platform,
      started_at: '2026-12-29T10:00:00.000Z',
    });
  }
  expect(render()).toContain('Konzert auf kick');
  expect(render()).not.toContain('Konzert auf twitch');
  expect(render()).not.toContain('player.example');
  expect(render()).toContain('Unterstützen');
  page.blocks[0]!.streamSupport = false;
  page.blocks[0]!.streamPlatform = undefined;
  expect(render()).toContain('Konzert auf twitch');
  expect(render()).not.toContain('Unterstützen');
});

it('startet klassisch und übernimmt die alte geteilte Ansicht nur beim Profilimport', () => {
  const profile = { ...data, theme: { ...data.theme, layout: 'split' as const } };
  const fresh = fromProfile(profile, state, 'classic');
  const imported = fromProfile(profile, state);
  expect(fresh.type).toBe('classic');
  expect(fresh.pages[0]?.blocks[0]?.arrange).toBe('banner');
  expect(imported.type).toBe('split');
  expect(imported.pages[0]?.blocks[0]?.arrange).toBe('split');
  expect(fresh.nav).toEqual(imported.nav);
  expect(fresh.style).toEqual(imported.style);
});

it('zeigt ausgewählte Profile standardmässig einmal im ersten sichtbaren Titelbereich', () => {
  const original = fromProfile(data, state);
  const site = applyPreset(original, 'split', data, state);
  const page = site.pages[0]!;
  const hero = page.blocks[0]!;
  expect(homeHero(original)?.kind).toBe('hero');
  const source = {
    channels: [{ platform: 'youtube', url: 'https://www.youtube.com/@atelier', channel: 'Atelier' }],
    theme: { social_links: [{ network: 'instagram', url: 'https://www.instagram.com/atelier' }] },
  } as unknown as PublicPage;
  const render = () =>
    renderToStaticMarkup(
      createElement(Blocks, { site, page, home: 'https://atelier.example', targets: state.targets, source }),
    );
  page.blocks.push({ ...hero, id: 'zweiter' });
  hero.hiddenNetworks = ['instagram'];
  expect(render().match(/class="cp-channels"/g)).toHaveLength(1);
  expect(render()).toContain('youtube.com/@atelier');
  expect(render()).not.toContain('instagram.com/atelier');
  hero.channelDisplay = 'both';
  hero.channelAlign = 'right';
  site.style.cardBorder = false;
  for (const design of templates.filter((t) => t !== 'empty')) {
    const next = applyPreset(site, design, data, state);
    expect(next.style.cardBorder).toBe(false);
    const html = renderToStaticMarkup(
      createElement(Blocks, {
        site: next,
        page: next.pages[0]!,
        home: 'https://atelier.example',
        targets: state.targets,
        source,
      }),
    );
    expect(html.match(/class="cp-channels"/g), design).toHaveLength(1);
    expect(html, design).toContain('data-align="right"');
    expect(html, design).toContain('<span>YouTube</span>');
    expect(html, design).not.toContain('instagram.com/atelier');
  }
  hero.channels = 'hidden';
  expect(render()).not.toContain('cp-channels');
  const subpage = { ...page, id: 'team', slug: 'team', name: 'Team' };
  const renderSubpage = () =>
    renderToStaticMarkup(
      createElement(Blocks, {
        site: { ...site, pages: [page, subpage] },
        page: subpage,
        home: 'https://atelier.example',
        targets: state.targets,
        source,
      }),
    );
  expect(renderSubpage()).not.toContain('cp-channels');
  subpage.blocks = [{ ...hero, id: 'teamtitel', channels: 'text', channelDisplay: 'names' }];
  expect(renderSubpage()).toContain('<span>YouTube</span>');
  expect(renderSubpage()).not.toContain('instagram.com/atelier');
  hero.visible = false;
  expect(homeHero(site)?.id).toBe('zweiter');
  expect(render()).toContain('instagram.com/atelier');
  page.blocks = [];
  expect(homeHero(site)).toBeUndefined();
});

it('bindet die Kontaktbuttons nur im ersten sichtbaren Titelbereich der Startseite ein', () => {
  const site = fromProfile(data, state);
  const page = site.pages[0]!;
  const hero = homeHero(site)!;
  const second = { ...hero, id: 'zweiter' };
  page.blocks.push(second);
  const contact = { follow: 'Test-Folgen', message: 'Test-Nachricht' };
  const render = (doc = site, current = doc.pages[0]!) =>
    renderToStaticMarkup(
      createElement(Blocks, { site: doc, page: current, home: '', targets: state.targets, contact }),
    );
  expect(render().match(/class="hero-contact"/g)).toHaveLength(1);
  expect(render()).toContain('Test-FolgenTest-Nachricht');
  expect(render(site, { ...page, id: 'team', slug: 'team' })).not.toContain('hero-contact');
  hero.showFollow = false;
  hero.contactAlign = 'center';
  hero.contactPosition = 'title';
  for (const template of templates.filter((t) => t !== 'empty')) {
    const next = website.parse(applyPreset(site, template, data, state));
    const html = render(next);
    expect(html, template).toContain(
      '</h1><div class="hero-contact" data-align="center">Test-Nachricht</div>',
    );
    expect(html, template).not.toContain('Test-Folgen');
  }
  hero.showMessage = false;
  expect(render()).not.toContain('hero-contact');
  hero.visible = false;
  expect(render()).toContain('Test-FolgenTest-Nachricht');
});

it('übernimmt die Farbe eines klassischen SVG-Logos nur mit dem zugehörigen Bild', () => {
  const theme = {
    ...data.theme,
    logo: { media_id: cover, url: '/logo', width: 1600, height: 800, alt: null },
    logo_is_svg: true,
    logo_color: '#ccbb33',
  };
  const profile = { ...data, theme };
  const site = fromProfile(profile, state);
  expect(site).toMatchObject({ logo: cover, logoColor: theme.logo_color });
  expect(applyPreset(site, 'split', profile, state).logoColor).toBe(theme.logo_color);
  expect(fromProfile(profile, { ...state, images: [] }).logoColor).toBeUndefined();
});

it('öffnet eigene Beiträge auch über eingefügte Adressen in der Vorschau und lässt externe Links getrennt', () => {
  const site = fromProfile(data, state);
  const home = 'https://atelier.example';
  site.nav = [
    { id: 'post', label: 'Direkt', target: posts[0]!.key },
    { id: 'url', label: 'Eigene Adresse', target: 'url:' + home + posts[1]!.path },
    { id: 'other', label: 'Extern', target: 'url:https://andere.example' + posts[0]!.path },
  ];
  for (const navigate of [undefined, vi.fn()]) {
    const html = renderToStaticMarkup(
      createElement(WebsiteFrame, { site, home, targets: state.targets, navigate, children: null }),
    );
    expect(html).not.toMatch(/target="_blank"[^>]*>(Direkt|Eigene Adresse)</);
    expect(html).toMatch(/target="_blank"[^>]*>Extern</);
    if (navigate) {
      expect(html).toContain('data-preview-key="' + posts[0]!.key + '"');
      expect(html).toContain('data-preview-key="' + posts[1]!.key + '"');
    }
  }
});
it('zeigt gewählte Inhalte in Reihenfolge und filtert nach Sammlung', () => {
  const block = fromProfile(data, state).pages[0]!.blocks.at(-1)!;
  expect(entriesFor({ ...block, order: 'manual', chosen: [posts[2]!.key, posts[0]!.key] }, posts)).toEqual([
    posts[2],
    posts[0],
  ]);
  expect(entriesFor({ ...block, filter: 'collection:2' }, posts)).toEqual([posts[1]]);
  expect(entriesFor({ ...block, order: 'reverse', limit: 1 }, posts)).toEqual([posts[2]]);
});
it('behält Forum, Chat, Shop und Kurse in allen Layouts in der Vorschau', () => {
  const site = fromProfile(data, state);
  const home = 'https://atelier.example';
  const rows = [
    ['forum', 'thread', '/forum/holz/eiche'],
    ['rooms', 'room', '/chat/werkstatt'],
    ['shop', 'product', '/produkt/hocker'],
    ['courses', 'course', '/kurs/schnitzen'],
  ] as const;
  const targets = rows.map(([, kind, path], i) => ({ ...posts[0]!, path, key: kind + ':' + i }));
  for (const view of ['grid', 'list', 'slider', 'card'] as const) {
    const page = {
      ...site.pages[0]!,
      blocks: rows.map(([kind]) => ({ id: kind, kind, visible: true, title: kind, view })),
    };
    const html = renderToStaticMarkup(
      createElement(Blocks, { site, page, targets, home, navigate: vi.fn() }),
    );
    expect(html).not.toContain('target="_blank"');
    for (const d of targets) {
      expect(html).toContain('href="' + home + d.path + '"');
      expect(html).toContain('data-preview-key="' + d.key + '"');
    }
    expect(html.match(/class="ow-slider[ "]/g)?.length ?? 0).toBe(view === 'slider' ? 4 : 0);
  }
});
it('zeigt alle Stufen, nur weitere Angebote oder die manuell sortierte Auswahl', () => {
  const memberships = ['A', 'B', 'C', 'D', 'E'].map((id) => ({ id, content: id }));
  const offers = { memberships, other: [{ id: 'pass', content: 'Pass' }] };
  expect(offerItems(offers)).toHaveLength(6);
  expect(offerItems(offers, { view: 'slider', limit: 4, cols: 2 })).toEqual(memberships.slice(0, 4));
  expect(offerItems(offers, { view: 'grid', limit: 4 })).toHaveLength(6);
  expect(offerItems(offers, { offers: 'memberships' })).toEqual(memberships);
  expect(offerItems(offers, { offers: 'other' })).toEqual(offers.other);
  expect(offerItems(offers, { order: 'manual', chosen: ['tier:E', 'tier:fehlt', 'tier:A'] })).toEqual([
    memberships[4],
    memberships[0],
  ]);
});
it('rendert FAQ, Termine, Galerie, Stufen und Links mit gemeinsamen Darstellungen', () => {
  const site = fromProfile(data, state);
  const tier = {
    key: 'tier:' + cover,
    path: '/mitgliedschaft#stufe-' + cover,
    title: 'Club',
    group: 'Mitgliedschaften',
  };
  for (const view of ['grid', 'list', 'slider', 'card'] as const) {
    const base = { visible: true, title: 'Liste', view, cols: 1 };
    const blocks = [
      { ...base, id: 'fragen', kind: 'faq' as const, entries: [{ heading: 'Welche Farbe?', body: 'Blau' }] },
      {
        ...base,
        id: 'termine',
        kind: 'events' as const,
        entries: [{ heading: 'Konzert', body: '2027-04-04' }],
      },
      { ...base, id: 'fotos', kind: 'series' as const, gallery: [cover] },
      { ...base, id: 'angebote', kind: 'club' as const },
      {
        ...base,
        id: 'links',
        kind: 'links' as const,
        items: [{ id: 'link', target: tier.key, label: 'Zum Club' }],
      },
    ];
    const html = renderToStaticMarkup(
      createElement(Blocks, {
        site,
        page: { ...site.pages[0]!, blocks },
        home: 'https://atelier.example',
        targets: [tier],
        navigate: vi.fn(),
        offers: { memberships: [{ id: cover, content: 'Goldstufe' }], other: [] },
      }),
    );
    expect(html).toContain('Goldstufe');
    expect(html).toContain('<summary>Welche Farbe?</summary>');
    expect(html).toContain('04.04.2027');
    expect(html).toContain('data-preview-key="' + tier.key + '"');
    expect(html.match(/class="ow-slider[ "]/g)?.length ?? 0).toBe(view === 'slider' ? 5 : 0);
  }
});
it('verlinkt Wünsche auf der gewählten Unterseite eindeutig und blendet leere Bereiche aus', () => {
  const site = fromProfile(data, state);
  const page = {
    id: 'fans',
    slug: 'mein-verein',
    name: 'Fans',
    blocks: [
      ...['eins', 'zwei'].map((id) => ({ kind: 'wishlist' as const, id, title: 'Wünsche', visible: true })),
      { kind: 'football' as const, id: 'heft', title: 'Vereinsheft', visible: true },
    ],
  };
  site.pages.push(page);
  const home = 'https://ovateo.com/c/fc';
  const source = {
    url: home + '/',
    creator: { id: 'fc' },
    channels: [],
    theme: { social_links: [] },
    wishlist: { enabled: true, items: [{ id: 'test', title: 'Trikot' }] },
  } as unknown as PublicPage;
  const render = (preview: boolean) =>
    renderToStaticMarkup(
      createElement(Blocks, {
        site,
        page,
        source,
        home,
        targets: [],
        edit: preview ? vi.fn() : undefined,
      }),
    );
  const html = render(false);
  expect(html).toContain(home + '/mein-verein#wunsch-test');
  expect(html).toContain(home + '/mein-verein#zwei-wunsch-test');
  expect(html).not.toContain('Vereinsheft');
  expect(render(true)).toContain('Beispielheft');
  expect(render(true)).not.toContain('/vereinsheft/');
  const start = renderToStaticMarkup(
    createElement(Blocks, { site, page: site.pages[0]!, source, home, targets: [] }),
  );
  expect(start).toContain('id="wunsch-test"');
  expect(start).toContain('href="' + home + '/mein-verein#wunsch-test"');
});
it('schützt bestehende Pfade und prüft verwaiste Menüeinträge vor dem Veröffentlichen', () => {
  for (const slug of [
    'forum',
    'chat',
    'beitrag',
    'mitgliedschaft',
    'konto',
    'studio',
    'kurse',
    '../hilfe',
    '',
  ])
    expect(validSlug(slug)).toBe(false);
  const site = fromProfile(data, state);
  const about = site.pages[0]!.blocks.find((b) => b.kind === 'bio')!;
  about.visible = false;
  expect(localTargets(site).some((d) => d.path.endsWith('#abschnitt-about'))).toBe(false);
  expect(publicationIssue(site, state.targets)).toContain('Über mich');
});

it('nimmt Verlinkungen mit, wenn ein Abschnitt auf eine Unterseite verschoben wird', () => {
  const site = fromProfile(data, state);
  const home = site.pages[0]!;
  const more = { id: 'mehr', name: 'Mehr', slug: 'mehr', blocks: [] };
  site.pages.push(more);
  const about = home.blocks.find((b) => b.kind === 'bio')!;
  home.blocks[0]!.target = site.nav[1]!.target;
  const next = moveBlock(site, home, about, more);
  expect(next.nav[1]?.target).toBe('anchor:mehr:old-about');
  expect(next.pages[0]?.blocks[0]?.target).toBe(next.nav[1]?.target);
  expect(publicationIssue(next, state.targets)).toBeNull();
  expect(localTargets(next).find((d) => d.key === next.nav[1]?.target)?.path).toBe(
    '/mehr#abschnitt-block-old-about',
  );
});

it('führt bei jedem leeren Abschnitt zur Einrichtung, ohne Hinweise zu veröffentlichen', () => {
  const site = fromProfile(data, state);
  const page = site.pages[0]!;
  const render = (edit?: () => void) =>
    renderToStaticMarkup(
      createElement(Blocks, {
        site,
        page,
        edit,
        targets: [],
        home: 'https://atelier.example',
      }),
    );
  for (const kind of blockKinds) {
    page.blocks = [{ id: 'area', kind, title: kind === 'hero' ? 'Atelier' : '', visible: true }];
    const html = render(() => {});
    expect(html, kind).toContain('data-block="area"');
    if (kind === 'hero') expect(html).toContain('Atelier');
    else expect(html, kind).toContain('data-setup');
    expect(render(), kind).not.toContain('data-setup');
  }
});

it('unterscheidet fehlende Beiträge von einer leeren manuellen Auswahl', () => {
  const site = fromProfile(data, state);
  const page = site.pages[0]!;
  page.blocks = [{ id: 'one', kind: 'post', title: 'Auswahl', visible: true, order: 'manual', chosen: [] }];
  const render = (targets: Destination[]) =>
    renderToStaticMarkup(
      createElement(Blocks, {
        site,
        page,
        edit: () => {},
        targets,
        home: 'https://atelier.example',
      }),
    );
  expect(render([])).toContain('/studio/beitraege');
  expect(render(posts)).toContain('Auswahl ändern');
  expect(render(posts)).not.toContain('/studio/beitraege');
});

it('übernimmt die SVG-Kennzeichnung des Profillogos nur bei verfügbarem Bild', () => {
  const profile = { ...data, theme: { ...data.theme, logo: data.creator.cover, logo_is_svg: true } };
  expect(website.parse(fromProfile(profile, state))).toMatchObject({ logo: cover, logoIsSvg: true });
  expect(fromProfile(profile, { ...state, images: [] }).logoIsSvg).toBeUndefined();
});
