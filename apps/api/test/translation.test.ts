import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

it('zeigt die Seite in der zweiten Sprache und lässt stehen, was nicht übersetzt ist', async () => {
  const c = await creator(h);
  const lea = await fan(h);
  await h.db.creators.update({ where: { id: c.id }, data: { bio: 'Musik aus Bern' } });
  await h.db.pages.create({
    data: {
      creator_id: c.id,
      kind: 'home',
      seo_title: 'Mira, Musikerin',
      page_sections: {
        create: [
          { kind: 'header', position: 0, content: {} },
          {
            kind: 'faq',
            position: 1,
            content: {
              title: 'Fragen',
              items: [
                { question: 'Wann?', answer: 'Bald' },
                { question: 'Wo?', answer: 'In Bern' },
              ],
            },
          },
        ],
      },
    },
  });
  await h.db.products.create({
    data: { creator_id: c.id, kind: 'file', name: 'Klänge', slug: 'klaenge', status: 'published' },
  });
  const read = async () => (await c.request('GET', '/v1/creators/me/translation')).json();
  const start = await read();
  expect(start).toMatchObject({ page_locale: 'de', locale: 'en', is_published: false });
  expect(start.texts.map((x: { source: string; group: string }) => `${x.group}: ${x.source}`)).toEqual([
    'profile: Musik aus Bern',
    'home: Fragen',
    'home: Wann?',
    'home: Bald',
    'home: Wo?',
    'home: In Bern',
    'home: Mira, Musikerin',
    'products: Klänge',
  ]);

  const texts = [
    { source: 'Musik aus Bern', text: 'Music from Bern' },
    { source: 'Fragen', text: 'Questions' },
    { source: 'Bald', text: 'Soon' },
    { source: 'Mira, Musikerin', text: 'Mira, musician' },
    { source: 'Wo?', text: '  ' },
    { source: 'Steht nirgends', text: 'Nowhere' },
  ];
  const save = (is_published: boolean) =>
    c.request('PUT', '/v1/creators/me/translation', { is_published, texts });
  expect((await save(false)).statusCode).toBe(200);
  const stored = await h.db.page_translations.findFirstOrThrow({ where: { creator_id: c.id } });
  expect(Object.keys(stored.texts as object)).toHaveLength(4);

  const page = async (who: typeof lea, query = '') =>
    (await who.request('GET', `/v1/creators/${c.handle}${query}`)).json();
  // Vor dem Veröffentlichen sieht nur der Creator sie, in der Ansicht als Fan.
  expect(await page(lea, '?locale=en')).toMatchObject({
    locale: 'de',
    locales: ['de'],
    creator: { bio: 'Musik aus Bern' },
  });
  expect((await page(c, '?locale=en&preview_as=visitor')).creator.bio).toBe('Music from Bern');

  await save(true);
  const english = await page(lea, '?locale=en');
  expect(english).toMatchObject({
    locale: 'en',
    locales: ['de', 'en'],
    creator: { bio: 'Music from Bern' },
    page: { seo_title: 'Mira, musician' },
  });
  expect(english.page.sections[1].content).toEqual({
    title: 'Questions',
    items: [
      { question: 'Wann?', answer: 'Soon' },
      { question: 'Wo?', answer: 'In Bern' },
    ],
  });
  expect(await page(lea)).toMatchObject({ locale: 'de', creator: { bio: 'Musik aus Bern' } });

  // Ein geändertes Original gilt wieder selbst, statt etwas Veraltetes zu behaupten.
  await h.db.creators.update({ where: { id: c.id }, data: { bio: 'Musik aus Basel' } });
  expect((await page(lea, '?locale=en')).creator.bio).toBe('Musik aus Basel');
  expect((await read()).texts[0]).toEqual({ source: 'Musik aus Basel', group: 'profile', text: null });
});

it('übersetzt auch die Seiten von Produkten und Bundles', async () => {
  const c = await creator(h);
  await h.db.creator_features.create({ data: { creator_id: c.id, feature: 'shop', enabled: true } });
  const [first, second] = await h.db.products.createManyAndReturn({
    data: [
      { creator_id: c.id, kind: 'file', name: 'Klänge', slug: 'klaenge', status: 'published' },
      { creator_id: c.id, kind: 'file', name: 'Noten', slug: 'noten', status: 'published' },
    ],
  });
  await h.db.bundles.create({
    data: {
      creator_id: c.id,
      name: 'Alles zusammen',
      slug: 'alles',
      status: 'published',
      bundle_items: {
        create: [first!, second!].map(({ id: product_id }, position) => ({
          product_id,
          product_creator_id: c.id,
          position,
        })),
      },
    },
  });
  await c.request('PUT', '/v1/creators/me/translation', {
    is_published: false,
    texts: [
      { source: 'Klänge', text: 'Sounds' },
      { source: 'Alles zusammen', text: 'All in one' },
    ],
  });
  const product = await c.request(
    'GET',
    `/v1/creators/${c.handle}/products/klaenge?locale=en&preview_as=visitor`,
  );
  expect(product.json().name).toBe('Sounds');
  const bundle = await c.request(
    'GET',
    `/v1/creators/${c.handle}/bundles/alles?locale=en&preview_as=visitor`,
  );
  expect(bundle.json()).toMatchObject({
    name: 'All in one',
    products: [{ name: 'Sounds' }, { name: 'Noten' }],
  });
});

it('bearbeitet mehrere Zielsprachen unabhängig und schützt unveröffentlichte Fassungen', async () => {
  const c = await creator(h);
  const visitor = await fan(h);
  await h.db.creators.update({ where: { id: c.id }, data: { bio: 'Musik aus Bern', locale: 'it' } });
  await h.db.pages.create({ data: { creator_id: c.id, kind: 'home' } });
  const path = '/v1/creators/me/translation';
  const save = (locale: string, text: string, is_published: boolean) =>
    c.request('PUT', path, {
      locale,
      is_published,
      texts: [{ source: 'Musik aus Bern', text }],
    });
  expect((await save('fr', 'Musique de Berne', true)).statusCode).toBe(200);
  expect((await save('nl', 'Muziek uit Bern', false)).statusCode).toBe(200);
  expect((await save('es', 'Música de Berna', true)).statusCode).toBe(200);
  expect((await save('it', 'Original', true)).statusCode).toBe(422);
  const show = async (locale: string) =>
    (await visitor.request('GET', `/v1/creators/${c.handle}?locale=${locale}`)).json();
  expect(await show('fr')).toMatchObject({
    locale: 'fr',
    locales: ['it', 'es', 'fr'],
    creator: { bio: 'Musique de Berne' },
  });
  expect(await show('nl')).toMatchObject({
    locale: 'it',
    locales: ['it', 'es', 'fr'],
    creator: { bio: 'Musik aus Bern' },
  });
  expect((await c.request('GET', path + '?locale=unknown')).statusCode).toBe(400);
  const draft = (await c.request('GET', path + '?locale=nl')).json();
  expect(draft).toMatchObject({ locale: 'nl', is_published: false });
  expect(draft.texts[0].text).toBe('Muziek uit Bern');
  expect((await c.request('PATCH', '/v1/me', { locale: 'pt' })).statusCode).toBe(200);
  expect((await c.request('GET', '/v1/me')).json().locale).toBe('pt');
});
