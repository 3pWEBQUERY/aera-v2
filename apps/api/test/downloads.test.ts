import { randomUUID } from 'node:crypto';
import { showCode } from '@aera/core/watermark';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan } from './fans';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

type Creator = Awaited<ReturnType<typeof creator>>;

async function file(c: Creator, file_name: string, size_bytes = 4321) {
  const media = await h.db.media_assets.create({
    data: {
      creator_id: c.id,
      uploaded_by: c.user.id,
      kind: 'file',
      purpose: 'content',
      status: 'ready',
      storage_key: `files/${randomUUID()}`,
      file_name,
      mime_type: 'application/octet-stream',
      size_bytes,
    },
  });
  const post = await h.db.posts.create({
    data: {
      creator_id: c.id,
      type: 'text',
      title: file_name,
      slug: randomUUID(),
      status: 'published',
      published_at: new Date(),
      post_access_rules: { create: { kind: 'public' } },
    },
  });
  await h.db.post_media.create({
    data: { creator_id: c.id, post_id: post.id, media_id: media.id, position: 0, is_locked: true },
  });
  return media;
}

it('gibt angemeldeten Fans eine Kopie mit Wasserzeichen und nennt dem Creator die Person', async () => {
  const c = await creator(h);
  const other = await creator(h);
  const lea = await fan(h);
  const pdf = await file(c, 'Noten.pdf');
  const path = `/v1/media/${pdf.id}/link`;

  // Ohne Einwilligung des Creators bleibt alles beim Alten.
  expect((await lea.request('POST', path)).json().url).toContain(pdf.storage_key);
  const on = await c.request('PATCH', '/v1/creators/me', { watermark_downloads: true });
  expect(on.json().watermark_downloads).toBe(true);

  const wait = await lea.request('POST', path);
  expect(wait.statusCode).toBe(202);
  expect(wait.json()).toEqual({ preparing: true });
  const mark = await h.db.download_marks.findFirstOrThrow({ where: { media_id: pdf.id } });
  expect(mark.user_id).toBe(lea.user.id);
  expect(h.jobs).toContainEqual(['mark', mark.id]);

  const set = (data: object) => h.db.download_marks.update({ where: { id: mark.id }, data });
  await set({ storage_key: 'copies/eins', prepared_at: new Date() });
  const ready = await lea.request('POST', path);
  expect(ready.statusCode).toBe(200);
  expect(ready.json().url).toContain('copies/eins');
  expect(ready.json().url).toContain('Noten.pdf');

  // Kurz bevor das Aufräumen sie löscht, entsteht eine neue Kopie mit demselben Code.
  await set({ prepared_at: new Date(Date.now() - 23.5 * 3_600_000) });
  expect((await lea.request('POST', path)).statusCode).toBe(202);
  expect(await h.db.download_marks.count({ where: { media_id: pdf.id } })).toBe(1);

  // Lässt sich die Datei nicht zeichnen, gibt es das Original.
  await set({ failed_at: new Date() });
  expect((await lea.request('POST', path)).json().url).toContain(pdf.storage_key);

  const look = `/v1/creators/me/download-marks/${showCode(mark.code).toLowerCase()}`;
  expect((await c.request('GET', look)).json()).toMatchObject({
    code: mark.code,
    file_name: 'Noten.pdf',
    user_id: lea.user.id,
  });
  expect((await other.request('GET', look)).statusCode).toBe(404);
  expect((await c.request('GET', '/v1/creators/me/download-marks/unsinn')).statusCode).toBe(404);
});

it('lässt Creator, Gäste und andere Dateien beim Original', async () => {
  const c = await creator(h);
  await c.request('PATCH', '/v1/creators/me', { watermark_downloads: true });
  const lea = await fan(h);
  const pdf = await file(c, 'Noten.pdf');
  const link = (id: string) => `/v1/media/${id}/link`;
  expect((await c.request('POST', link(pdf.id))).json().url).toContain(pdf.storage_key);
  const guest = await h.app.inject({ method: 'POST', url: link(pdf.id) });
  expect(guest.json().url).toContain(pdf.storage_key);
  for (const media of [await file(c, 'Proben.zip'), await file(c, 'Buch.pdf', 80 * 1024 * 1024)]) {
    expect((await lea.request('POST', link(media.id))).json().url).toContain(media.storage_key);
  }
});
