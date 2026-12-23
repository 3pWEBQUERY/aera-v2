import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';
import { signInStaff } from './staff';

type Client = Awaited<ReturnType<Harness['signIn']>>;
let h: Harness;
let moderator: Client;
beforeAll(async () => {
  h = await createHarness();
  moderator = await signInStaff(h, 'moderator');
});
afterAll(() => h?.close());
beforeEach(async () => {
  h.jobs.length = 0;
  await h.db.content_scans.deleteMany();
});

async function seller() {
  const handle = `u${randomUUID().slice(0, 8)}`;
  const client = await h.signIn(`${handle}@example.com`);
  const creator = await h.db.creators.create({
    data: { owner_user_id: client.user.id, handle, name: `Mira ${handle}`, status: 'published' },
  });
  return { client, creator };
}
async function upload(
  client: Client,
  file_name: string,
  kind = 'file',
  mime_type = 'application/pdf',
  purpose = 'content',
) {
  const { media_id } = (
    await client.request('POST', '/v1/media', {
      kind,
      purpose,
      file_name,
      mime_type,
      size_bytes: 3,
    })
  ).json();
  const { storage_key } = await h.db.media_assets.findUniqueOrThrow({ where: { id: media_id } });
  h.files.set(storage_key!, Buffer.from('abc'));
  const complete = () => client.request('POST', `/v1/media/${media_id}/complete`);
  expect((await Promise.all([complete(), complete()])).map((r) => r.statusCode)).toEqual([202, 202]);
  // Freigeben tut der Worker; Bilder und Videos bereitet er zuerst noch auf.
  if (kind !== 'image' && kind !== 'video')
    await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'ready' } });
  return media_id as string;
}
const list = async (query = '') =>
  (await moderator.request('GET', `/v1/admin/scans?${query}`)).json().items as {
    id: string;
    media_id: string;
    result: string;
    preview_url: string | null;
  }[];
const decide = (id: string, body: object) =>
  moderator.request('POST', `/v1/admin/scans/${id}/decision`, body);

it('reiht jeden fertigen Upload einmal ein, den ältesten zuerst', async () => {
  const { client, creator } = await seller();
  const first = await upload(client, 'a.pdf');
  const second = await upload(client, 'b.pdf');
  const image = await upload(client, 'c.png', 'image', 'image/png');
  const items = await list();
  expect(items.map((item) => item.media_id)).toEqual([first, second]);
  expect(items[0]).toMatchObject({
    kind: 'manual_sample',
    preview_url: null,
    creator_name: creator.name,
    media: { file_name: 'a.pdf', kind: 'file', status: 'ready' },
  });
  // Ein Bild ist zu sehen, sobald der Worker es aufbereitet hat.
  await h.db.media_assets.update({ where: { id: image }, data: { status: 'ready' } });
  expect((await list()).at(-1)).toMatchObject({
    media_id: image,
    preview_url: expect.stringMatching(`/v1/images/${image}/display$`),
  });
  expect(code(await client.request('GET', '/v1/admin/scans'))).toEqual([403, 'role_required']);
});

it('zeigt ein Video erst, wenn es umgewandelt ist, und stoppt es beim Sperren', async () => {
  const { client } = await seller();
  const id = await upload(client, 'film.mp4', 'video', 'video/mp4');
  expect(h.jobs).toContainEqual(['video', id]);
  expect(await list()).toEqual([]);
  await h.db.media_assets.update({
    where: { id },
    data: { status: 'ready', storage_key: `videos/${id}/high.mp4`, duration_ms: 60_000 },
  });
  h.files.set(`videos/${id}/master.m3u8`, Buffer.from('#EXTM3U\nhigh.m3u8\n'));
  const [scan] = await list();
  expect(scan).toMatchObject({ media_id: id, preview_url: null });
  const { url } = (await moderator.request('POST', `/v1/media/${id}/link`)).json();
  const { pathname, search } = new URL(url);
  const play = async () => (await moderator.request('GET', pathname + search)).statusCode;
  expect(await play()).toBe(200);
  await decide(scan!.id, { result: 'flagged', reason: 'Gehört jemand anderem' });
  expect(await play()).toBe(404);
});

it('legt eine ganze Seite als in Ordnung ab, ohne frühere Entscheide zu ändern', async () => {
  const { client } = await seller();
  await upload(client, 'a.pdf');
  await upload(client, 'b.pdf');
  const [a, b] = await list();
  expect((await decide(a!.id, { result: 'clean' })).json()).toMatchObject({ result: 'clean' });
  expect(code(await decide(a!.id, { result: 'flagged', reason: 'Doch nicht' }))).toEqual([
    409,
    'scan_closed',
  ]);
  const all = await moderator.request('POST', '/v1/admin/scans/approve', { ids: [a!.id, b!.id] });
  expect(all.json()).toEqual({ approved: 1 });
  expect(await list()).toEqual([]);
  expect((await list('result=clean')).map((item) => item.id)).toEqual([b!.id, a!.id]);
  expect(await h.db.audit_log.count({ where: { action: 'scan.approve' } })).toBe(2);
  expect(h.jobs.filter(([name]) => name === 'moderation')).toEqual([]);
});

it('sperrt eine Datei sofort, nur mit Begründung, und benachrichtigt', async () => {
  const { client } = await seller();
  const media = await upload(client, 'raubkopie.pdf');
  const link = () => client.request('POST', `/v1/media/${media}/link`);
  expect((await link()).statusCode).toBe(200);
  const [scan] = await list();
  expect((await decide(scan!.id, { result: 'flagged' })).statusCode).toBe(422);
  const reason = 'Gehört jemand anderem';
  expect((await decide(scan!.id, { result: 'flagged', reason })).json()).toMatchObject({
    result: 'flagged',
    media: { status: 'blocked' },
  });
  expect((await link()).statusCode).toBe(404);
  const action = await h.db.moderation_actions.findFirstOrThrow({ where: { target_id: media } });
  expect(action).toMatchObject({ action: 'block_content', reason });
  expect(h.jobs).toContainEqual(['moderation', action.id]);
  expect((await decide(randomUUID(), { result: 'clean' })).statusCode).toBe(404);
});

it('bereitet einen Upload nach einer irrtümlichen Sperre doch noch auf', async () => {
  const { client } = await seller();
  const id = await upload(client, 'film.mp4', 'video', 'video/mp4');
  await h.db.media_assets.update({ where: { id }, data: { status: 'blocked' } });
  const action = await h.db.moderation_actions.create({
    data: {
      target_type: 'media',
      target_id: id,
      action: 'block_content',
      reason: 'Die automatische Prüfung hat ein Schadprogramm gefunden.',
      previous_status: 'processing',
    },
  });
  h.jobs.length = 0;
  const path = `/v1/admin/moderation-actions/${action.id}/lift`;
  expect((await moderator.request('POST', path, { reason: 'Fehlalarm' })).statusCode).toBe(200);
  expect(h.jobs).toContainEqual(['video', id]);
});

it('vergisst offene Uploads, die inzwischen gelöscht sind', async () => {
  const { client } = await seller();
  const media = await upload(client, 'weg.pdf');
  expect(await list()).toHaveLength(1);
  await h.db.media_assets.update({ where: { id: media }, data: { deleted_at: new Date() } });
  expect(await list()).toEqual([]);
});

it('lässt Alarmtöne nur den Creator und die Moderation hören', async () => {
  const { client } = await seller();
  const { client: other } = await seller();
  const id = await upload(client, 'gong.mp3', 'audio', 'audio/mpeg', 'alert_sound');
  expect((await list()).map((item) => item.media_id)).toEqual([id]);
  const status = async (who: Client) => (await who.request('POST', `/v1/media/${id}/link`)).statusCode;
  expect([await status(client), await status(moderator), await status(other)]).toEqual([200, 200, 404]);
});
