import { OWN_PACKS_MAX } from '@aera/core/avatar-packs';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator as makeCreator, fan as makeFan } from './fans';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

type Creator = Awaited<ReturnType<typeof makeCreator>>;
const PACKS = '/v1/creators/me/avatar-packs';

/** Fertig aufbereitetes Bild für ein Paket. */
async function picture(c: Creator, size = 512, purpose = 'avatar_pack') {
  const id = randomUUID();
  const storage_key = `images/${id}/display.webp`;
  h.files.set(storage_key, Buffer.from('bild'));
  await h.db.media_assets.create({
    data: {
      ...{ id, creator_id: c.id, uploaded_by: c.user.id, kind: 'image', purpose, status: 'ready' },
      ...{ file_name: 'fuchs.png', mime_type: 'image/png', size_bytes: 4, width: size, height: size },
      media_variants: { create: { kind: 'display', storage_key, mime_type: 'image/webp' } },
    },
  });
  return id;
}

it('gibt Mitgliedern ohne eigenes Bild eines aus dem Paket des Creators', async () => {
  const c = await makeCreator(h);
  const lea = await makeFan(h);
  const visitor = h.browser();
  await lea.request('POST', c.comments, { body: 'Hallo' });
  const face = async () => (await visitor.request('GET', c.comments)).json().items[0].author.avatar;
  const noticeAvatar = async () =>
    (await c.request('GET', '/v1/community-notices')).json().items[0].actor_avatar;
  const seen = async (id: string) => (await visitor.request('GET', `/v1/images/${id}/display`)).statusCode;
  const choose = (body: object) => c.request('PATCH', '/v1/creators/me', body);

  const ids = [await picture(c), await picture(c), await picture(c)];
  // Vor dem Speichern sieht das Bild nur, wer es hochgeladen hat.
  expect(await seen(ids[0]!)).toBe(404);
  expect((await c.request('GET', `/v1/images/${ids[0]}/display`)).statusCode).toBe(200);
  const made = await c.request('POST', PACKS, { name: ' Füchse ', media_ids: ids });
  expect(made.statusCode).toBe(201);
  const pack = made.json();
  expect(pack.name).toBe('Füchse');
  expect(pack.images.map((image: { media_id: string }) => image.media_id)).toEqual(ids);
  expect(await seen(ids[0]!)).toBe(200);
  expect(await face()).toBeNull();

  await choose({ avatar_pack: 'glow' });
  expect(await noticeAvatar()).toEqual(await face());
  expect((await choose({ own_avatar_pack_id: pack.id })).json()).toMatchObject({
    avatar_pack: null,
    own_avatar_pack_id: pack.id,
  });
  const first = await face();
  expect(first).toMatchObject({ media_id: null, width: 512 });
  expect(await noticeAvatar()).toEqual(first);
  const worn = ids.find((id) => first.url.endsWith(`/v1/images/${id}/display`))!;
  expect(worn).toBeDefined();
  await lea.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
  expect((await c.request('GET', '/v1/members')).json().items[0].avatar).toEqual(first);

  // Andere Bilder weg: Das Gesicht bleibt. Ein gesperrtes fällt sofort heraus.
  const kept = ids.filter((id) => id !== ids.find((other) => other !== worn));
  const changed = await c.request('PUT', `${PACKS}/${pack.id}`, { name: 'Rudel', media_ids: kept });
  expect(changed.json()).toMatchObject({ name: 'Rudel', images: { length: 2 } });
  expect(await face()).toEqual(first);
  await h.db.media_assets.update({ where: { id: worn }, data: { status: 'blocked' } });
  expect((await face()).url).not.toBe(first.url);
  expect(await noticeAvatar()).toEqual(await face());
  expect((await c.request('GET', PACKS)).json().items[0].images).toHaveLength(1);

  expect((await choose({ avatar_pack: 'heroes' })).json()).toMatchObject({ own_avatar_pack_id: null });
  await choose({ own_avatar_pack_id: pack.id });
  expect((await c.request('DELETE', `${PACKS}/${pack.id}`)).statusCode).toBe(204);
  expect(await face()).toBeNull();
  expect((await c.request('GET', '/v1/creators/me')).json().own_avatar_pack_id).toBeNull();
  expect((await c.request('DELETE', `${PACKS}/${pack.id}`)).statusCode).toBe(404);
});

it('prüft Bilder, Anzahl und Grösse', async () => {
  const c = await makeCreator(h);
  const other = await makeCreator(h);
  const good = await picture(c);
  const save = (media_ids: string[], name = 'Füchse') => c.request('POST', PACKS, { name, media_ids });
  const problem = async (media_ids: string[]) => (await save(media_ids)).json().errors?.[0]?.code;
  expect(await problem([await picture(other)])).toBe('not_found');
  expect(await problem([await picture(c, 512, 'public_image')])).toBe('not_found');
  expect(await problem([good, await picture(c, 200)])).toBe('too_small');
  for (const [ids, name] of [
    [[], 'Füchse'],
    [[good], '  '],
    [[good, good], 'Füchse'],
    [Array.from({ length: 65 }, () => randomUUID()), 'Füchse'],
  ] as [string[], string][])
    expect((await save(ids, name)).statusCode).toBe(422);

  const { id } = (await save([good])).json();
  const choose = (who: Creator, body: object) => who.request('PATCH', '/v1/creators/me', body);
  expect((await choose(other, { own_avatar_pack_id: id })).statusCode).toBe(422);
  expect((await choose(c, { own_avatar_pack_id: id, avatar_pack: 'glow' })).statusCode).toBe(422);
  for (let i = 1; i < OWN_PACKS_MAX; i++) expect((await save([good], `Paket ${i}`)).statusCode).toBe(201);
  expect(code(await save([good]))).toEqual([409, 'too_many_avatar_packs']);
});

it('nimmt Bilder bis 5 MB an, auch viele hintereinander', async () => {
  const c = await makeCreator(h);
  const upload = (size_bytes: number, mime_type = 'image/png') =>
    c.request('POST', '/v1/media', {
      ...{ kind: 'image', purpose: 'avatar_pack', file_name: 'fuchs.png', mime_type, size_bytes },
    });
  expect((await upload(5 * 1024 * 1024 + 1)).json().errors[0].code).toBe('too_large');
  expect((await upload(10, 'image/gif')).json().errors[0].code).toBe('unsupported');
  // Die übliche Grenze von 60 je Stunde würde ein volles Paket nicht zulassen.
  for (let i = 0; i < 64; i++) expect((await upload(10)).statusCode).toBe(201);
  const fan = await makeFan(h);
  const body = { kind: 'image', purpose: 'avatar_pack', file_name: 'a.png', mime_type: 'image/png' };
  expect((await fan.request('POST', '/v1/media', { ...body, size_bytes: 10 })).statusCode).toBe(403);
});
