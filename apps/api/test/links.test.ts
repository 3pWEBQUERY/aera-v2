import { randomUUID } from 'node:crypto';
import { hashToken } from '@aera/core/tokens';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

type Block = { id?: string; kind: string; is_visible?: boolean; content?: object };
const HEADER = { kind: 'header' };
let count = 0;
async function creator({ published = true } = {}) {
  const handle = `links${++count}`;
  const client = await h.signIn(`${handle}@example.com`);
  for (const [n, body] of [
    [1, { name: 'Mira Vale', handle, birth_date: '1996-03-14' }],
    [2, { creator_types: ['music'] }],
    [3, { features: [] }],
    [4, { accent_color: '#3b5bdb' }],
    [5, { kind: 'tier', tier_name: 'Backstage', monthly_price: { amount_minor: 500, currency: 'CHF' } }],
  ] as const)
    expect((await client.request('PUT', `/v1/onboarding/steps/${n}`, body)).statusCode).toBe(200);
  const { id } = await h.db.creators.findUniqueOrThrow({ where: { handle } });
  if (published)
    await h.db.creators.update({ where: { id }, data: { status: 'published', published_at: new Date() } });
  const save = (blocks: Block[], settings?: object) =>
    client.request('PATCH', '/v1/pages/links', {
      settings,
      sections: blocks.map((block) => ({ is_visible: true, content: {}, ...block })),
    });
  const shown = async (visitor = h.browser()) =>
    (await visitor.request('GET', `/v1/creators/${handle}?page=links`)).json().page;
  const image = (data: object = {}) =>
    h.db.media_assets.create({
      data: {
        creator_id: id,
        uploaded_by: client.user.id,
        kind: 'image',
        purpose: 'public_image',
        status: 'ready',
        file_name: 'bild.png',
        mime_type: 'image/png',
        size_bytes: 1,
        ...data,
      },
    });
  return { ...client, id, handle, save, shown, image, origin: `https://${handle}.aera.example` };
}
const link = (content: object = {}, id = randomUUID()) => ({
  id,
  kind: 'link',
  content: { title: 'Neues Video', url: 'https://video.example/1', ...content },
});

describe('Bausteine der Link-Seite (S-5)', () => {
  it('übersetzt die neuen Bausteine und prüft beide Vergleichsbilder', async () => {
    const c = await creator();
    const image = await c.image();
    const other = await creator();
    const foreign = await other.image();
    const compare = (second: string) => ({
      kind: 'compare',
      content: { items: [{ image_media_id: image.id }, { image_media_id: second }] },
    });
    expect((await c.save([HEADER, compare(foreign.id)])).statusCode).toBe(422);
    const url = 'https://tour.example/start';
    const id = randomUUID();
    const saved = await c.save(
      [
        HEADER,
        { kind: 'spotlight', content: { title: 'Tour', label: 'Ansehen', url } },
        { kind: 'folder', content: { title: 'Sammlung', items: [{ id, title: 'Karten', url }] } },
        { kind: 'quotes', content: { items: [{ quote: 'Super', author: 'Mira' }] } },
        compare((await c.image()).id),
      ],
      { intro: 'Unterwegs', directory: 'list', hide_tools: true },
    );
    expect(saved.statusCode).toBe(200);
    const texts = [
      { source: 'Unterwegs', text: 'On tour' },
      { source: 'Ansehen', text: 'View' },
      { source: 'Karten', text: 'Tickets' },
      { source: 'Super', text: 'Great' },
    ];
    const translation = (await c.request('GET', '/v1/creators/me/translation')).json();
    for (const { source } of texts)
      expect(translation.texts).toContainEqual({ source, group: 'links', text: null });
    await c.request('PUT', '/v1/creators/me/translation', { is_published: true, texts });
    const page = (await h.browser().request('GET', `/v1/creators/${c.handle}?page=links&locale=en`)).json()
      .page;
    expect(page.settings).toMatchObject({ intro: 'On tour', directory: 'list', hide_tools: true });
    expect(page.sections[1].content).toMatchObject({ label: 'View', url });
    expect(page.sections[2].content.items).toEqual([{ id, title: 'Tickets', url }]);
    expect(page.sections[3].content.items).toEqual([{ quote: 'Great', author: 'Mira' }]);
    expect(page.sections[4].content.items[0].image.media_id).toBe(image.id);
    expect((await c.shown()).settings.intro).toBe('Unterwegs');
  });

  it('legt sie mit der Seite an und zeigt Bausteine samt Bildern öffentlich', async () => {
    const c = await creator();
    const first = (await c.request('GET', '/v1/pages/links')).json();
    expect(first.sections.map((s: Block) => s.kind)).toEqual(['header', 'offers', 'posts']);
    expect(first.settings).toEqual({});

    const image = await c.image();
    const row = link({ image_media_id: image.id, layout: 'card' });
    const pictures = { kind: 'pictures', content: { items: [{ image_media_id: image.id, alt: 'Bühne' }] } };
    const socials = {
      kind: 'socials',
      content: { items: [{ network: 'instagram', url: 'https://www.instagram.com/mira' }] },
    };
    const saved = await c.save([HEADER, socials, row, { ...link(), is_visible: false }, pictures]);
    expect(saved.statusCode).toBe(200);
    // Die Kennung aus dem Editor bleibt, auch beim nächsten Sichern.
    expect(saved.json().sections[2]).toMatchObject({
      id: row.id,
      content: { image: { media_id: image.id } },
    });
    expect((await c.save([HEADER, socials, row])).json().sections[2].id).toBe(row.id);
    await c.save([HEADER, socials, row, { ...link(), is_visible: false }, pictures]);
    expect((await c.shown()).sections).toMatchObject([
      { kind: 'header' },
      socials,
      { id: row.id, content: { title: 'Neues Video', image: { media_id: image.id } } },
      { kind: 'pictures', content: { items: [{ alt: 'Bühne', image: { media_id: image.id } }] } },
    ]);
  });

  it('nimmt nur sichere Adressen, eigene Bilder und passende Bausteine', async () => {
    const [c, other] = [await creator(), await creator()];
    for (const url of ['javascript:alert(1)', 'data:text/html,x', 'video.example', 'https://a@b.example/'])
      expect((await c.save([HEADER, link({ url })])).statusCode, url).toBe(422);
    const foreign = await other.image();
    const content = { image_media_id: (await c.image({ purpose: 'content' })).id };
    for (const block of [
      link({ image_media_id: foreign.id }),
      link(content),
      link({ lock: 'code' }),
      { kind: 'about' },
      { kind: 'embed', content: { url: 'https://boese.example/' } },
      { kind: 'socials', content: { items: [{ network: 'instagram', url: 'https://boese.example/' }] } },
      { kind: 'contact', content: { name: 'Mira', email: 'a@b.ch?bcc=x@y.ch' } },
    ])
      expect((await c.save([HEADER, block])).statusCode, JSON.stringify(block)).toBe(422);
    expect((await c.save([HEADER, { kind: 'offers' }, { kind: 'offers' }])).statusCode).toBe(422);
    expect((await c.save([link(), HEADER])).statusCode).toBe(422);
    const home = { sections: [{ ...HEADER, is_visible: true, content: {} }], settings: {} };
    expect((await c.request('PATCH', '/v1/pages/home', home)).statusCode).toBe(422);
  });

  it('übernimmt keine Kennung, die schon jemand anderem gehört', async () => {
    const [c, other] = [await creator(), await creator()];
    const row = link();
    await other.save([HEADER, row]);
    const saved = await c.save([HEADER, row]);
    expect(saved.statusCode).toBe(200);
    expect(saved.json().sections[1].id).not.toBe(row.id);
    expect((await other.shown()).sections[1].id).toBe(row.id);
  });

  it('zeigt geplante Bausteine erst zu ihrer Zeit', async () => {
    const c = await creator();
    const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    await c.save([
      HEADER,
      link({ title: 'später', from: at(1) }),
      link({ title: 'vorbei', until: at(-1) }),
      link({ title: 'jetzt', from: at(-1), until: at(1) }),
    ]);
    const { sections } = await c.shown();
    expect(sections.map((s: { content: object }) => s.content)).toEqual([
      {},
      { title: 'jetzt', url: 'https://video.example/1' },
    ]);
  });

  it('speichert das Aussehen und lehnt unlesbare Farben ab', async () => {
    const c = await creator();
    const image = await c.image();
    const settings = { background: { kind: 'image', image_media_id: image.id, dim: 70 }, style: 'glass' };
    expect((await c.save([HEADER], settings)).statusCode).toBe(200);
    expect((await c.shown()).settings).toMatchObject({
      style: 'glass',
      background: { dim: 70, image: { media_id: image.id } },
    });
    const bad = { background: { kind: 'gradient', from: '#ffffff', to: '#000000' } };
    expect((await c.save([HEADER], bad)).statusCode).toBe(422);
    expect((await c.save([HEADER], { redirect_url: 'javascript:alert(1)' })).statusCode).toBe(422);
  });
});

describe('Gesperrte Links', () => {
  const open = (c: { origin: string }, id: string, body: object, visitor = h.browser()) =>
    visitor.request('POST', `/v1/link-blocks/${id}/open`, body, { origin: c.origin });

  it('verrät Adresse und Code erst, wenn der Code stimmt', async () => {
    const c = await creator();
    const row = link({ lock: 'code', code: 'Backstage' });
    await c.save([HEADER, row]);
    expect((await c.shown()).sections[1].content).toEqual({ title: 'Neues Video', lock: 'code' });
    const wrong = await open(c, row.id, { code: 'falsch' });
    expect(wrong.statusCode).toBe(422);
    expect(wrong.json().errors).toMatchObject([{ field: 'code', code: 'wrong_code' }]);
    expect((await open(c, row.id, { code: ' backstage ' })).json()).toEqual({
      url: 'https://video.example/1',
    });
    const visitor = h.browser();
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await open(c, row.id, { code: `x${i}` }, visitor)).statusCode);
    expect(codes.at(-1)).toBe(429);
  });

  it('fragt nach dem Alter und öffnet Links für Follower nach dem Folgen', async () => {
    const c = await creator();
    const [adult, fans] = [link({ lock: 'age' }), link({ lock: 'follow' })];
    await c.save([HEADER, adult, fans]);
    expect((await open(c, adult.id, {})).statusCode).toBe(422);
    expect((await open(c, adult.id, { adult: true })).statusCode).toBe(200);
    expect(code(await open(c, fans.id, {}))).toEqual([403, 'follow_required']);

    const fan = await h.signIn(`fan-${c.handle}@example.com`);
    expect((await c.shown(fan)).sections[2].content.url).toBeUndefined();
    await fan.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
    expect((await c.shown(fan)).sections[2].content.url).toBe('https://video.example/1');
    expect((await open(c, fans.id, {}, fan)).statusCode).toBe(200);
  });

  it('gibt nichts heraus, was gerade nicht auf der Seite steht', async () => {
    const [c, draft] = [await creator(), await creator({ published: false })];
    const [hidden, planned, secret] = [link(), link({ from: '2999-01-01T00:00:00Z' }), link()];
    await c.save([HEADER, { ...hidden, is_visible: false }, planned]);
    await draft.save([HEADER, secret]);
    for (const id of [hidden.id, planned.id, secret.id, randomUUID()])
      expect((await open(c, id, {})).statusCode).toBe(404);
  });
});

describe('Auswertung der Link-Seite (V-8)', () => {
  it('zählt Aufrufe und Klicks ohne die eigenen und ohne Suchmaschinen', async () => {
    const c = await creator();
    const row = link();
    const socials = {
      id: randomUUID(),
      kind: 'socials',
      content: { items: [{ network: 'tiktok', url: 'https://www.tiktok.com/@mira' }] },
    };
    await c.save([HEADER, row, socials]);
    const from = { origin: c.origin, 'user-agent': 'Mozilla/5.0 (iPhone)' };
    const visit = (client = h.browser(), headers: Record<string, string> = from, body = {}) =>
      client.request('POST', '/v1/visits', { handle: c.handle, page: 'links', ...body }, headers);
    const click = (id: string, body = {}, client = h.browser(), headers: Record<string, string> = from) =>
      client.request('POST', `/v1/link-blocks/${id}/clicks`, body, headers);
    await visit(h.browser(), from, { referrer: 'https://www.instagram.com/' });
    await visit(h.browser(), { ...from, 'user-agent': 'Mozilla/5.0 (Macintosh)' });
    await visit(c, { origin: c.origin });
    await visit(h.browser(), { ...from, 'user-agent': 'Googlebot' });
    expect((await click(row.id)).statusCode).toBe(204);
    await click(socials.id, { network: 'tiktok' });
    // Ein erfundener Dienst legt keine eigene Zeile an.
    await click(socials.id, { network: 'erfunden' });
    await click(row.id, {}, c, { origin: c.origin });
    await click(row.id, {}, h.browser(), { ...from, 'user-agent': 'Googlebot' });
    expect((await click(randomUUID())).statusCode).toBe(404);

    const today = new Date().toISOString().slice(0, 10);
    const day = (n: number) => new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);
    const stats = await c.request('GET', `/v1/link-page/stats?from=${day(-1)}&to=${day(1)}`);
    expect(stats.json()).toMatchObject({
      views: 2,
      clicks: 3,
      views_by_device: expect.arrayContaining([
        { key: 'mobile', count: 1 },
        { key: 'desktop', count: 1 },
      ]),
      views_by_source: expect.arrayContaining([{ key: 'instagram', count: 1 }]),
      clicks_by_block: [
        { key: socials.id, count: 2 },
        { key: row.id, count: 1 },
      ],
      clicks_by_network: [{ key: 'tiktok', count: 1 }],
    });
    expect((await c.request('GET', '/v1/link-page/stats?from=2026-02-01&to=2026-01-01')).statusCode).toBe(
      422,
    );
  });

  it('nimmt Klicks nur von Seiten der Plattform an, auch von der kurzen Domain', async () => {
    const c = await creator();
    const row = link();
    await c.save([HEADER, row]);
    const from = async (origin: string) =>
      (await h.browser().request('POST', `/v1/link-blocks/${row.id}/clicks`, {}, { origin })).statusCode;
    expect(await from('https://boese.example')).toBe(403);
    expect(await from('https://kurz.example')).toBe(204);
  });
});

describe('Kontaktformular der Link-Seite (S-5)', () => {
  const form = (content: object = {}) => ({
    id: randomUUID(),
    kind: 'form',
    content: {
      title: 'Booking',
      ask_phone: true,
      items: [{ question: 'Wo?' }, { question: 'Wann?' }],
      ...content,
    },
  });
  const lea = { name: ' Lea\nMeier ', email: 'lea@example.com', message: 'Spielst du bei uns?' };
  const send = (block: { id: string }, body: object = {}, visitor = h.browser()) =>
    visitor.request('POST', `/v1/link-blocks/${block.id}/requests`, { ...lea, ...body });
  const list = async (c: Awaited<ReturnType<typeof creator>>) =>
    (await c.request('GET', '/v1/link-page/requests')).json();

  it('nimmt Anfragen an, meldet sie und zeigt sie nur dem Creator', async () => {
    const [c, other] = [await creator(), await creator()];
    const block = form();
    expect((await c.save([HEADER, block])).statusCode).toBe(200);
    expect((await send(block, { phone: '079 123 45 67', answers: ['', 'Im Mai'] })).statusCode).toBe(204);
    const { items, unread } = await list(c);
    expect(unread).toBe(1);
    expect(items).toMatchObject([
      {
        form_title: 'Booking',
        name: 'Lea Meier',
        email: 'lea@example.com',
        phone: '079 123 45 67',
        message: 'Spielst du bei uns?',
        answers: [{ question: 'Wann?', answer: 'Im Mai' }],
        read_at: null,
      },
    ]);
    expect(h.jobs).toContainEqual(['link_request', items[0].id]);

    expect((await list(other)).items).toEqual([]);
    const path = `/v1/link-page/requests/${items[0].id}`;
    expect((await other.request('DELETE', path)).statusCode).toBe(404);
    expect((await c.request('POST', '/v1/link-page/requests/read')).statusCode).toBe(204);
    expect(await list(c)).toMatchObject({ unread: 0, items: [{ read_at: expect.any(String) }] });
    expect((await c.request('DELETE', path)).statusCode).toBe(204);
    expect((await list(c)).items).toEqual([]);
  });

  it('prüft die Angaben und nimmt nur an, was das Formular fragt', async () => {
    const c = await creator();
    const [full, short, hidden, other] = [
      form(),
      form({ no_message: true, ask_phone: undefined }),
      form(),
      link(),
    ];
    await c.save([HEADER, full, short, { ...hidden, is_visible: false }, other]);
    for (const body of [{ name: ' ' }, { email: 'lea' }, { email: 'a@b.ch\nbcc: x@y.ch' }, { message: ' ' }])
      expect((await send(full, body)).statusCode).toBe(422);
    expect((await send(hidden)).statusCode).toBe(404);
    expect((await send(other)).statusCode).toBe(404);
    expect((await send(short, { phone: '079' })).statusCode).toBe(204);
    expect((await list(c)).items).toMatchObject([{ phone: null, message: null }]);
  });

  it('hält Programme und Fluten auf', async () => {
    const c = await creator();
    const block = form();
    await c.save([HEADER, block]);
    expect((await send(block, { website: 'https://spam.example' })).statusCode).toBe(204);
    expect((await list(c)).items).toEqual([]);
    const visitor = h.browser();
    for (let i = 0; i < 5; i++) expect((await send(block, {}, visitor)).statusCode).toBe(204);
    expect((await send(block, {}, visitor)).statusCode).toBe(429);
    expect((await send(block)).statusCode).toBe(204);
  });
});

describe('Weitere Link-Seiten (S-5)', () => {
  it('haben eigene Adresse, eigenen Inhalt und eigene Zahlen', async () => {
    const [c, other] = [await creator(), await creator()];
    const row = link();
    await c.save([HEADER, row], { shape: 'square', redirect_url: 'https://shop.example/' });
    const create = (body: object) => c.request('POST', '/v1/link-pages', body);
    const copy = await create({ name: 'Tour 2027', slug: 'Tour', copy_from: '' });
    expect([copy.statusCode, copy.json()]).toEqual([201, { name: 'Tour 2027', slug: 'tour' }]);
    expect((await create({ name: 'Leer', slug: 'leer' })).statusCode).toBe(201);
    expect((await create({ name: 'Nochmals', slug: 'tour' })).statusCode).toBe(409);
    expect((await create({ name: 'Falsch', slug: 'a b' })).statusCode).toBe(422);
    expect((await create({ name: 'Kopie', slug: 'kopie', copy_from: 'fehlt' })).statusCode).toBe(404);

    const shown = async (slug: string) =>
      (await h.browser().request('GET', `/v1/creators/${c.handle}?page=links&slug=${slug}`)).json().page;
    const tour = await shown('tour');
    expect(tour.settings).toEqual({ shape: 'square' });
    expect(tour.sections).toMatchObject([HEADER, { kind: 'link', content: row.content }]);
    expect(tour.sections[1].id).not.toBe(row.id);
    expect((await shown('leer')).sections).toMatchObject([HEADER]);
    expect(
      (
        await c.request('PATCH', '/v1/pages/links?slug=leer', {
          sections: [HEADER, link()].map((block) => ({ is_visible: true, content: {}, ...block })),
        })
      ).statusCode,
    ).toBe(200);
    expect((await shown('leer')).sections).toHaveLength(2);
    expect((await c.shown()).sections).toHaveLength(2);

    const from = { origin: c.origin, 'user-agent': 'Mozilla/5.0 (iPhone)' };
    const visit = (slug?: string) =>
      h.browser().request('POST', '/v1/visits', { handle: c.handle, page: 'links', slug }, from);
    await visit();
    await visit('tour');
    await visit('tour');
    await visit('fehlt');
    await h.browser().request('POST', `/v1/link-blocks/${tour.sections[1].id}/clicks`, {}, from);
    const day = new Date().toISOString().slice(0, 10);
    const next = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
    const stats = async (slug: string) =>
      (await c.request('GET', `/v1/link-page/stats?from=${day}&to=${next}&slug=${slug}`)).json();
    expect(await stats('')).toMatchObject({ views: 1, clicks: 0 });
    expect(await stats('tour')).toMatchObject({
      views: 2,
      clicks: 1,
      views_by_source: [{ key: 'direct', count: 2 }],
      views_by_device: [{ key: 'mobile', count: 2 }],
      clicks_by_block: [{ key: tour.sections[1].id, count: 1 }],
    });

    const change = (body: object, who = c) => who.request('PATCH', '/v1/link-pages/tour', body);
    expect((await change({ slug: 'leer' })).statusCode).toBe(409);
    expect((await change({ name: 'x' }, other)).statusCode).toBe(404);
    expect((await change({ name: 'Festivals', slug: 'festivals' })).statusCode).toBe(200);
    expect((await c.request('DELETE', '/v1/link-pages/leer')).statusCode).toBe(204);
    expect((await c.request('GET', '/v1/link-pages')).json()).toEqual([
      { name: 'Festivals', slug: 'festivals' },
    ]);
  });

  it('gibt es höchstens zehn', async () => {
    const c = await creator();
    for (let i = 0; i <= 10; i++)
      expect((await c.request('POST', '/v1/link-pages', { name: `${i}`, slug: `s${i}` })).statusCode).toBe(
        i < 10 ? 201 : 409,
      );
  });
});

describe('Termine auf der Link-Seite (S-5)', () => {
  const booking = () => ({
    id: randomUUID(),
    kind: 'booking',
    content: {
      title: 'Kennenlernen',
      place: 'https://meet.example/mira',
      minutes: 60,
      notice: 1,
      ahead: 7,
      items: ['1', '2', '3', '4', '5', '6', '7'].map((weekday) => ({ weekday, from: '09:00', to: '11:00' })),
    },
  });
  const lea = { name: 'Lea', email: 'lea@example.com', time_zone: 'Europe/London' };
  const slots = async (id: string) =>
    (await h.browser().request('GET', `/v1/link-blocks/${id}/slots`)).json();
  const book = (id: string, start: string, body: object = {}) =>
    h
      .browser()
      .request(
        'POST',
        `/v1/link-blocks/${id}/bookings`,
        { ...lea, start, ...body },
        { 'accept-language': 'fr-CH' },
      );

  it('vergibt jede Zeit einmal und verrät den Ort nicht öffentlich', async () => {
    const [c, other] = [await creator(), await creator()];
    const [one, two] = [booking(), booking()];
    expect((await c.save([HEADER, one, two])).statusCode).toBe(200);
    expect(JSON.stringify(await c.shown())).not.toContain('meet.example');
    const free = await slots(one.id);
    expect(free.minutes).toBe(60);
    expect(free.slots.length).toBeGreaterThanOrEqual(12);
    const start = free.slots.at(-1);
    const codes = (await Promise.all([book(one.id, start), book(two.id, start)])).map((r) => r.statusCode);
    expect(codes.sort()).toEqual([204, 409]);
    expect((await slots(two.id)).slots).not.toContain(start);
    for (const wrong of [{ time_zone: 'Mond' }, { name: '' }, { email: 'x' }])
      expect((await book(one.id, free.slots[0], wrong)).statusCode).toBe(422);
    expect((await book(one.id, '2020-01-01T09:00:00Z')).statusCode).toBe(409);
    expect((await book(one.id, free.slots[0], { website: 'x' })).statusCode).toBe(204);

    const list = async (who = c) => (await who.request('GET', '/v1/link-page/bookings')).json();
    const [row, ...rest] = await list();
    expect(rest).toEqual([]);
    expect(row).toMatchObject({ name: 'Lea', starts_at: start, place: 'https://meet.example/mira' });
    expect(h.jobs).toContainEqual(['booked_visitor', row.id]);
    expect(h.jobs).toContainEqual(['booked_creator', row.id]);
    expect(await list(other)).toEqual([]);
    const cancel = `/v1/link-page/bookings/${row.id}/cancel`;
    expect((await other.request('POST', cancel)).statusCode).toBe(404);
    expect((await c.request('POST', cancel)).statusCode).toBe(204);
    expect(h.jobs).toContainEqual(['canceled_visitor', row.id]);
    expect((await slots(two.id)).slots).toContain(start);
  });

  it('lässt sich mit dem Link aus der E-Mail absagen', async () => {
    const c = await creator();
    const block = booking();
    await c.save([HEADER, block]);
    const [start] = (await slots(block.id)).slots;
    await book(block.id, start);
    const token = randomUUID();
    const { id, locale } = await h.db.link_bookings.findFirstOrThrow({ where: { creator_id: c.id } });
    expect(locale).toBe('fr');
    await h.db.link_bookings.update({ where: { id }, data: { cancel_token_hash: hashToken(token) } });
    const post = (path: string, value: string = token) =>
      h.browser().request('POST', `/v1/link-bookings/${path}`, { token: value });
    expect((await post('view')).json()).toMatchObject({
      creator_name: 'Mira Vale',
      title: 'Kennenlernen',
      starts_at: start,
      time_zone: 'Europe/London',
      status: 'booked',
    });
    expect((await post('view', 'falsch')).statusCode).toBe(404);
    expect((await post('cancel')).statusCode).toBe(204);
    expect((await post('cancel')).statusCode).toBe(409);
    expect((await post('view')).json().status).toBe('canceled');
    expect(h.jobs).toContainEqual(['canceled_creator', id]);
  });
});
