import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator as page } from './fans';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

const text = (value: string) => ({ kind: 'paragraph', content: { text: value } });
async function creator(payouts = true) {
  const c = await page(h);
  await h.db.creators.update({ where: { id: c.id }, data: { name: `Studio ${c.handle}` } });
  await h.db.pages.create({ data: { creator_id: c.id, kind: 'home' } });
  if (payouts)
    await h.db.payout_accounts.create({
      data: {
        creator_id: c.id,
        stripe_account_id: `acct_${randomUUID()}`,
        account_type: 'express',
        country: 'CH',
        payout_currency: 'CHF',
        payouts_enabled: true,
      },
    });
  const list = async (path: string) => (await c.request('GET', `/v1${path}`)).json().items;
  const invite = (to: string, input: object = {}) =>
    c.request('POST', '/v1/guest-posts', { to, share_bps: 3000, topic: 'Farben', ...input });
  const draft = async (body: object = {}) =>
    (
      await c.request('POST', '/v1/posts', {
        type: 'text',
        title: 'Farben mischen',
        blocks: [text('Blau und Gelb')],
        ...body,
      })
    ).json();
  const submit = (id: string, post_id: string) =>
    c.request('POST', `/v1/me/guest-posts/${id}/submit`, { post_id });
  return { ...c, list, invite, draft, submit };
}
type Creator = Awaited<ReturnType<typeof creator>>;
const field = (response: Awaited<ReturnType<Creator['invite']>>) => [
  response.statusCode,
  response.json().errors?.[0]?.field,
  response.json().errors?.[0]?.code,
];
/** Mira lädt Jon ein. */
async function invited(input: object = {}) {
  const [mira, jon] = [await creator(), await creator()];
  const { id } = (await mira.invite(jon.handle, input)).json();
  return { mira, jon, id: id as string };
}

it('bringt den Beitrag eines Gasts als Entwurf auf die Seite, mit Namen und Anteil', async () => {
  const { mira, jon, id } = await invited();
  expect(h.jobs.at(-1)).toEqual(['guest_post_invited', id]);
  expect(await jon.list('/me/guest-posts')).toMatchObject([
    { id, status: 'invited', topic: 'Farben', share_bps: 3000, partner: { handle: mira.handle }, post: null },
  ]);
  const own = await jon.draft();
  const sent = await jon.submit(id, own.id);
  expect(sent.json()).toMatchObject({
    status: 'submitted',
    post: { id: own.id, title: 'Farben mischen', url: null },
  });
  expect(h.jobs.at(-1)).toEqual(['guest_post_submitted', id]);
  expect((await jon.submit(id, own.id)).statusCode).toBe(404);

  const [row] = await mira.list('/guest-posts');
  expect(row).toMatchObject({ status: 'submitted', partner: { handle: jon.handle } });
  expect(row.post.id).not.toBe(own.id);
  const draft = (await mira.request('GET', `/v1/posts/${row.post.id}/draft`)).json();
  expect(draft).toMatchObject({
    status: 'draft',
    guest_name: `Studio ${jon.handle}`,
    blocks: [text('Blau und Gelb')],
    access: [{ kind: 'public' }],
  });
  // Der Beitrag gehört jetzt Mira allein.
  expect((await jon.request('GET', `/v1/posts/${row.post.id}/draft`)).statusCode).toBe(404);
  expect((await mira.request('GET', '/v1/splits')).json().items).toMatchObject([
    { status: 'active', share_bps: 3000, target: { id: row.post.id }, partner: { handle: jon.handle } },
  ]);

  expect((await mira.request('POST', `/v1/posts/${row.post.id}/publish`, {})).statusCode).toBe(200);
  const visitor = h.browser();
  const seen = (await visitor.request('GET', `/v1/creators/${mira.handle}/posts?slug=${draft.slug}`)).json()
    .items[0];
  expect(seen).toMatchObject({
    guest: { name: `Studio ${jon.handle}`, handle: jon.handle, url: expect.stringContaining(jon.handle) },
  });
  expect(await jon.list('/me/guest-posts')).toMatchObject([
    { status: 'published', post: { url: expect.stringContaining(`/beitrag/${draft.slug}`) } },
  ]);
  // Was erschienen ist, nimmt keine Seite der anderen mehr weg.
  expect(code(await jon.request('DELETE', `/v1/me/guest-posts/${id}`))).toEqual([409, 'already_published']);
  expect(code(await mira.request('POST', `/v1/guest-posts/${id}/return`, { note: 'Zu spät' }))).toEqual([
    409,
    'already_published',
  ]);
  // Wer sein Konto löscht, verschwindet als Name.
  await h.db.creators.update({
    where: { id: jon.id },
    data: { status: 'deleted', deleted_at: new Date() },
  });
  const later = (await visitor.request('GET', `/v1/creators/${mira.handle}/posts?slug=${draft.slug}`)).json()
    .items[0];
  expect(later.guest).toBeNull();
});

it('kopiert Dateien samt Fassungen und Umfrage, damit nichts am Gast hängt', async () => {
  const { mira, jon, id } = await invited({ share_bps: 0 });
  const media = await h.db.media_assets.create({
    data: {
      creator_id: jon.id,
      uploaded_by: jon.user.id,
      kind: 'video',
      purpose: 'content',
      status: 'ready',
      file_name: 'film.mp4',
      mime_type: 'video/mp4',
      size_bytes: 10,
      duration_ms: 60_000,
      width: 100,
      height: 100,
    },
  });
  await h.db.media_assets.update({
    where: { id: media.id },
    data: {
      storage_key: `videos/${media.id}/high.mp4`,
      media_variants: {
        create: { kind: 'display', storage_key: `images/${media.id}/display.webp`, mime_type: 'image/webp' },
      },
      media_captions: {
        create: { language: 'de', label: 'Deutsch', storage_key: `videos/${media.id}/captions-1.vtt` },
      },
      content_scans: { create: { kind: 'virus', result: 'clean' } },
    },
  });
  const own = await jon.draft({
    type: 'video',
    media: [{ media_id: media.id, is_locked: false, title: 'Teil 1' }],
    poll: { question: 'Mehr?', options: ['Ja', 'Nein'], multiple_choice: false },
  });
  const before = h.jobs.length;
  expect((await jon.submit(id, own.id)).statusCode).toBe(200);
  const [{ post }] = await mira.list('/guest-posts');
  const copy = await h.db.media_assets.findFirstOrThrow({
    where: { creator_id: mira.id, copied_from: media.id },
    include: { media_variants: true, media_captions: true, content_scans: true },
  });
  expect(copy).toMatchObject({
    status: 'processing',
    uploaded_by: mira.user.id,
    storage_key: `videos/${copy.id}/high.mp4`,
    media_variants: [{ storage_key: `images/${copy.id}/display.webp` }],
    media_captions: [{ storage_key: `videos/${copy.id}/captions-1.vtt` }],
    content_scans: [{ kind: 'virus', result: 'clean' }],
  });
  expect(h.jobs.slice(before).map(([, job]) => job)).toContain(copy.id);
  expect((await mira.request('GET', `/v1/posts/${post.id}/draft`)).json()).toMatchObject({
    media: [{ title: 'Teil 1', media: { id: copy.id } }],
    poll: { question: 'Mehr?', options: [{ label: 'Ja' }, { label: 'Nein' }] },
  });
  expect((await mira.request('GET', '/v1/splits')).json().items).toEqual([]);
});

it('gibt einen Beitrag mit Hinweis zurück, und der Gast reicht neu ein', async () => {
  const { mira, jon, id } = await invited();
  const own = await jon.draft();
  await jon.submit(id, own.id);
  const [{ post: first }] = await mira.list('/guest-posts');
  const back = await mira.request('POST', `/v1/guest-posts/${id}/return`, { note: 'Bitte kürzer' });
  expect(back.json()).toMatchObject({ status: 'invited', note: 'Bitte kürzer', post: null });
  expect(h.jobs.at(-1)).toEqual(['guest_post_returned', id]);
  expect((await mira.request('GET', `/v1/posts/${first.id}/draft`)).statusCode).toBe(404);
  expect((await mira.request('GET', '/v1/splits')).json().items).toEqual([]);

  expect((await jon.submit(id, own.id)).json()).toMatchObject({ status: 'submitted', note: null });
  expect((await jon.request('DELETE', `/v1/me/guest-posts/${id}`)).statusCode).toBe(204);
  expect(h.jobs.at(-1)).toEqual(['guest_post_withdrawn', id]);
  expect([await mira.list('/guest-posts'), await jon.list('/me/guest-posts')]).toEqual([[], []]);
  expect((await mira.request('GET', '/v1/posts?status=draft')).json().items).toEqual([]);
});

it('weist Falsches ab und lässt beide Seiten vor dem Einreichen aussteigen', async () => {
  const [mira, jon, eva] = [await creator(), await creator(false), await creator()];
  expect(field(await mira.invite('gibtesnicht'))).toEqual([422, 'to', 'not_found']);
  expect(field(await mira.invite(mira.handle))).toEqual([422, 'to', 'own_page']);
  for (const share_bps of [50, 9001])
    expect((await mira.invite(jon.handle, { share_bps })).statusCode).toBeGreaterThanOrEqual(400);
  const { id } = (await mira.invite(jon.handle)).json();
  const own = await jon.draft();
  expect(code(await jon.submit(id, own.id))).toEqual([409, 'payout_required']);
  expect((await eva.submit(id, (await eva.draft()).id)).statusCode).toBe(404);
  expect((await eva.request('DELETE', `/v1/me/guest-posts/${id}`)).statusCode).toBe(404);
  expect((await jon.request('DELETE', `/v1/guest-posts/${id}`)).statusCode).toBe(404);

  // Ohne Anteil braucht es kein Auszahlungskonto.
  const free = (await mira.invite(jon.handle, { share_bps: 0 })).json();
  expect(field(await jon.submit(free.id, mira.postId))).toEqual([422, 'post_id', 'not_found']);
  const empty = await jon.draft({ blocks: [] });
  expect(field(await jon.submit(free.id, empty.id))).toEqual([422, 'post_id', 'incomplete']);

  expect((await jon.request('DELETE', `/v1/me/guest-posts/${id}`)).statusCode).toBe(204);
  expect(h.jobs.at(-1)).toEqual(['guest_post_declined', id]);
  expect((await mira.request('DELETE', `/v1/guest-posts/${free.id}`)).statusCode).toBe(204);
  expect(await mira.list('/guest-posts')).toMatchObject([{ id, status: 'declined' }]);
  expect(await jon.list('/me/guest-posts')).toEqual([]);
});
