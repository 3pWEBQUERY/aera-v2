import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { code, createHarness, totpFrom, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());
beforeEach(() => {
  h.jobs.length = 0;
});

type Client = Awaited<ReturnType<Harness['signIn']>>;
let count = 0;

/** Person mit Rolle und bestätigtem zweitem Faktor. */
async function staff(role: 'admin' | 'moderator', { factor = true } = {}) {
  const client = await h.signIn(`team${++count}@example.com`);
  if (factor) {
    const setup = (await client.request('POST', '/v1/me/mfa')).json();
    const response = await client.request('POST', '/v1/me/mfa/confirm', {
      code: totpFrom(setup.otpauth_url)(),
    });
    expect(response.statusCode).toBe(200);
  }
  await h.db.platform_roles.create({ data: { user_id: client.user.id, role } });
  return client;
}

/** Öffentliche Seite mit einem Beitrag und einem Kommentar darunter. */
async function published() {
  const handle = `gemeldet${++count}`;
  const owner = await h.signIn(`${handle}@example.com`);
  const creator = await h.db.creators.create({
    data: {
      owner_user_id: owner.user.id,
      handle,
      name: 'Mira Vale',
      status: 'published',
      onboarding_completed_at: new Date(),
      creator_features: { create: { feature: 'posts', enabled: true } },
      themes: { create: {} },
      pages: { create: { kind: 'home' } },
    },
  });
  const post = await h.db.posts.create({
    data: {
      creator_id: creator.id,
      type: 'text',
      title: 'Nachtzug',
      slug: 'nachtzug',
      status: 'published',
      published_at: new Date(),
      post_access_rules: { create: { kind: 'follower' } },
      post_blocks: {
        create: {
          position: 0,
          kind: 'paragraph',
          content: { text: 'Geheimer Text' },
          is_locked: true,
          char_count: 13,
        },
      },
    },
  });
  const fan = await h.signIn(`fan-${handle}@example.com`);
  const comment = await h.db.comments.create({
    data: { creator_id: creator.id, post_id: post.id, user_id: fan.user.id, body: 'Böses Wort' },
  });
  const posts = async () =>
    (await h.browser().request('GET', `/v1/creators/${handle}/posts`)).json().items as { id: string }[];
  return { handle, owner, creator, post, fan, comment, posts };
}

const anonymous = { email: 'Zeugin@Example.com' };
const report = (target_type: string, target_id: string, more: object = {}) => ({
  target_type,
  target_id,
  category: 'fraud',
  ...more,
});
const act = (client: Client, body: object) =>
  client.request('POST', '/v1/admin/moderation-actions', { reason: 'Verstösst gegen die Regeln', ...body });
const lift = (client: Client, id: string) =>
  client.request('POST', `/v1/admin/moderation-actions/${id}/lift`, { reason: 'War ein Irrtum' });

describe('Zugang', () => {
  const paths = Object.entries({
    '/v1/admin/reports': 'moderator',
    [`/v1/admin/reports/${randomUUID()}`]: 'moderator',
    '/v1/admin/moderation-actions': 'moderator',
    '/v1/admin/audit-log': 'admin',
  });

  it('verlangt Anmeldung, Rolle und zweiten Faktor', async () => {
    const fan = await h.signIn('nur-fan@example.com');
    const unsafe = await staff('admin', { factor: false });
    for (const [path] of paths) {
      expect(code(await h.browser().request('GET', path))).toEqual([401, 'unauthorized']);
      expect(code(await fan.request('GET', path))).toEqual([403, 'role_required']);
      expect(code(await unsafe.request('GET', path))).toEqual([403, 'mfa_required']);
    }
  });

  it('zeigt der Moderation alles ausser dem, was nur Admins dürfen', async () => {
    const [moderator, admin] = [await staff('moderator'), await staff('admin')];
    for (const [path, role] of paths) {
      const open = path.includes('reports/') ? 404 : 200;
      expect((await admin.request('GET', path)).statusCode).toBe(open);
      expect((await moderator.request('GET', path)).statusCode).toBe(role === 'admin' ? 403 : open);
    }
    const { creator } = await published();
    const hold = { target_type: 'creator', target_id: creator.id, action: 'hold_payouts' };
    expect(code(await act(moderator, hold))).toEqual([403, 'role_required']);
    const held = await act(admin, hold);
    expect(held.statusCode).toBe(201);
    expect(code(await lift(moderator, held.json().id))).toEqual([403, 'role_required']);
  });
});

describe('Melden', () => {
  it('geht ohne Konto mit E-Mail und setzt eine Frist nach Schwere', async () => {
    const { post, creator } = await published();
    const visitor = h.browser();
    const missing = await visitor.request('POST', '/v1/reports', report('post', post.id));
    expect(missing.json().errors).toMatchObject([{ field: 'email', code: 'missing' }]);
    const sent = await visitor.request('POST', '/v1/reports', report('post', post.id, anonymous));
    expect(sent.statusCode).toBe(201);
    const urgent = report('post', post.id, { ...anonymous, category: 'minor_safety' });
    const { id } = (await visitor.request('POST', '/v1/reports', urgent)).json();
    const saved = await h.db.reports.findMany({ where: { target_id: post.id }, orderBy: { id: 'asc' } });
    const hours = saved.map((r) => Math.round((r.due_at.getTime() - r.created_at.getTime()) / 3600_000));
    expect(hours).toEqual([72, 24]);
    expect(saved[1]).toMatchObject({ id, creator_id: creator.id, reporter_email: 'zeugin@example.com' });
  });

  it('verlangt beim Urheberrecht die Pflichtangaben', async () => {
    const { post } = await published();
    const visitor = h.browser();
    const body = report('post', post.id, { ...anonymous, category: 'copyright' });
    const claim = {
      rights_holder: 'Ada',
      work_description: 'Mein Foto',
      good_faith_statement: true,
      signature: 'Ada',
    };
    expect((await visitor.request('POST', '/v1/reports', body)).statusCode).toBe(422);
    const vague = { ...body, copyright_claim: { ...claim, good_faith_statement: false } };
    expect((await visitor.request('POST', '/v1/reports', vague)).statusCode).toBe(422);
    expect(
      (await visitor.request('POST', '/v1/reports', { ...body, copyright_claim: claim })).statusCode,
    ).toBe(201);
  });

  it('nimmt dieselbe Meldung eines Kontos nur einmal an', async () => {
    const { fan, comment } = await published();
    expect((await fan.request('POST', '/v1/reports', report('comment', comment.id))).statusCode).toBe(201);
    expect(code(await fan.request('POST', '/v1/reports', report('comment', comment.id)))).toEqual([
      409,
      'already_reported',
    ]);
  });

  it('verrät nichts über Inhalte, die jemand nicht sieht', async () => {
    const { creator, post, comment, fan } = await published();
    const send = async (type: string, id: string) =>
      (await fan.request('POST', '/v1/reports', report(type, id))).statusCode;
    const draft = await h.db.posts.create({
      data: { creator_id: creator.id, type: 'text', title: 'Entwurf', slug: 'entwurf' },
    });
    expect(await send('post', draft.id)).toBe(422);
    expect(await send('post', randomUUID())).toBe(422);
    await h.db.posts.update({ where: { id: post.id }, data: { locked_visibility: 'hidden' } });
    expect(await send('post', post.id)).toBe(422);
    expect(await send('comment', comment.id)).toBe(422);
    await h.db.post_access_rules.create({
      data: { creator_id: creator.id, post_id: post.id, kind: 'public' },
    });
    expect(await send('post', post.id)).toBe(201);
  });
});

describe('Warteschlange', () => {
  it('ordnet nach Frist, blättert und zeigt den ganzen Inhalt', async () => {
    const { post, creator } = await published();
    const moderator = await staff('moderator');
    await h.db.reports.deleteMany();
    const visitor = h.browser();
    for (const category of ['spam', 'illegal', 'fraud'])
      await visitor.request('POST', '/v1/reports', report('post', post.id, { ...anonymous, category }));
    const list = async (query: string) =>
      (await moderator.request('GET', `/v1/admin/reports?status=open,in_review&${query}`)).json();
    const first = await list('limit=2');
    const second = await list(`limit=2&cursor=${first.next_cursor}`);
    expect([...first.items, ...second.items].map((r) => r.category)).toEqual(['illegal', 'fraud', 'spam']);
    expect(second.next_cursor).toBeNull();
    expect((await list('category=spam')).items).toHaveLength(1);

    const [{ id }] = first.items;
    const detail = (await moderator.request('GET', `/v1/admin/reports/${id}`)).json();
    expect(detail).toMatchObject({
      text: 'Geheimer Text',
      other_reports: 2,
      report: {
        target: { title: 'Nachtzug', creator_name: 'Mira Vale' },
        reporter_email: 'zeugin@example.com',
      },
      options: [
        { target_type: 'post', target_id: post.id, action: 'block_content', active: false },
        { target_type: 'creator', target_id: creator.id, action: 'suspend_account' },
        { target_type: 'user', target_id: creator.owner_user_id, action: 'suspend_account' },
      ],
    });
  });

  it('lässt übernehmen und abweisen, aber nur einmal entscheiden', async () => {
    const { post, fan } = await published();
    const moderator = await staff('moderator');
    const { id } = (
      await h.browser().request('POST', '/v1/reports', report('post', post.id, anonymous))
    ).json();
    const change = (body: object) => moderator.request('PATCH', `/v1/admin/reports/${id}`, body);
    expect((await change({ status: 'in_review', assigned_to: fan.user.id })).statusCode).toBe(422);
    const taken = await change({ status: 'in_review', assigned_to: moderator.user.id });
    expect(taken.json()).toMatchObject({ status: 'in_review', assigned_to: moderator.user.id });
    expect((await change({ status: 'dismissed', note: 'Unbegründet' })).json().resolved_at).not.toBeNull();
    expect(code(await change({ status: 'in_review' }))).toEqual([409, 'report_closed']);
    const log = await h.db.audit_log.findMany({ where: { target_id: id }, orderBy: { id: 'asc' } });
    expect(log).toMatchObject([
      { action: 'report.update', actor_user_id: moderator.user.id, actor_kind: 'moderator' },
      { action: 'report.dismiss', details: { status: 'dismissed', note: 'Unbegründet' } },
    ]);
  });
});

describe('Massnahmen', () => {
  // Abnahmekriterium 13: Eine Sperre wirkt sofort und steht im Protokoll.
  it('sperrt einen Beitrag sofort, benachrichtigt und erledigt alle Meldungen dazu', async () => {
    const { post, posts, owner } = await published();
    const admin = await staff('admin');
    const ids: string[] = [];
    for (const category of ['fraud', 'spam']) {
      const body = report('post', post.id, { ...anonymous, category });
      ids.push((await h.browser().request('POST', '/v1/reports', body)).json().id);
    }
    expect(await posts()).toHaveLength(1);
    const block = { report_id: ids[0], target_type: 'post', target_id: post.id, action: 'block_content' };
    const done = await act(admin, block);
    expect(done.statusCode).toBe(201);
    const { id } = done.json();
    expect(await posts()).toEqual([]);
    expect(h.jobs).toEqual([['moderation', id]]);
    expect(await h.db.reports.count({ where: { id: { in: ids }, status: 'actioned' } })).toBe(2);
    expect(code(await act(admin, { ...block, report_id: undefined }))).toEqual([409, 'already_active']);
    // Der Creator bringt den Beitrag nicht selbst zurück.
    expect((await owner.request('POST', `/v1/posts/${post.id}/publish`, {})).statusCode).toBe(409);
    expect((await owner.request('POST', `/v1/posts/${post.id}/archive`)).statusCode).toBe(409);

    const log = (await admin.request('GET', `/v1/admin/audit-log?target_id=${post.id}`)).json();
    expect(log.items).toMatchObject([
      { action: 'moderation.block_content', actor_name: admin.user.email, details: { report_ids: ids } },
    ]);

    const lifted = await lift(admin, id);
    expect(lifted.json()).toMatchObject({ lifted: true, lift_reason: 'War ein Irrtum' });
    expect(await posts()).toHaveLength(1);
    expect(code(await lift(admin, id))).toEqual([409, 'already_lifted']);
    expect(h.jobs).toHaveLength(2);
    // Nach dem Aufheben geht dieselbe Massnahme wieder, etwa bei einem neuen Verstoss.
    expect((await act(admin, { ...block, report_id: undefined })).statusCode).toBe(201);
  });

  it('gibt einen Entwurf nach dem Aufheben als Entwurf zurück', async () => {
    const { creator } = await published();
    const moderator = await staff('moderator');
    const draft = await h.db.posts.create({
      data: { creator_id: creator.id, type: 'text', title: 'Entwurf', slug: 'entwurf' },
    });
    const { id } = (
      await act(moderator, { target_type: 'post', target_id: draft.id, action: 'block_content' })
    ).json();
    await lift(moderator, id);
    expect(await h.db.posts.findUniqueOrThrow({ where: { id: draft.id } })).toMatchObject({
      status: 'draft',
    });
  });

  it('nimmt zuerst die Seite, dann das Konto vom Netz und gibt sie in umgekehrter Folge frei', async () => {
    const { creator, owner, handle } = await published();
    const moderator = await staff('moderator');
    const page = async () => (await h.browser().request('GET', `/v1/creators/${handle}`)).statusCode;
    const user = { target_type: 'user', target_id: owner.user.id, action: 'suspend_account' };
    const site = { target_type: 'creator', target_id: creator.id, action: 'suspend_account' };
    expect(await page()).toBe(200);
    expect(code(await act(moderator, user))).toEqual([409, 'page_still_online']);
    const siteAction = (await act(moderator, site)).json();
    expect(await page()).toBe(404);
    expect(code(await owner.request('POST', '/v1/creators/me/unpublish'))).toEqual([
      403,
      'creator_suspended',
    ]);
    const userAction = (await act(moderator, user)).json();
    // Offene Sitzungen enden mit der Sperre.
    expect((await owner.request('GET', '/v1/me')).statusCode).toBe(401);
    expect(code(await lift(moderator, siteAction.id))).toEqual([409, 'account_still_suspended']);
    expect((await lift(moderator, userAction.id)).statusCode).toBe(200);
    expect((await lift(moderator, siteAction.id)).statusCode).toBe(200);
    expect(await page()).toBe(200);
  });

  it('hält Auszahlungen an und gibt sie wieder frei', async () => {
    const { creator } = await published();
    const admin = await staff('admin');
    const held = async () =>
      (await h.db.creators.findUniqueOrThrow({ where: { id: creator.id } })).payouts_held_at !== null;
    const { id } = (
      await act(admin, { target_type: 'creator', target_id: creator.id, action: 'hold_payouts' })
    ).json();
    expect(await held()).toBe(true);
    await lift(admin, id);
    expect(await held()).toBe(false);
  });

  it('schützt das Team und lehnt ab, was nicht passt', async () => {
    const [moderator, admin] = [await staff('moderator'), await staff('admin')];
    const { post } = await published();
    const suspend = { target_type: 'user', target_id: admin.user.id, action: 'suspend_account' };
    expect(code(await act(moderator, suspend))).toEqual([409, 'target_is_staff']);
    const odd = { target_type: 'post', target_id: post.id, action: 'suspend_account' };
    expect((await act(moderator, odd)).statusCode).toBe(422);
    const gone = { target_type: 'post', target_id: randomUUID(), action: 'block_content' };
    expect((await act(moderator, gone)).statusCode).toBe(422);
    const mute = { target_type: 'post', target_id: post.id, action: 'block_content', reason: ' ' };
    expect((await act(moderator, mute)).statusCode).toBe(422);
    expect(await h.db.audit_log.count({ where: { actor_user_id: moderator.user.id } })).toBe(0);
  });

  it('sperrt bei gleichzeitigen Anfragen nur einmal', async () => {
    const { comment } = await published();
    const moderator = await staff('moderator');
    const body = { target_type: 'comment', target_id: comment.id, action: 'block_content' };
    const codes = (await Promise.all([act(moderator, body), act(moderator, body)])).map((r) => r.statusCode);
    expect(codes.sort()).toEqual([201, 409]);
  });
});

it('zeigt der Moderation gesperrte Bilder eines Beitrags, Besuchern nicht', async () => {
  const { creator, post, owner } = await published();
  const moderator = await staff('moderator');
  h.files.set('bild', Buffer.from('bild'));
  const media = await h.db.media_assets.create({
    data: {
      creator_id: creator.id,
      uploaded_by: owner.user.id,
      kind: 'image',
      purpose: 'content',
      status: 'ready',
      file_name: 'a.jpg',
      mime_type: 'image/webp',
      size_bytes: 4,
      media_variants: { create: { kind: 'display', storage_key: 'bild', mime_type: 'image/webp' } },
    },
  });
  await h.db.post_media.create({
    data: { creator_id: creator.id, post_id: post.id, media_id: media.id, position: 0, is_locked: true },
  });
  const path = `/v1/images/${media.id}/display`;
  expect((await h.browser().request('GET', path)).statusCode).toBe(404);
  expect((await moderator.request('GET', path)).statusCode).toBe(200);
});
