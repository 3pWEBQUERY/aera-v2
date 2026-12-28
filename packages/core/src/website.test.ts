import { expect, it } from 'vitest';
import { entriesFor, layoutSections, website, type Block, type Website } from './website';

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
