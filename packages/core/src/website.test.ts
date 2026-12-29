import { expect, it } from 'vitest';
import {
  entriesFor,
  imageIds,
  layoutSections,
  managedAreas,
  publicationIssue,
  references,
  selectableEntries,
  website,
  type Block,
  type Website,
} from './website';

const posts: Block = { id: 'posts', kind: 'posts', title: 'Beiträge', visible: true };
const site: Website = {
  format: 1,
  type: 'classic',
  brand: 'Atelier',
  style: { bg: '#ffffff', ink: '#121212', color: '#22552d', font: 'sans', r: 8, gap: 28 },
  pages: [{ id: 'home', name: 'Start', slug: '', blocks: [posts] }],
  nav: [],
  foot: [],
};

it('liest bisherige Websites ohne neue Layoutvorgaben', () => {
  expect(website.parse(site)).toStrictEqual(site);
  expect(managedAreas(site)).toEqual([]);
});

it('prüft die Geschenkkarte und nimmt ihr Bild in die Besitzprüfung auf', () => {
  const image = '20ab9538-240a-43cc-b4cc-bf4d2dbdb59c';
  const tier = 'ca4340c4-5f94-4293-9b80-c82d67105376';
  const gift = { image, tier, visible: true, showImage: true, text: 'Zugang verschenken', months: 6 };
  const doc = { ...site, article: { gift } };
  expect(website.parse(doc)).toStrictEqual(doc);
  expect(imageIds(website.parse(doc))).toEqual([image]);
  for (const invalid of [
    { months: 2 },
    { tier: 'abc' },
    { image: 'https://test.example/' },
    { text: 'a'.repeat(121) },
  ]) {
    expect(website.safeParse({ ...site, article: { gift: invalid } }).success).toBe(false);
  }
});

it('speichert Karten, Übersichtslinks und den Bildausschnitt je Abschnitt', () => {
  const custom = (settings: object) => ({
    ...site,
    pages: [{ ...site.pages[0], blocks: [{ ...posts, ...settings }] }],
  });
  for (const linkPosition of ['left', 'right', 'title']) {
    const doc = custom({ linkPosition, cardBackground: false, titleSize: 32 });
    expect(website.parse(doc)).toStrictEqual(doc);
  }
  const crop = custom({ kind: 'hero', focalX: 100, focal: 0, imageZoom: 300 });
  expect(website.parse(crop)).toStrictEqual(crop);
  for (const invalid of [
    { linkPosition: 'elsewhere' },
    { cardBackground: 'none' },
    { focalX: -1 },
    { focalX: 101 },
    { imageZoom: 99 },
    { imageZoom: 301 },
  ])
    expect(website.safeParse(custom(invalid)).success).toBe(false);
});

it('prüft die individuellen Titel, Kanäle, Navigation und Fusszeile', () => {
  const hero: Block = {
    id: 'start',
    kind: 'hero',
    title: 'Willkommen',
    visible: true,
    arrange: 'split',
    titleSize: 64,
    titleColor: '#ffdd33',
    channels: 'text',
    channelSize: 30,
    channelAlign: 'right',
    channelDisplay: 'both',
    hiddenNetworks: ['twitch', 'instagram'],
  };
  const custom = (values = {}) => ({
    ...site,
    type: 'split',
    menuStyle: 'compact',
    menuDirection: 'horizontal',
    footerTitle: 'Atelier',
    footerTitleSize: 20,
    footerTitleColor: '#222222',
    footerTextSize: 15,
    footerAlign: 'center',
    footerPad: 0,
    footerDivider: false,
    footerBackground: '#ffffff',
    footerColor: '#444444',
    pages: [{ ...site.pages[0]!, blocks: [{ ...hero, ...values }, posts] }],
  });
  expect(website.parse(custom())).toStrictEqual(custom());
  for (const invalid of [
    { titleSize: 141 },
    { titleColor: 'red' },
    { channelSize: 15 },
    { channelAlign: 'bottom' },
    { channelDisplay: 'custom' },
    { hiddenNetworks: ['unknown'] },
    { channels: 'side' },
  ])
    expect(website.safeParse(custom(invalid)).success).toBe(false);
  for (const invalid of [
    { menuDirection: 'row' },
    { footerTitleSize: 81 },
    { footerColor: 'black' },
    { footerPad: -1 },
  ])
    expect(website.safeParse({ ...custom(), ...invalid }).success).toBe(false);
});

it('speichert Wunschlisten und Vereinshefte unabhängig und prüft die Gestaltung', () => {
  const img = '183864eb-b4f6-4f39-a97e-ad4ae8d63c4b';
  const book: Block = {
    id: 'book',
    kind: 'football',
    visible: true,
    title: 'FC Atelier',
    bookId: '71937374-c1f7-47aa-b415-ea522f1e5289',
    img,
    focal: 38,
    overlay: 60,
    bookStyle: 'compact',
    bookButton: 'Heft öffnen',
    meta: false,
  };
  const wishes: Block = {
    id: 'wish',
    kind: 'wishlist',
    visible: true,
    title: 'Wunschliste',
    view: 'slider',
    limit: 4,
    cols: 2,
    autoplaySeconds: 3,
    sliderNav: 'title',
  };
  const custom = (opts = {}) => ({
    ...site,
    pages: [
      site.pages[0]!,
      { id: 'fans', name: 'Fans', slug: 'fans', blocks: [wishes, { ...book, ...opts }] },
    ],
  });
  const parsed = website.parse(custom());
  expect(parsed).toStrictEqual(custom());
  expect(imageIds(parsed)).toEqual([img]);
  expect(managedAreas(parsed)).toEqual(['wishlist', 'football']);
  expect(managedAreas({ ...site, managedAreas: ['wishlist'] })).toEqual(['wishlist']);
  for (const invalid of [
    { overlay: -1 },
    { overlay: 101 },
    { bookId: 'x' },
    { bookStyle: 'unknown' },
    { bookButton: 'a'.repeat(161) },
  ]) {
    expect(website.safeParse(custom(invalid)).success).toBe(false);
  }
});

it('speichert für jeden Slider ein eigenes Wechselintervall von 2 bis 30 Sekunden', () => {
  const pages = (autoplaySeconds: number) => [
    { ...site.pages[0]!, blocks: [{ ...posts, view: 'slider', cols: 2, limit: 4, autoplaySeconds }] },
  ];
  const hubs = (autoplaySeconds: number) => ({ club: { view: 'slider', cols: 2, autoplaySeconds } });
  const article = (autoplaySeconds: number) => ({ list: 'slider', autoplaySeconds });
  const next = { ...site, pages: pages(2), hubs: hubs(5), article: article(30) };
  expect(website.parse(next)).toStrictEqual(next);
  for (const seconds of [0, 1, 2.5, 31]) {
    expect(website.safeParse({ ...site, pages: pages(seconds) }).success).toBe(false);
    expect(website.safeParse({ ...site, hubs: hubs(seconds) }).success).toBe(false);
    expect(website.safeParse({ ...site, article: article(seconds) }).success).toBe(false);
  }
});

it('speichert die Position der Slider-Navigation pro Abschnitt und Übersicht', () => {
  const pages = (sliderNav: string) => [
    { ...site.pages[0]!, blocks: [{ ...posts, view: 'slider', sliderNav }] },
  ];
  const hubs = (sliderNav: string) => ({ club: { view: 'slider', sliderNav } });
  const article = (sliderNav: string) => ({ list: 'slider', sliderNav });
  for (const position of ['left', 'center', 'right', 'title']) {
    const next = { ...site, pages: pages(position), hubs: hubs('right'), article: article('title') };
    expect(website.parse(next)).toStrictEqual(next);
  }
  expect(website.safeParse({ ...site, pages: pages('top') }).success).toBe(false);
  expect(website.safeParse({ ...site, hubs: hubs('top') }).success).toBe(false);
  expect(website.safeParse({ ...site, article: article('top') }).success).toBe(false);
});

it('speichert pro Übersicht ein eigenes Layout und prüft die Spaltenzahlen', () => {
  const hubs = Object.fromEntries(layoutSections.map((key) => [key, { view: 'slider', cols: 3 }]));
  expect(website.parse({ ...site, hubs }).hubs).toStrictEqual(hubs);
  for (const invalid of [
    { club: { view: 'slider', cols: 0 } },
    { chat: { view: 'grid', cols: 5 } },
    { unknown: { view: 'list' } },
  ]) {
    expect(website.safeParse({ ...site, hubs: invalid }).success).toBe(false);
  }
});

it('akzeptiert für das Website-Logo nur sechsstellige Hexfarben', () => {
  const logo = '20ab9538-240a-43cc-b4cc-bf4d2dbdb59c';
  const tinted = { ...site, logo, logoColor: '#12aBcD' };
  expect(website.parse(tinted)).toStrictEqual(tinted);
  for (const logoColor of ['#fff', 'red', 'url(/bild)', '#abcdef00']) {
    expect(website.safeParse({ ...tinted, logoColor }).success).toBe(false);
  }
});

it('speichert die Darstellung der Übersicht und der einzelnen Abschnitte unabhängig', () => {
  const page = site.pages[0]!;
  const blocks = [
    { ...posts, view: 'grid', cols: 4 },
    { ...posts, id: 'auswahl', view: 'slider', cols: 2 },
  ];
  const next = { ...site, article: { list: 'slider', cols: 1 }, pages: [{ ...page, blocks }] };
  expect(website.parse(next)).toStrictEqual(next);
  for (const cols of [0, 1.5, 5]) {
    expect(website.safeParse({ ...site, article: { list: 'slider', cols } }).success).toBe(false);
    const invalid = [{ ...page, blocks: [{ ...posts, view: 'slider', cols }] }];
    expect(website.safeParse({ ...site, pages: invalid }).success).toBe(false);
  }
});

it('unterscheidet die Anzahl der sichtbaren Karten von der Länge der Auswahl', () => {
  const items = ['A', 'B', 'C'].map((title) => ({
    key: 'post:' + title,
    title,
    path: '/beitrag/' + title,
    group: 'Beiträge',
  }));
  const block: Block = { ...posts, view: 'slider', cols: 1, limit: 2 };
  expect(entriesFor(block, items)).toEqual(items.slice(0, 2));
  expect(entriesFor({ ...block, order: 'manual', chosen: ['post:C', 'post:A'] }, items)).toEqual([
    items[2],
    items[0],
  ]);
});

it('zeigt Themen und bei leeren Foren die Forumskarte und erlaubt beides in der eigenen Auswahl', () => {
  const block: Block = { id: 'diskussion', kind: 'forum', title: 'Forum', visible: true };
  const board = { key: 'board:A', title: 'A', path: '/forum/a', group: 'Forum' };
  const empty = { ...board, key: 'board:B', title: 'B', path: '/forum/b' };
  const chat = { ...board, key: 'room:C', title: 'Chat', path: '/chat/c' };
  const thread = { ...board, key: 'thread:T', title: 'Thema', path: '/forum/a/t', parents: [board.key] };
  const targets = [board, empty, chat, thread];
  expect(entriesFor(block, targets)).toEqual([thread, empty]);
  expect(entriesFor({ ...block, limit: 1 }, targets)).toEqual([thread]);
  expect(entriesFor({ ...block, filter: empty.key }, targets)).toEqual([empty]);
  expect(entriesFor({ ...block, filter: 'board:fehlt' }, targets)).toEqual([]);
  expect(selectableEntries({ ...block, filter: board.key }, targets)).toEqual([board, thread]);
  const manual: Block = { ...block, order: 'manual', chosen: [board.key, thread.key] };
  expect(entriesFor(manual, targets)).toEqual([board, thread]);
  expect(entriesFor({ ...manual, chosen: [] }, targets)).toEqual([]);
  const validate = (b: Block) =>
    publicationIssue({ ...site, pages: [{ ...site.pages[0]!, blocks: [b] }] }, targets);
  expect(validate(manual)).toBeNull();
  expect(validate({ ...manual, filter: empty.key })).toContain('Linkziele');
  expect(validate({ ...manual, chosen: [chat.key] })).toContain('Linkziele');
});

it('sortiert erst innerhalb der Sammlung und hebt genau einen Beitrag hervor', () => {
  const rows = [
    { likes: 0, comments: 9 },
    { likes: 5, comments: 1 },
    { likes: 5, comments: 2 },
    { likes: 99, comments: 55 },
  ].map((v, i) => ({
    ...v,
    title: String(i),
    key: 'post:' + i,
    path: '/beitrag/' + i,
    group: 'Beiträge',
    parents: i === 3 ? [] : ['collection:a'],
  }));
  const single: Block = { ...posts, kind: 'post', filter: 'collection:a', limit: 10 };
  expect(entriesFor(single, rows)).toEqual([rows[0]]);
  expect(entriesFor({ ...single, order: 'reverse' }, rows)).toEqual([rows[2]]);
  expect(entriesFor({ ...single, order: 'popular' }, rows)).toEqual([rows[2]]);
  expect(entriesFor({ ...single, order: 'discussed' }, rows)).toEqual([rows[0]]);
  expect(entriesFor({ ...single, order: 'manual', chosen: ['post:1'] }, rows)).toEqual([rows[1]]);
  expect(entriesFor({ ...single, order: 'manual', chosen: ['post:3'] }, rows)).toEqual([]);
  expect(entriesFor({ ...posts, order: 'popular', limit: 2 }, rows)).toEqual([rows[3], rows[2]]);
  expect(entriesFor({ ...posts, order: 'discussed', limit: 2 }, rows)).toEqual([rows[3], rows[0]]);
  expect(
    references({ ...site, pages: [{ ...site.pages[0]!, blocks: [single] }] }).automatic.has('post:'),
  ).toBe(true);
});

it('validiert die Einstellungen von Beitragskarten und Slider-Buttons', () => {
  const doc = (props: object) => ({
    ...site,
    pages: [{ ...site.pages[0]!, blocks: [{ ...posts, ...props }] }],
  });
  const valid = doc({
    postStyle: 'magazine',
    order: 'popular',
    sliderRadius: 0,
    sliderSize: 28,
    cardBorder: false,
    sectionDivider: true,
    imageRadius: 48,
    postTitleSize: 24,
    dateStyle: 'written',
    excerptLines: 6,
    showImage: true,
    showExcerpt: false,
    showLikes: false,
    showComments: false,
  });
  expect(website.parse(valid)).toEqual(valid);
  for (const invalid of [
    { sliderRadius: 29 },
    { sliderSize: 27 },
    { sliderSize: 57 },
    { sliderSize: 32.5 },
    { cardBorder: 1 },
    { sectionDivider: 'false' },
    { sliderRadius: -1 },
    { postTitleSize: 65 },
    { excerptLines: 0 },
    { imageRadius: -1 },
    { order: 'random' },
    { kind: 'post', order: 'manual', chosen: ['post:1', 'post:2'] },
    { showLikes: 3 },
  ]) {
    expect(website.safeParse(doc(invalid)).success).toBe(false);
  }
});

it('behält Rahmenvorgaben und eigene Werte für Abschnitte, Übersichten und Bereichsseiten', () => {
  const doc = {
    ...site,
    style: { ...site.style, cardBorder: false, sectionDivider: true },
    extraStyles: { goal: { cardBorder: true, sectionDivider: false } },
    article: { list: 'slider', sliderSize: 56, sliderRadius: 28 },
    hubs: { shop: { view: 'slider', sliderSize: 30, sliderRadius: 0 } },
  };
  expect(website.parse(doc)).toEqual(doc);
  expect(website.safeParse({ ...doc, style: { ...doc.style, cardBorder: 'false' } }).success).toBe(false);
  expect(website.safeParse({ ...doc, article: { ...doc.article, sliderSize: 27 } }).success).toBe(false);
});
