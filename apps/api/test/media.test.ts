import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

async function creator(handle: string) {
  const client = await h.signIn(`${handle}@example.com`);
  await client.request('PUT', '/v1/onboarding/steps/1', { name: handle, handle, birth_date: '1990-01-01' });
  return client;
}
const file = {
  kind: 'image',
  purpose: 'public_image',
  file_name: 'ich.jpg',
  mime_type: 'image/jpeg',
  size_bytes: 4,
};

it('nimmt ein Bild an, sobald es vollständig im Bucket liegt', async () => {
  const client = await creator('bild-a');
  const upload = (await client.request('POST', '/v1/media', file)).json();
  expect(upload).toMatchObject({ method: 'PUT', headers: { 'content-type': 'image/jpeg' } });
  const complete = () => client.request('POST', `/v1/media/${upload.media_id}/complete`);
  expect(code(await complete())).toEqual([409, 'upload_incomplete']);

  const { storage_key } = await h.db.media_assets.findUniqueOrThrow({ where: { id: upload.media_id } });
  h.files.set(storage_key!, Buffer.from('abc'));
  expect(code(await complete())).toEqual([409, 'upload_incomplete']);
  h.files.set(storage_key!, Buffer.from('abcd'));
  expect((await complete()).json()).toMatchObject({ status: 'processing' });
  expect((await complete()).statusCode).toBe(202);
  expect(h.jobs).toEqual([
    ['media', upload.media_id],
    ['media', upload.media_id],
  ]);

  const stranger = await creator('bild-b');
  expect((await stranger.request('GET', `/v1/media/${upload.media_id}`)).statusCode).toBe(404);
  expect((await stranger.request('POST', `/v1/media/${upload.media_id}/complete`)).statusCode).toBe(404);
});

it('lehnt andere Arten, zu grosse Dateien und Fans ab', async () => {
  const client = await creator('bild-c');
  const field = async (change: object) =>
    (await client.request('POST', '/v1/media', { ...file, ...change })).json().errors[0].field;
  expect(await field({ mime_type: 'image/svg+xml' })).toBe('mime_type');
  expect(await field({ size_bytes: 16 * 1024 * 1024 })).toBe('size_bytes');
  expect(await field({ purpose: 'product' })).toBe('purpose');
  const program = { kind: 'file', purpose: 'product', file_name: 'a.exe', mime_type: 'application/zip' };
  expect(await field(program)).toBe('mime_type');
  const fan = await h.signIn('fan@example.com');
  expect(code(await fan.request('POST', '/v1/media', file))).toEqual([403, 'creator_required']);
});

it('liefert nur fertige öffentliche Bilder aus', async () => {
  const user = await h.db.users.create({ data: { email: 'b@example.com' } });
  const add = async (data: object) => {
    const media = await h.db.media_assets.create({
      data: { ...file, status: 'ready', uploaded_by: user.id, ...data },
    });
    const storage_key = `images/${media.id}/display.webp`;
    h.files.set(storage_key, Buffer.from('bild'));
    await h.db.media_variants.create({
      data: { media_id: media.id, kind: 'display', storage_key, mime_type: 'image/webp' },
    });
    return media.id;
  };
  const get = (id: string, variant = 'display') => h.browser().request('GET', `/v1/images/${id}/${variant}`);
  const response = await get(await add({}));
  expect([response.statusCode, response.body]).toEqual([200, 'bild']);
  expect(response.headers['cache-control']).toBe('public, max-age=3600');

  expect((await get(await add({ purpose: 'content' }))).statusCode).toBe(404);
  expect((await get(await add({ status: 'blocked' }))).statusCode).toBe(404);
  expect((await get(await add({ deleted_at: new Date() }))).statusCode).toBe(404);
  expect((await get(randomUUID())).statusCode).toBe(404);
  expect((await get(randomUUID(), 'original')).statusCode).toBe(400);
});
