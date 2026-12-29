import { wire, clear } from './direct';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TeamRole } from '@aera/core/team';
import { creator, fan, type Client } from './fans';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());

type Creator = Awaited<ReturnType<typeof creator>>;
const NOBODY = '00000000-0000-7000-8000-000000000000';

/** Seite mit Pro-Tarif. */
async function pro() {
  const c = await creator(h);
  await h.db.creator_plans.create({
    data: { creator_id: c.id, plan_code: 'pro', status: 'active', stripe_subscription_id: `sub_${c.handle}` },
  });
  await h.db.pages.create({ data: { creator_id: c.id, kind: 'home' } });
  return c;
}
const invite = (c: Creator, email: string, roles: string[]) =>
  c.request('POST', '/v1/team/members', { email, roles });
const secondFactor = (client: Client) =>
  h.db.sessions.updateMany({ where: { user_id: client.user.id }, data: { mfa_verified_at: new Date() } });
const workspace = (client: Client, creator_id: string | null) =>
  client.request('PUT', '/v1/me/workspace', { creator_id });

/** Lädt Tom ein, nimmt an und wechselt auf die Seite. */
async function join(c: Creator, roles: TeamRole[], name = 'Tom') {
  const member = await fan(h, name);
  const { id } = (await invite(c, member.user.email, roles)).json();
  expect((await member.request('POST', `/v1/me/teams/${id}/accept`)).statusCode).toBe(204);
  await secondFactor(member);
  expect((await workspace(member, c.id)).json().team).toEqual({ creator_id: c.id, name: 'Mira Vale', roles });
  return { ...member, memberId: id as string };
}

describe('Team verwalten (ST-9)', () => {
  it('braucht einen bezahlten Tarif und den zweiten Faktor', async () => {
    const c = await creator(h);
    expect(code(await c.request('GET', '/v1/team'))).toEqual([403, 'plan_required']);
    expect(code(await invite(c, 'tom@example.com', ['inbox']))).toEqual([403, 'plan_required']);
    await h.db.sessions.updateMany({ where: { user_id: c.user.id }, data: { mfa_verified_at: null } });
    expect(code(await invite(c, 'tom@example.com', ['inbox']))).toEqual([403, 'mfa_required']);
  });

  it('lädt ein, ändert Rollen, entfernt und hält alles fest', async () => {
    const c = await pro();
    const email = `anna-${randomUUID()}@example.com`;
    const created = await invite(c, email.toUpperCase(), ['inbox', 'editorial', 'inbox'].slice(0, 2));
    expect(created.statusCode).toBe(201);
    const { id } = created.json();
    expect(created.json()).toMatchObject({
      email,
      name: null,
      roles: ['editorial', 'inbox'],
      status: 'invited',
    });
    expect(h.jobs).toContainEqual(['team_invite', id]);

    const field = async (value: string) => (await invite(c, value, ['inbox'])).json().errors[0];
    expect(await field(email)).toMatchObject({ field: 'email', code: 'taken' });
    expect(await field(c.user.email)).toMatchObject({ field: 'email', code: 'own_address' });
    expect((await invite(c, 'x@example.com', [])).statusCode).toBe(422);
    expect((await invite(c, 'x@example.com', ['admin'])).statusCode).toBe(422);

    const changed = await c.request('PATCH', `/v1/team/members/${id}`, { roles: ['finance'] });
    expect(changed.json().roles).toEqual(['finance']);

    await h.db.creator_members.update({ where: { id }, data: { invited_at: new Date('2026-01-01') } });
    expect((await c.request('GET', '/v1/team')).json().items).toMatchObject([{ id, status: 'expired' }]);
    const again = await c.request('POST', `/v1/team/members/${id}/invite`);
    expect(again.json().status).toBe('invited');

    expect((await c.request('DELETE', `/v1/team/members/${id}`)).statusCode).toBe(204);
    expect((await c.request('DELETE', `/v1/team/members/${id}`)).statusCode).toBe(404);
    expect((await c.request('POST', `/v1/team/members/${id}/invite`)).statusCode).toBe(404);
    const log = await h.db.audit_log.findMany({ where: { creator_id: c.id }, orderBy: { id: 'asc' } });
    expect(log.map((entry) => [entry.action, entry.actor_kind])).toEqual([
      ['team.invite', 'creator'],
      ['team.change_roles', 'creator'],
      ['team.remove', 'creator'],
    ]);
  });

  it('nimmt höchstens zwanzig Personen auf', async () => {
    const c = await pro();
    await h.db.creator_members.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({
        creator_id: c.id,
        email: `voll${i}@example.com`,
        roles: ['inbox'],
        invited_by: c.user.id,
      })),
    });
    expect((await invite(c, 'zuviel@example.com', ['inbox'])).json().errors[0].code).toBe('too_many');
  });
});

describe('Einladung (ST-9)', () => {
  it('gilt nur für die eingeladene Adresse und nur vierzehn Tage', async () => {
    const c = await pro();
    const [tom, eve] = [await fan(h, 'Tom'), await fan(h, 'Eve')];
    const { id } = (await invite(c, tom.user.email, ['inbox'])).json();
    expect((await eve.request('GET', '/v1/me/teams')).json().items).toEqual([]);
    expect((await eve.request('POST', `/v1/me/teams/${id}/accept`)).statusCode).toBe(404);
    expect((await eve.request('DELETE', `/v1/me/teams/${id}`)).statusCode).toBe(404);

    expect((await tom.request('GET', '/v1/me')).json()).toMatchObject({ team: null, team_count: 1 });
    expect((await tom.request('GET', '/v1/me/teams')).json().items).toMatchObject([
      { id, creator: { id: c.id, name: 'Mira Vale' }, roles: ['inbox'], status: 'invited', current: false },
    ]);
    // Vor dem Annehmen gibt es keinen Zugang.
    await secondFactor(tom);
    expect((await workspace(tom, c.id)).statusCode).toBe(404);

    await h.db.creator_members.update({ where: { id }, data: { invited_at: new Date('2026-01-01') } });
    expect((await tom.request('POST', `/v1/me/teams/${id}/accept`)).statusCode).toBe(404);
    await c.request('POST', `/v1/team/members/${id}/invite`);
    expect((await tom.request('POST', `/v1/me/teams/${id}/accept`)).statusCode).toBe(204);
    expect(code(await c.request('POST', `/v1/team/members/${id}/invite`))).toEqual([409, 'already_joined']);
    expect((await c.request('GET', '/v1/team')).json().items).toMatchObject([
      { name: 'Tom', status: 'active' },
    ]);
  });
});

describe('Für eine Seite handeln (ST-9)', () => {
  it('verlangt den zweiten Faktor', async () => {
    const c = await pro();
    const tom = await fan(h, 'Tom');
    const { id } = (await invite(c, tom.user.email, ['inbox'])).json();
    await tom.request('POST', `/v1/me/teams/${id}/accept`);
    expect(code(await workspace(tom, c.id))).toEqual([403, 'mfa_required']);
    expect((await workspace(tom, NOBODY)).statusCode).toBe(404);
  });

  it('bleibt gesperrt, statt auf die eigene Seite auszuweichen', async () => {
    const c = await pro();
    const tom = await creator(h);
    const { id } = (await invite(c, tom.user.email, ['editorial'])).json();
    await tom.request('POST', `/v1/me/teams/${id}/accept`);
    await workspace(tom, c.id);
    const mine = async () => (await tom.request('GET', '/v1/creators/me')).json().id;
    expect(await mine()).toBe(c.id);
    const write = () =>
      tom.request('POST', '/v1/posts', { type: 'text', title: 'Neu', access: [{ kind: 'public' }] });
    expect((await write()).json().id).toBeTruthy();
    expect(await h.db.posts.count({ where: { creator_id: c.id, title: 'Neu' } })).toBe(1);

    // Rolle weg, Tarif weg, Mitgliedschaft weg: überall 403, nie die eigene Seite.
    await c.request('PATCH', `/v1/team/members/${id}`, { roles: ['finance'] });
    expect(code(await write())).toEqual([403, 'team_role_required']);
    await c.request('PATCH', `/v1/team/members/${id}`, { roles: ['editorial'] });
    await h.db.creator_plans.updateMany({
      where: { creator_id: c.id },
      data: { status: 'canceled', ended_at: new Date() },
    });
    expect(code(await write())).toEqual([403, 'team_role_required']);
    expect(code(await c.request('PATCH', `/v1/team/members/${id}`, { roles: ['finance'] }))).toEqual([
      403,
      'plan_required',
    ]);
    expect(code(await c.request('DELETE', `/v1/team/members/${id}`))).toEqual([403, 'plan_required']);
    await h.db.creator_plans.updateMany({
      where: { creator_id: c.id },
      data: { status: 'active', ended_at: null },
    });
    expect((await write()).statusCode).toBe(201);
    await c.request('DELETE', `/v1/team/members/${id}`);
    expect(code(await write())).toEqual([403, 'team_role_required']);
    expect((await tom.request('GET', '/v1/me')).json().team).toMatchObject({ roles: [] });
    expect(await h.db.posts.count({ where: { creator_id: tom.id, title: 'Neu' } })).toBe(0);

    expect((await workspace(tom, null)).json().team).toBeNull();
    expect(await mine()).toBe(tom.id);
  });

  it('weist Anfragen aus einem Fenster mit einer anderen Seite ab', async () => {
    const c = await pro();
    const tom = await join(c, ['editorial']);
    const from = (creatorId: string) =>
      tom.request('GET', '/v1/posts', undefined, { 'x-workspace': creatorId });
    expect((await from(c.id)).statusCode).toBe(200);
    const response = await h.app.inject({
      method: 'GET',
      url: '/v1/posts',
      cookies: tom.cookies,
      headers: { 'x-workspace': NOBODY },
    });
    expect(code(response)).toEqual([409, 'workspace_changed']);
  });

  it('verlässt ein Team und steht wieder auf der eigenen Seite', async () => {
    const c = await pro();
    const tom = await join(c, ['inbox']);
    expect((await tom.request('DELETE', `/v1/me/teams/${tom.memberId}`)).statusCode).toBe(204);
    expect((await tom.request('GET', '/v1/me')).json()).toMatchObject({ team: null, team_count: 0 });
    expect(code(await tom.request('GET', '/v1/creators/me'))).toEqual([403, 'creator_required']);
  });
});

describe('Rollen (ST-9)', () => {
  it('Postfach: antwortet für die Seite, der Fan sieht nur sie', async () => {
    const c = await pro();
    const [lea, tom, ben] = [await fan(h), await join(c, ['inbox']), await join(c, ['inbox'], 'Ben')];
    await h.db.creator_features.create({ data: { creator_id: c.id, feature: 'inbox', enabled: true } });
    await h.db.follows.create({ data: { creator_id: c.id, user_id: lea.user.id } });
    const started = await lea.request('POST', '/v1/conversations', {
      creator_id: c.id,
      ...(await wire(h, lea, { creator_id: c.id, user_id: lea.user.id }, 'Hallo')),
    });
    const url = `/v1/conversations/${started.json().id}`;
    const list = await tom.request('GET', '/v1/conversations?as=creator');
    expect(list.json().items).toMatchObject([{ fan_name: 'Lea', unread: true }]);

    const answer = await tom.request(
      'POST',
      `${url}/messages`,
      await wire(h, tom, started.json().id, 'Hallo Lea'),
    );
    expect(answer.json()).toMatchObject({ from_creator: true, sent_by: 'Tom' });
    const seen = (await lea.request('GET', `${url}/messages`)).json().items[0];
    expect(await clear(h, lea, started.json().id, seen)).toBe('Hallo Lea');
    expect(seen).toMatchObject({ body: null, from_creator: true, sent_by: null });
    expect((await c.request('GET', `${url}/messages`)).json().items[0].sent_by).toBe('Tom');

    const question = (await lea.request('GET', `${url}/messages`)).json().items[1].id;
    for (const [who, emoji] of [
      [tom, '👍'],
      [ben, '❤️'],
    ] as const)
      expect(
        (
          await who.request(
            'PUT',
            `${url}/messages/${question}/reaction`,
            await wire(h, who, started.json().id, emoji, 'reaction', question),
          )
        ).statusCode,
      ).toBe(204);
    const reactions = (await lea.request('GET', `${url}/messages`)).json().items[1].reactions;
    expect(reactions).toMatchObject([{ emoji: '', from_creator: true }]);
    expect(await clear(h, lea, started.json().id, reactions[0], question)).toBe('❤️');

    // Regeln und Preise bleiben beim Inhaber.
    const rules = {
      who_can_write: 'everyone',
      paid_messages_enabled: false,
      reply_deadline_days: 7,
      prices: [],
    };
    expect(code(await tom.request('PUT', '/v1/inbox/settings', rules))).toEqual([403, 'team_role_required']);
    expect((await tom.request('PUT', `${url}/block`)).statusCode).toBe(204);
  });

  it('Moderation: verbirgt Kommentare und antwortet unter dem Namen der Seite', async () => {
    const c = await pro();
    const [lea, tom] = [await fan(h), await join(c, ['moderation'])];
    await h.db.posts.update({
      where: { id: c.postId },
      data: { post_access_rules: { updateMany: { where: {}, data: { kind: 'follower' } } } },
    });
    await h.db.follows.create({ data: { creator_id: c.id, user_id: lea.user.id } });
    const comment = (await lea.request('POST', c.comments, { body: 'Frech' })).json();
    const overview = async (filter = 'all') =>
      (await tom.request('GET', `/v1/comments?filter=${filter}`)).json().items;
    expect(await overview()).toMatchObject([
      { comment: { id: comment.id, hidden: false }, post: { id: c.postId, title: 'Hallo' } },
    ]);
    expect(await overview('hidden')).toEqual([]);

    const reply = await tom.request('POST', c.comments, { body: 'Bitte nett', parent_id: comment.id });
    expect(reply.json().author).toMatchObject({ user_id: c.user.id, name: 'Mira Vale', is_creator: true });
    expect(h.replies.at(-1)).toMatchObject({ user_id: lea.user.id });
    // Antwortet Lea darauf, erfährt es der Inhaber, nicht das Mitglied.
    await lea.request('POST', c.comments, { body: 'Ja', parent_id: reply.json().id });
    expect(h.replies.at(-1)).toMatchObject({ user_id: c.user.id });

    await tom.request('PATCH', `/v1/comments/${comment.id}`, { hidden: true });
    expect(await overview('hidden')).toMatchObject([{ comment: { id: comment.id } }]);

    await h.db.posts.update({ where: { id: c.postId }, data: { status: 'draft', published_at: null } });
    expect((await tom.request('GET', c.comments)).statusCode).toBe(404);
  });

  it('Redaktion: Hochgeladenes gehört dem Inhaber', async () => {
    const c = await pro();
    const tom = await join(c, ['editorial']);
    const file = { kind: 'image', file_name: 'a.png', mime_type: 'image/png', size_bytes: 10 };
    const upload = (purpose: string) => tom.request('POST', '/v1/media', { ...file, purpose });
    const { media_id } = (await upload('content')).json();
    const media = await h.db.media_assets.findUniqueOrThrow({ where: { id: media_id } });
    expect(media).toMatchObject({ creator_id: c.id, uploaded_by: c.user.id });
    expect((await tom.request('GET', `/v1/media/${media_id}`)).statusCode).toBe(200);
    for (const purpose of ['message', 'public_image'])
      expect(code(await upload(purpose))).toEqual([403, 'team_role_required']);
  });

  it('Finanzen: nur Zahlen, und Exporte nur, solange die Rolle gilt', async () => {
    const c = await pro();
    const [tom, eve] = [await join(c, ['finance']), await join(c, ['moderation'], 'Eve')];
    expect((await tom.request('GET', '/v1/studio/home')).json().revenue_today).toHaveLength(1);
    expect((await eve.request('GET', '/v1/studio/home')).json()).toMatchObject({
      first_sale: null,
      revenue_today: [],
      revenue_month: [],
    });
    expect(code(await tom.request('POST', '/v1/exports', { kind: 'members' }))).toEqual([
      403,
      'team_role_required',
    ]);
    const { id } = (await tom.request('POST', '/v1/exports', { kind: 'revenue' })).json();
    await h.db.export_jobs.update({
      where: { id },
      data: { status: 'ready', storage_key: 'exports/a.csv', expires_at: new Date(Date.now() + 60_000) },
    });
    const mine = async () => (await tom.request('GET', '/v1/exports')).json().items.length;
    expect(await mine()).toBe(1);
    expect((await tom.request('GET', `/v1/exports/${id}/download`)).statusCode).toBe(200);
    await c.request('DELETE', `/v1/team/members/${tom.memberId}`);
    for (const client of [tom, tom]) {
      expect(await mine()).toBe(0);
      expect((await client.request('GET', `/v1/exports/${id}/download`)).statusCode).toBe(404);
      await workspace(client, null);
    }
  });
});
