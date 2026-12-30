import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { creator as makeCreator, fan as makeFan, type Client } from './fans';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

const creator = (access?: 'public' | 'follower', post?: object) => makeCreator(h, access, post);
const fan = (name?: string | null) => makeFan(h, name);
const write = async (who: Client, path: string, body: string, parent_id?: string) => {
  const made = await who.request('POST', path, { body, ...(parent_id && { parent_id }) });
  expect(made.statusCode).toBe(201);
  return made.json();
};
const read = async (who: Pick<Client, 'request'>, path: string) => (await who.request('GET', path)).json();
const bodies = (list: { items: { body: string }[] }) => list.items.map((c) => c.body);
const shown = async (who: Pick<Client, 'request'>, c: { handle: string }) =>
  (await read(who, `/v1/creators/${c.handle}/posts?slug=hallo`)).items[0];

describe('Kommentare', () => {
  it('zeigt in der Website-Vorschau nur sichtbare Gespräche der gewählten Rolle', async () => {
    const c = await creator();
    const lea = await fan();
    const hidden = await write(lea, c.comments, 'Verborgen');
    await write(c, c.comments, 'Antwort im verborgenen Gespräch', hidden.id);
    await c.request('PATCH', `/v1/comments/${hidden.id}`, { hidden: true });
    await write(c, c.comments, 'Erster');
    await write(c, c.comments, 'Zweiter');
    const guest = `${c.comments}?preview_as=visitor&limit=1`;
    expect((await lea.request('GET', guest)).statusCode).toBe(404);
    const first = await read(c, guest);
    expect(first.viewer).toMatchObject({ role: 'visitor', may_write: false });
    expect(first.items).toMatchObject([{ body: 'Zweiter', mine: false }]);
    const older = await read(c, `${guest}&cursor=${first.next_cursor}`);
    expect(bodies(older)).toEqual(['Erster']);
    expect(older.next_cursor).toBeNull();
    expect((await read(c, c.comments)).viewer.role).toBe('creator');
    expect((await read(c, c.comments)).items).toHaveLength(4);

    const restricted = await creator('follower');
    await write(restricted, restricted.comments, 'Nur für Follower');
    const url = `${restricted.comments}?preview_as=`;
    expect((await restricted.request('GET', url + 'visitor')).statusCode).toBe(404);
    const member = await read(restricted, url + 'follower');
    expect(member.viewer).toMatchObject({ role: 'fan', may_write: false });
    expect(bodies(member)).toEqual(['Nur für Follower']);
    const tier = await h.db.tiers.create({ data: { creator_id: restricted.id, name: 'Club', rank: 1 } });
    expect((await restricted.request('GET', url + 'tier')).statusCode).toBe(404);
    expect((await restricted.request('GET', url + 'tier&tier_id=' + randomUUID())).statusCode).toBe(404);
    expect(bodies(await read(restricted, url + 'tier&tier_id=' + tier.id))).toEqual(['Nur für Follower']);
  });

  it('ordnet Antworten unter ihren Kommentar und zählt beide', async () => {
    const c = await creator();
    const lea = await fan();
    const first = await write(lea, c.comments, 'Erster');
    await write(lea, c.comments, 'Zweiter');
    const reply = await write(c, c.comments, 'Danke', first.id);
    expect(reply).toMatchObject({ parent_id: first.id, author: { name: 'Mira Vale', is_creator: true } });
    // Eine Antwort auf eine Antwort bleibt im selben Gespräch.
    expect((await write(lea, c.comments, 'Gern', reply.id)).parent_id).toBe(first.id);
    const visitor = h.browser();
    const list = await read(visitor, c.comments);
    expect(bodies(list)).toEqual(['Zweiter', 'Erster', 'Danke', 'Gern']);
    expect(list.viewer).toEqual({ role: 'visitor', needs_name: false, may_write: true, ban: null });
    expect(list.items[0]).toMatchObject({ mine: false, author: { name: 'Lea', is_creator: false } });
    expect((await shown(visitor, c)).comment_count).toBe(4);

    const page = await read(visitor, `${c.comments}?limit=1`);
    expect(bodies(page)).toEqual(['Zweiter']);
    expect(bodies(await read(visitor, `${c.comments}?limit=1&cursor=${page.next_cursor}`))).toEqual([
      'Erster',
      'Danke',
      'Gern',
    ]);
  });

  it('zeigt das Profilbild, das jemand im Konto gewählt hat', async () => {
    const c = await creator();
    const [lea, tim] = [await fan(), await fan('Tim')];
    await write(lea, c.comments, 'Mit Bild');
    const upload = await lea.request('POST', '/v1/media', {
      kind: 'image',
      purpose: 'avatar',
      file_name: 'lea.png',
      mime_type: 'image/png',
      size_bytes: 10,
    });
    expect(upload.statusCode).toBe(201);
    const { media_id } = upload.json();
    const choose = (who: Client, id: string | null) =>
      who.request('PATCH', '/v1/me', { avatar_media_id: id });
    // Erst nach der Prüfung durch den Worker, und nur für die Person selbst.
    expect((await choose(lea, media_id)).statusCode).toBe(422);
    await h.db.media_assets.update({
      where: { id: media_id },
      data: {
        status: 'ready',
        media_variants: { create: { kind: 'display', storage_key: 'lea', mime_type: 'image/webp' } },
      },
    });
    h.files.set('lea', Buffer.from('bild'));
    expect((await choose(tim, media_id)).statusCode).toBe(422);
    const visitor = h.browser();
    const image = async (who: Pick<Client, 'request'>) =>
      (await who.request('GET', `/v1/images/${media_id}/display`)).statusCode;
    expect([await image(visitor), await image(lea)]).toEqual([404, 200]);

    expect((await choose(lea, media_id)).json().avatar).toMatchObject({ media_id });
    const avatar = async (who: Pick<Client, 'request'>, path: string) => {
      const [item] = (await read(who, path)).items;
      return (item.comment ?? item).author.avatar;
    };
    const noticeAvatar = async () => (await read(c, '/v1/community-notices')).items[0].actor_avatar;
    expect(await noticeAvatar()).toEqual(await avatar(visitor, c.comments));
    expect(await avatar(visitor, c.comments)).toMatchObject({ media_id });
    expect(await avatar(c, '/v1/comments')).toMatchObject({ media_id });
    expect(await image(visitor)).toBe(200);

    // Gesperrtes und Entferntes sieht niemand mehr.
    await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'blocked' } });
    expect(await noticeAvatar()).toBeNull();
    expect(await avatar(visitor, c.comments)).toBeNull();
    expect(await image(visitor)).toBe(404);
    await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'ready' } });
    expect((await choose(lea, null)).json().avatar).toBeNull();
    expect(await noticeAvatar()).toBeNull();
    expect(await avatar(visitor, c.comments)).toBeNull();
    expect(await image(visitor)).toBe(404);
  });

  it('gibt Mitgliedern ohne eigenes Bild eines aus dem Paket des Creators', async () => {
    const c = await creator();
    const other = await creator();
    const [lea, tim] = [await fan(), await fan('Tim')];
    await lea.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
    for (const who of [lea, tim]) await write(who, c.comments, 'Hallo');
    await write(lea, other.comments, 'Hallo');
    await write(c, c.comments, 'Danke');
    const choose = (pack: unknown) => c.request('PATCH', '/v1/creators/me', { avatar_pack: pack });
    const faces = async (path = c.comments) =>
      Object.fromEntries(
        (await read(h.browser(), path)).items.map((item: { author: { name: string; avatar: unknown } }) => [
          item.author.name,
          item.author.avatar,
        ]),
      );
    expect(await faces()).toEqual({ Lea: null, Tim: null, 'Mira Vale': null });
    expect((await choose('gibt-es-nicht')).statusCode).toBe(422);
    expect((await choose('glow')).json().avatar_pack).toBe('glow');

    const before = await faces();
    expect(before).toMatchObject({ Lea: { media_id: null, width: 256 }, 'Mira Vale': null });
    expect(before.Lea.url).toMatch(/\/avatare\/glow\/\d\d\.webp$/);
    expect(await faces()).toEqual(before);
    // Im Studio steht überall dasselbe Bild, bei anderen Creatorn keines.
    expect((await read(c, '/v1/studio/activity')).items[0].fan_avatar).toEqual(before.Tim);
    const [member] = (await read(c, '/v1/members')).items;
    expect(member).toMatchObject({ name: 'Lea', avatar: before.Lea });
    expect((await read(c, `/v1/members/${member.user_id}`)).member.avatar).toEqual(before.Lea);
    expect((await faces(other.comments)).Lea).toBeNull();

    // Ein eigenes Bild geht vor.
    const { id: media_id } = await h.db.media_assets.create({
      data: {
        uploaded_by: lea.user.id,
        kind: 'image',
        purpose: 'avatar',
        status: 'ready',
        storage_key: randomUUID(),
        file_name: 'lea.png',
        mime_type: 'image/png',
        size_bytes: 10,
      },
    });
    await h.db.users.update({ where: { id: lea.user.id }, data: { avatar_media_id: media_id } });
    expect(await faces()).toMatchObject({ Lea: { media_id }, Tim: before.Tim });
    expect((await choose('monsters')).statusCode).toBe(200);
    expect((await faces()).Tim.url).toBe(before.Tim.url.replace('glow', 'monsters'));
    expect((await choose(null)).json().avatar_pack).toBeNull();
    expect((await faces()).Tim).toBeNull();
  });

  it('verlangt Anmeldung, Zugang und einen Namen', async () => {
    const c = await creator('follower');
    const lea = await fan(null);
    expect((await h.browser().request('GET', c.comments)).statusCode).toBe(404);
    expect((await h.browser().request('POST', c.comments, { body: 'Hallo' })).statusCode).toBe(401);
    expect((await lea.request('POST', c.comments, { body: 'Hallo' })).statusCode).toBe(404);
    await lea.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
    expect((await read(lea, c.comments)).viewer).toMatchObject({ needs_name: true, may_write: true });
    const unnamed = await lea.request('POST', c.comments, { body: 'Hallo' });
    expect(unnamed.json().errors).toMatchObject([{ field: 'author_name', code: 'missing' }]);
    expect((await lea.request('POST', c.comments, { body: '  ' })).statusCode).toBe(422);
    const made = await lea.request('POST', c.comments, { body: 'Hallo', author_name: 'Lea' });
    expect(made.json()).toMatchObject({ mine: true, author: { name: 'Lea' } });
    expect((await read(lea, '/v1/me')).display_name).toBe('Lea');
    // Wer nicht mehr folgt, liest auch nicht mehr mit.
    await lea.request('DELETE', `/v1/creators/${c.handle}/follow`);
    expect((await lea.request('GET', c.comments)).statusCode).toBe(404);
    expect((await lea.request('DELETE', `/v1/comments/${made.json().id}`)).statusCode).toBe(404);
  });

  it('lässt nur eigene Kommentare ändern und löschen', async () => {
    const c = await creator();
    const [lea, tim] = [await fan(), await fan('Tim')];
    const comment = await write(lea, c.comments, 'Tippfeler');
    await write(tim, c.comments, 'Antwort', comment.id);
    const url = `/v1/comments/${comment.id}`;
    for (const other of [tim, c])
      expect((await other.request('PATCH', url, { body: 'Fremd' })).statusCode).toBe(403);
    expect((await tim.request('DELETE', url)).statusCode).toBe(403);
    expect((await lea.request('PATCH', url, { pinned: true })).statusCode).toBe(403);
    const fixed = await lea.request('PATCH', url, { body: 'Tippfehler' });
    expect(fixed.json()).toMatchObject({ body: 'Tippfehler', edited: true });
    expect((await lea.request('DELETE', url)).statusCode).toBe(204);
    // Mit dem Kommentar gehen auch die Antworten darauf.
    expect((await read(tim, c.comments)).items).toEqual([]);
    expect((await shown(tim, c)).comment_count).toBe(0);
    const late = await tim.request('POST', c.comments, { body: 'Zu spät', parent_id: comment.id });
    expect(late.statusCode).toBe(422);
  });

  it('pinnt einen Kommentar an und verbirgt andere', async () => {
    const c = await creator();
    const [lea, tim] = [await fan(), await fan('Tim')];
    const one = await write(lea, c.comments, 'Eins');
    const two = await write(lea, c.comments, 'Zwei');
    const patch = (id: string, body: object) => c.request('PATCH', `/v1/comments/${id}`, body);
    await patch(two.id, { pinned: true });
    expect((await patch(one.id, { pinned: true })).json()).toMatchObject({ pinned: true, edited: false });
    expect(
      (await read(tim, c.comments)).items.map((x: { body: string; pinned: boolean }) => [x.body, x.pinned]),
    ).toEqual([
      ['Eins', true],
      ['Zwei', false],
    ]);
    expect((await patch(one.id, { hidden: true })).json()).toMatchObject({ hidden: true, pinned: false });
    expect(bodies(await read(tim, c.comments))).toEqual(['Zwei']);
    expect((await tim.request('PUT', `/v1/comments/${one.id}/reaction`, { emoji: '❤️' })).statusCode).toBe(
      404,
    );
    expect(bodies(await read(lea, c.comments))).toEqual(['Zwei', 'Eins']);
    expect((await shown(tim, c)).comment_count).toBe(1);
    expect((await patch(one.id, { hidden: false })).json().hidden).toBe(false);

    // Was die Plattform gesperrt hat, holt niemand zurück.
    await h.db.comments.update({ where: { id: one.id }, data: { status: 'blocked' } });
    expect((await patch(one.id, { hidden: false })).statusCode).toBe(404);
    expect((await lea.request('PATCH', `/v1/comments/${one.id}`, { body: 'Neu' })).statusCode).toBe(404);
    expect(bodies(await read(lea, c.comments))).toEqual(['Zwei']);
  });

  it('nimmt keine Kommentare an, wo sie ausgeschaltet sind', async () => {
    const c = await creator('public', { comments_enabled: false });
    const lea = await fan();
    expect(code(await lea.request('POST', c.comments, { body: 'Hallo' }))).toEqual([409, 'comments_closed']);
    expect((await read(lea, c.comments)).items).toEqual([]);
    expect((await shown(lea, c)).comment_count).toBeNull();
  });

  it('zeigt die Zahl vor Gesperrtem nur, wenn der Creator das will', async () => {
    const c = await creator('follower');
    await write(c, c.comments, 'Willkommen');
    const visitor = h.browser();
    expect(await shown(visitor, c)).toMatchObject({ has_access: false, comment_count: 1, reactions: [] });
    await h.db.posts.update({
      where: { id: c.postId },
      data: { preview_settings: { blur: 'medium', teaser_length: 280, show: ['title'] } },
    });
    expect((await shown(visitor, c)).comment_count).toBeNull();
  });
});

describe('Gespräche und Medien', () => {
  /** Datei, die der Worker schon geprüft hat. */
  async function upload(who: Client, post_id: string, kind = 'image', status = 'ready') {
    const made = await who.request('POST', '/v1/media', {
      kind,
      purpose: 'community',
      post_id,
      file_name: 'datei',
      mime_type: kind === 'image' ? 'image/png' : 'video/mp4',
      size_bytes: 100,
      ...(kind === 'video' && { duration_ms: 4000 }),
    });
    if (made.statusCode !== 201) return made.statusCode;
    const { media_id } = made.json();
    await h.db.media_assets.update({ where: { id: media_id }, data: { status } });
    if (kind === 'image')
      await h.db.media_variants.create({
        data: { media_id, kind: 'display', storage_key: `x/${media_id}`, mime_type: 'image/webp' },
      });
    h.files.set(`x/${media_id}`, Buffer.from('bild'));
    return media_id as string;
  }

  it('nennt in einer Antwort auf eine Antwort, wem sie gilt', async () => {
    const c = await creator();
    const [lea, tim] = [await fan(), await fan('Tim')];
    const first = await write(lea, c.comments, 'Wo war das?');
    const reply = await write(tim, c.comments, 'In Bern', first.id);
    expect(reply.reply_to).toBeNull();
    const again = await write(lea, c.comments, 'Danke', reply.id);
    expect(again).toMatchObject({ parent_id: first.id, reply_to: { comment_id: reply.id, name: 'Tim' } });
    // Verschwindet die Antwort, bleibt auch ihr Name nicht stehen.
    await tim.request('DELETE', `/v1/comments/${reply.id}`);
    expect((await read(lea, `/v1/comments/${again.id}`)).reply_to).toBeNull();
  });

  it('zeigt Bilder und Videos nur, wer den Kommentar sieht', async () => {
    const c = await creator('follower');
    const [lea, tim] = [await fan(), await fan('Tim')];
    expect(await upload(tim, c.postId)).toBe(404);
    await lea.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
    const image = (await upload(lea, c.postId)) as string;
    const video = (await upload(lea, c.postId, 'video', 'processing')) as string;
    expect(await upload(lea, c.postId, 'audio')).toBe(422);
    expect(code(await lea.request('POST', c.comments, { body: '' }))[0]).toBe(422);
    const foreign = await c.request('POST', c.comments, { body: 'Meins', media_ids: [image] });
    expect(foreign.statusCode).toBe(422);
    const made = await lea.request('POST', c.comments, { body: '', media_ids: [image, video] });
    expect(made.statusCode).toBe(201);
    expect(made.json()).toMatchObject({ body: '', media: [{ id: image }], media_pending: true });
    // Dieselbe Datei steht nur an einem Kommentar.
    expect((await lea.request('POST', c.comments, { body: 'Hm', media_ids: [image] })).statusCode).toBe(422);
    const url = `/v1/comments/${made.json().id}`;
    await h.db.media_assets.update({ where: { id: video }, data: { status: 'ready' } });
    expect((await read(lea, url)).media).toHaveLength(2);

    const picture = async (who: Pick<Client, 'request'>) =>
      (await who.request('GET', `/v1/images/${image}/display`)).statusCode;
    const play = async (who: Pick<Client, 'request'>) =>
      (await who.request('POST', `/v1/media/${video}/link`)).statusCode;
    for (const who of [lea, c]) expect([await picture(who), await play(who)]).toEqual([200, 200]);
    for (const who of [tim, h.browser()]) expect([await picture(who), await play(who)]).toEqual([404, 404]);
    await tim.request('POST', `/v1/creators/${c.handle}/follow`, { email_opt_in: false });
    expect(await picture(tim)).toBe(200);
    await c.request('PATCH', url, { hidden: true });
    expect([await picture(tim), await picture(c), await picture(lea)]).toEqual([404, 200, 200]);
    // Neben einem Bild darf der Text wegfallen, sonst nicht.
    expect((await lea.request('PATCH', url, { body: '' })).statusCode).toBe(200);
    const plain = await write(lea, c.comments, 'Nur Text');
    expect((await lea.request('PATCH', `/v1/comments/${plain.id}`, { body: '' })).statusCode).toBe(422);
    await lea.request('DELETE', url);
    expect(await picture(c)).toBe(404);
  });
});

describe('Verwaltung durch den Creator', () => {
  it('löscht fremde Kommentare und schaltet das Kommentieren aus', async () => {
    const c = await creator();
    const lea = await fan();
    const comment = await write(lea, c.comments, 'Werbung');
    expect((await c.request('DELETE', `/v1/comments/${comment.id}`)).statusCode).toBe(204);
    await write(lea, c.comments, 'Schön');
    expect((await lea.request('PATCH', c.comments, { enabled: false })).statusCode).toBe(403);
    expect((await c.request('PATCH', c.comments, { enabled: false })).statusCode).toBe(204);
    expect(await read(lea, c.comments)).toMatchObject({ enabled: false, items: [] });
    await c.request('PATCH', c.comments, { enabled: true });
    expect(bodies(await read(lea, c.comments))).toEqual(['Schön']);
  });

  it('liefert beim Wiedereinschalten die sichtbare Anzahl über alle Seiten', async () => {
    const c = await creator();
    const lea = await fan();
    const first = await write(lea, c.comments, 'Schön');
    await write(c, c.comments, 'Danke', first.id);
    await write(lea, c.comments, 'Frage');
    const hidden = await write(lea, c.comments, 'Werbung');
    await write(c, c.comments, 'Bleibt verborgen', hidden.id);
    await c.request('PATCH', `/v1/comments/${hidden.id}`, { hidden: true });
    await c.request('PATCH', c.comments, { enabled: false });
    expect(await read(c, c.comments)).not.toHaveProperty('total');
    await c.request('PATCH', c.comments, { enabled: true });
    const page = await read(c, `${c.comments}?limit=1`);
    expect(page.items).toHaveLength(2);
    expect(page.total).toBe(3);
    expect(await read(c, `${c.comments}?cursor=${page.next_cursor}`)).not.toHaveProperty('total');
    expect(await read(c, `${c.comments}?preview_as=visitor`)).not.toHaveProperty('total');
    expect(await read(lea, c.comments)).not.toHaveProperty('total');
  });

  it('listet, was noch keine Antwort der Seite hat', async () => {
    const c = await creator();
    const lea = await fan();
    const one = await write(lea, c.comments, 'Frage');
    await write(lea, c.comments, 'Noch eine');
    await write(c, c.comments, 'Von mir');
    await write(c, c.comments, 'Antwort', one.id);
    const { items } = await read(c, '/v1/comments?filter=open');
    expect(items).toMatchObject([{ comment: { body: 'Noch eine' }, post: { comments_enabled: true } }]);
  });

  it('sperrt Personen, die nur unter Beiträgen geschrieben haben', async () => {
    const c = await creator();
    const [lea, tim] = [await fan(), await fan('Tim')];
    const comment = await write(lea, c.comments, 'Frech');
    const ban = (user_id: string) =>
      c.request('POST', `/v1/creators/${c.handle}/moderation/bans`, {
        user_id,
        kind: 'mute',
        reason: 'Ton',
        days: 7,
      });
    expect((await ban(tim.user.id)).statusCode).toBe(422);
    expect((await ban(lea.user.id)).statusCode).toBe(204);
    expect(code(await lea.request('POST', c.comments, { body: 'Nochmals' }))).toEqual([403, 'muted']);
    const edit = await lea.request('PATCH', `/v1/comments/${comment.id}`, { body: 'Anders' });
    expect(edit.statusCode).toBe(403);
    const like = await lea.request('PUT', `/v1/posts/${c.postId}/reaction`, { emoji: '❤️' });
    expect(like.statusCode).toBe(403);
    expect(await read(lea, c.comments)).toMatchObject({
      items: [{ body: 'Frech' }],
      viewer: { may_write: false, ban: { kind: 'mute', reason: 'Ton' } },
    });
  });

  it('hält Wörter aus dem Wortfilter zurück', async () => {
    const c = await creator();
    const lea = await fan();
    await h.db.word_filters.createMany({
      data: [
        { creator_id: c.id, word: 'mist', action: 'hold' },
        { creator_id: c.id, word: 'idiot', action: 'block' },
      ],
    });
    expect((await lea.request('POST', c.comments, { body: 'Du Idiot' })).statusCode).toBe(422);
    expect((await write(lea, c.comments, 'So ein Mist')).hidden).toBe(true);
    const fine = await write(lea, c.comments, 'Gut');
    const edited = await lea.request('PATCH', `/v1/comments/${fine.id}`, { body: 'Doch Mist' });
    expect(edited.json().hidden).toBe(true);
    expect((await read(h.browser(), c.comments)).items).toEqual([]);
    expect((await write(c, c.comments, 'Mist aber auch')).hidden).toBe(false);
  });
});

describe('Reaktionen', () => {
  it('zählt jede Person einmal und lässt sie zurücknehmen', async () => {
    const c = await creator();
    const [lea, tim] = [await fan(), await fan('Tim')];
    const url = `/v1/posts/${c.postId}/reaction`;
    for (const who of [lea, lea, tim])
      expect((await who.request('PUT', url, { emoji: '❤️' })).statusCode).toBe(204);
    await lea.request('PUT', url, { emoji: '🔥' });
    expect((await shown(lea, c)).reactions).toEqual([
      { emoji: '❤️', count: 2, mine: true },
      { emoji: '🔥', count: 1, mine: true },
    ]);
    const remove = `${url}?emoji=${encodeURIComponent('❤️')}`;
    expect((await lea.request('DELETE', remove)).statusCode).toBe(204);
    expect((await shown(lea, c)).reactions[0]).toEqual({ emoji: '❤️', count: 1, mine: false });
    expect((await lea.request('PUT', url, { emoji: '🍕' })).statusCode).toBe(422);
    expect((await h.browser().request('PUT', url, { emoji: '❤️' })).statusCode).toBe(401);

    const comment = await write(tim, c.comments, 'Schön');
    await lea.request('PUT', `/v1/comments/${comment.id}/reaction`, { emoji: '❤️' });
    await tim.request('PUT', `/v1/comments/${comment.id}/reaction`, { emoji: '🎉' });
    expect((await read(lea, c.comments)).items[0].reactions).toEqual([
      { emoji: '❤️', count: 1, mine: true },
      { emoji: '🎉', count: 1, mine: false },
    ]);
  });

  it('verlangt Zugang zum Beitrag', async () => {
    const c = await creator('follower');
    const lea = await fan();
    const url = `/v1/posts/${c.postId}/reaction`;
    expect((await lea.request('PUT', url, { emoji: '❤️' })).statusCode).toBe(404);
  });
});
