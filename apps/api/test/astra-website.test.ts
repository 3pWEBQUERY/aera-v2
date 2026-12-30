import { expect, it } from 'vitest';
import { templates, website, type EditorState, type Website } from '@aera/core/website';
import { prepareWebsite, websiteContext } from '../src/lib/astra-website';

const image = '20ab9538-240a-43cc-b4cc-bf4d2dbdb59c';
const site: Website = {
  format: 1,
  brand: 'Atelier',
  type: 'classic',
  style: { bg: '#ffffff', ink: '#222222', color: '#0033ff', r: 10, gap: 30, font: 'news' },
  pages: [
    {
      id: 'home',
      name: 'Start',
      slug: '',
      blocks: [
        {
          id: 'intro',
          kind: 'hero',
          title: 'Atelier',
          visible: true,
          img: image,
          social: {
            variant: 'gallery',
            start: 'gallery',
            tabs: [{ key: 'gallery' }, { key: 'feed', level: 2 }],
            highlights: [],
          },
        },
        { id: 'posts', kind: 'posts', title: 'Beiträge', visible: true },
      ],
    },
  ],
  nav: [{ id: 'start', label: 'Start', target: 'page:home' }],
  foot: [],
};
const state: EditorState = {
  basis: 'profile/theme/home',
  revision: 7,
  draft: null,
  live: site,
  targets: [{ key: 'hub:posts', title: 'Beiträge', group: 'Bereiche', path: '/beitraege' }],
  history: [],
  images: [image],
  templates: [],
};
const set = (path: string, value: unknown) => ({ op: 'set', path, value });
const hero = 'pages.home.blocks.intro';

it('ändert mehrere Felder gemeinsam und erhält Reiter, Rechte, Medien und vorhandene Entwürfe', () => {
  const draft = { ...site, brand: 'Neue Marke' };
  const before = structuredClone(draft);
  const result = prepareWebsite(
    { ...state, draft },
    {
      edits: [
        set('style.bg', '#ffe4cf'),
        set(hero + '.social.coverHeight', 360),
        set(hero + '.social.phoneCoverHeight', 125),
        set(hero + '.social.tabs.feed.label', 'Neu'),
        set('article.gift.visible', true),
        set('hubs.shop.view', 'slider'),
      ],
    },
  );
  expect(result.publish).toBe(false);
  expect(result.body).toMatchObject({
    action: 'save',
    revision: 7,
    site: {
      brand: 'Neue Marke',
      style: { bg: '#ffe4cf', ink: '#222222' },
      article: { gift: { visible: true } },
      hubs: { shop: { view: 'slider' } },
    },
  });
  expect(result.body.site.pages[0]!.blocks[0]).toMatchObject({
    img: image,
    social: {
      coverHeight: 360,
      phoneCoverHeight: 125,
      tabs: [{ key: 'gallery' }, { key: 'feed', level: 2, label: 'Neu' }],
    },
  });
  expect(result.summary).toContain('Titelbild Mobil → 125');
  expect(draft).toEqual(before);
});

it('legt Unterseiten, Links, neue Abschnitte und einzelne FAQ-Antworten an und sortiert sie', () => {
  const { body, summary, publish } = prepareWebsite(state, {
    publish: true,
    edits: [
      { op: 'insert', path: 'pages', value: { id: 'info', name: 'Fragen', slug: 'fragen', blocks: [] } },
      {
        op: 'insert',
        path: 'pages.info.blocks',
        value: { id: 'faq', kind: 'faq', title: 'Fragen', visible: true },
      },
      {
        op: 'insert',
        path: 'pages.info.blocks.faq.entries',
        value: { heading: 'Wann?', body: 'Jeden Tag.' },
      },
      set('pages.1.blocks.0.entries.0.body', 'Am Samstag.'),
      { op: 'insert', path: 'nav', index: 0, value: { id: 'fragen', target: 'page:info', label: 'FAQ' } },
      { op: 'move', path: 'nav.start', index: 0 },
      { op: 'remove', path: hero + '.img' },
      { op: 'remove', path: 'pages.home.blocks.posts' },
    ],
  });
  expect(publish).toBe(true);
  expect(body).toMatchObject({ revision: state.revision, basis: state.basis });
  expect(body).not.toHaveProperty('action');
  expect(body.site.nav.map((l) => l.label)).toEqual(['Start', 'FAQ']);
  expect(body.site.pages[1]?.blocks[0]?.entries?.[0]?.body).toBe('Am Samstag.');
  expect(body.site.pages[0]?.blocks).toHaveLength(1);
  expect(body.site.pages[0]?.blocks[0]).not.toHaveProperty('img');
  expect(summary).toContain('veröffentlichen');
});

it('übernimmt das Profil wie der Editor und bewahrt ein ausgeblendetes FAQ und das vorhandene Menü', () => {
  const data = {
    ...state,
    draft: null,
    live: null,
    revision: 0,
    creator: { name: 'Lina', bio: 'Töpferin', cover: { media_id: image } },
    theme: { accent_color: '#0033ff', layout: 'split', font: 'grotesk', mode: 'light' },
    page: {
      sections: [
        { kind: 'header', is_visible: true, content: { menu: [{ kind: 'start', title: 'Hallo' }] } },
        { kind: 'faq', is_visible: false, content: { items: [{ question: 'Wann?', answer: 'Freitag' }] } },
      ],
    },
  };
  const { body } = prepareWebsite(data, { edits: [set('footerTitle', 'Öffnungszeiten')] });
  expect(body).toMatchObject({
    revision: 0,
    site: {
      brand: 'Lina',
      type: 'split',
      nav: [{ label: 'Hallo', target: 'page:home' }],
      pages: [
        {
          blocks: [
            { id: 'old-header', title: 'Lina', text: 'Töpferin', img: image },
            { kind: 'faq', visible: false, entries: [{ heading: 'Wann?', body: 'Freitag' }] },
          ],
        },
      ],
    },
  });
  expect(() => prepareWebsite({ ...data, page: undefined }, { preset: 'club' })).toThrow();
});

it.each(templates)(
  'verwendet für %s die Vorlage des Editors mit stabilen IDs bis zur Bestätigung',
  (preset) => {
    const args = { preset, edits: [set('brand', 'Atelier Linde')] };
    const proposal = prepareWebsite(state, args);
    expect(prepareWebsite(state, args)).toEqual(proposal);
    expect(proposal.body.site.type).toBe(preset);
    expect(website.safeParse(proposal.body.site).success).toBe(true);
  },
);

it('veröffentlicht nur explizit den gespeicherten Entwurf und prüft bei Veröffentlichung alle Ziele', () => {
  expect(prepareWebsite({ ...state, draft: site }, { publish: true }).body).toEqual({
    site,
    revision: 7,
    basis: state.basis,
  });
  const edits = [set('nav.start.target', 'page:missing')];
  expect(prepareWebsite(state, { edits }).summary).toContain('überprüfe den Link');
  expect(() => prepareWebsite(state, { edits, publish: true })).toThrow(/Link/);
  expect(() => prepareWebsite(state, { edits: [set('style.ink', '#ffffff')], publish: true })).toThrow(
    /Kontrast/,
  );
  expect(() => prepareWebsite(state, { publish: true })).toThrow(/bereits/);
});

it('verwirft ungültige Teilschritte, fremde Bilder, veraltete Ziele und gefährliche Pfade vollständig', () => {
  const before = structuredClone(state);
  for (const edit of [
    set('style.__proto__.astra', 'x'),
    set('constructor.prototype.astra', 'x'),
    set('pages.-1.blocks.0.title', 'x'),
    set('pages.home.blocks.missing.text', 'x'),
    set(hero + '.social.phoneCoverHeight', 990),
    set(hero + '.img', '20ab9538-240a-43cc-b4cc-bf4d2dbdb59d'),
    set('pages.home.blocks', []),
    set('pages.home', site.pages[0]),
    set('format', 2),
    set('nav.start.target', 'url:javascript:alert(1)'),
    set('style.specialField', 'x'),
    { op: 'insert', path: 'nav', index: 2, value: site.nav[0] },
    { op: 'move', path: 'pages.home.blocks.posts', index: 2 },
  ])
    expect(() => prepareWebsite(state, { edits: [set('brand', 'Test'), edit] })).toThrow();
  expect(() => prepareWebsite(state, { revision: 5, edits: [set('brand', 'Test')] })).toThrow();
  expect(state).toEqual(before);
  expect({}).not.toHaveProperty('astra');
});

it('sendet weder die Vorversionen noch interne Profil- und Zieldaten an das Modell', () => {
  const context = websiteContext({
    ...state,
    draft: site,
    live: { ...site, brand: 'Privat' },
    creator: { name: 'Privat', email: 'Privat' },
    history: [{ date: 'Privat', site }],
    targets: [{ ...state.targets[0], excerpt: 'Privat' }],
  });
  expect(context).not.toContain('Privat');
  expect(JSON.parse(context)).toMatchObject({
    site: { brand: 'Atelier' },
    draft: true,
    images: [image],
    targets: [{ key: 'hub:posts' }],
  });
});

it('behält ausgeblendete automatische Bereiche auch nach dem Löschen ihres letzten Blocks aus der Website heraus', () => {
  const data = structuredClone(state);
  data.live!.pages[0]!.blocks.push({ id: 'wuensche', kind: 'wishlist', visible: false, title: 'Wünsche' });
  const { body } = prepareWebsite(data, { edits: [{ op: 'remove', path: 'pages.home.blocks.wuensche' }] });
  expect(body.site.managedAreas).toEqual(['wishlist']);
});

it('kürzt grosse Website-Inhalte und entfernt URL-Geheimnisse aus dem Modellkontext', () => {
  const data = structuredClone(state);
  data.live!.foot = [{ id: 'partner', label: 'Extern', target: 'url:https://example.org/?token=SECRET' }];
  expect(websiteContext(data)).not.toContain('SECRET');
  data.live!.pages[0]!.blocks.push(
    ...Array.from({ length: 50 }, (_, i) => ({
      id: 'row' + i,
      kind: 'text' as const,
      title: 'Zeile',
      text: 'x'.repeat(500),
      visible: true,
    })),
  );
  const context = websiteContext(data);
  expect(context.length).toBeLessThan(12000);
  expect(JSON.parse(context).site.pages[0].blocks[0].id).toBe('intro');
});
