import { randomUUID } from 'node:crypto';
import { closeMemberships } from '@aera/db/deletion';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';
import { signInStaff } from './staff';

type Client = Awaited<ReturnType<Harness['signIn']>>;

let h: Harness;
let admin: Client;
beforeAll(async () => {
  h = await createHarness();
  admin = await signInStaff(h, 'admin');
});
afterAll(() => h?.close());
beforeEach(() => {
  h.jobs.length = 0;
});

const newAddress = () => `k${randomUUID().slice(0, 8)}@example.com`;
const person = () => h.signIn(newAddress());
async function seller() {
  const client = await person();
  const handle = `s${randomUUID().slice(0, 8)}`;
  const creator = await h.db.creators.create({
    data: {
      owner_user_id: client.user.id,
      handle,
      name: `Mira ${handle}`,
      status: 'published',
      published_at: new Date(),
      onboarding_completed_at: new Date(),
    },
  });
  return { client, creator };
}
const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', id: string, path = '', body?: object) =>
  admin.request(method, `/v1/admin/users/${id}${path}`, body);
const signedIn = async (client: Client) => (await client.request('GET', '/v1/me')).statusCode === 200;

it('ist nur für Admins', async () => {
  const [moderator, other] = [await signInStaff(h, 'moderator'), await person()];
  for (const client of [moderator, other]) {
    expect(code(await client.request('GET', '/v1/admin/users'))).toEqual([403, 'role_required']);
    const path = `/v1/admin/users/${client.user.id}/role`;
    expect(code(await client.request('PUT', path, { role: 'admin' }))).toEqual([403, 'role_required']);
  }
  const weak = await signInStaff(h, 'admin', { factor: false });
  expect((await weak.request('GET', '/v1/admin/users')).statusCode).toBe(403);
});

it('listet alle Konten, filtert und sucht', async () => {
  const { client, creator } = await seller();
  const member = await person();
  const guest = await h.db.users.create({ data: { email: newAddress(), is_guest: true } });
  const find = async (query: string) => {
    const { items, total } = (await admin.request('GET', `/v1/admin/users?limit=100&${query}`)).json();
    expect(total).toBe(items.length);
    return (items as { id: string }[]).map((item) => item.id);
  };
  const all = await find('');
  expect(all).toEqual(expect.arrayContaining([client.user.id, member.user.id, guest.id, admin.user.id]));
  expect(await find('group=creator')).toEqual([client.user.id]);
  expect(await find('group=guest')).toEqual([guest.id]);
  expect(await find('group=member')).toContain(member.user.id);
  expect(await find('group=member')).not.toContain(client.user.id);
  expect(await find('group=team')).toContain(admin.user.id);
  expect(await find('group=suspended')).toEqual([]);
  expect(await find(`query=${creator.handle.toUpperCase()}`)).toEqual([client.user.id]);
  expect(await find(`query=${encodeURIComponent(guest.email!)}`)).toEqual([guest.id]);

  const first = (await admin.request('GET', '/v1/admin/users?limit=2')).json();
  const second = (await admin.request('GET', `/v1/admin/users?limit=2&cursor=${first.next_cursor}`)).json();
  expect(first.total).toBe(all.length);
  expect([...first.items, ...second.items].map((item) => item.id)).toEqual(all.slice(0, 4));
  expect((await call('GET', randomUUID())).statusCode).toBe(404);
});

it('zeigt bei Creatorn das Bild ihrer Seite', async () => {
  const { client, creator } = await seller();
  const { id } = await h.db.media_assets.create({
    data: {
      creator_id: creator.id,
      uploaded_by: client.user.id,
      kind: 'image',
      purpose: 'public_image',
      status: 'ready',
      file_name: 'mira.jpg',
      mime_type: 'image/jpeg',
      size_bytes: 1,
    },
  });
  const avatar = async () => (await call('GET', client.user.id)).json().user.avatar;
  expect(await avatar()).toBeNull();
  await h.db.creators.update({ where: { id: creator.id }, data: { avatar_media_id: id } });
  expect(await avatar()).toMatchObject({ media_id: id });
  // Gesperrte Bilder bleiben auch hier weg.
  await h.db.media_assets.update({ where: { id }, data: { status: 'blocked' } });
  expect(await avatar()).toBeNull();
});

it('legt ein Konto an, das sich mit seiner Adresse anmeldet', async () => {
  const email = newAddress();
  const create = (body: object) => admin.request('POST', '/v1/admin/users', body);
  const body = { email: email.toUpperCase(), display_name: 'Nora', locale: 'en', notify: true };
  const response = await create(body);
  expect(response.statusCode).toBe(201);
  const { user } = response.json();
  expect(user).toMatchObject({ email, display_name: 'Nora', email_verified: false, role: null });
  expect(h.jobs).toEqual([['account_created', user.id]]);
  expect(code(await create(body))).toEqual([409, 'email_taken']);
  // Solange niemand die Adresse belegt hat, gibt es keine Rechte.
  expect(code(await call('PUT', user.id, '/role', { role: 'admin' }))).toEqual([409, 'account_not_ready']);
  const nora = await h.signIn(email);
  expect(nora.user.id).toBe(user.id);
  expect((await call('PUT', user.id, '/role', { role: 'admin' })).statusCode).toBe(200);
});

it('ändert Angaben und meldet bei einer neuen Adresse überall ab', async () => {
  const client = await person();
  const { id, email: before } = client.user;
  const birth_date = '1990-05-04';
  const changed = await call('PATCH', id, '', { display_name: 'Tom', birth_date });
  expect(changed.json()).toMatchObject({ user: { display_name: 'Tom' }, birth_date, sessions: 1 });
  expect(await signedIn(client)).toBe(true);
  expect(code(await call('PATCH', id, '', { email: admin.user.email }))).toEqual([409, 'email_taken']);
  expect((await call('PATCH', id, '', { birth_date: '2024-01-01' })).statusCode).toBe(422);

  const email = newAddress();
  const moved = (await call('PATCH', id, '', { email, display_name: 'Tom' })).json();
  expect(moved).toMatchObject({ user: { email, email_verified: false }, sessions: 0 });
  expect(await signedIn(client)).toBe(false);
  expect(h.jobs).toEqual([['account_email_changed', id]]);
  expect((await h.signIn(email)).user.id).toBe(id);
  expect((await h.signIn(before)).user.id).not.toBe(id);
  // Im Protokoll stehen keine Angaben zur Person.
  const entries = await h.db.audit_log.findMany({ where: { target_id: id }, orderBy: { id: 'asc' } });
  expect(entries.map((entry) => entry.details)).toEqual([
    { fields: ['display_name', 'birth_date'] },
    { fields: ['email'] },
  ]);

  const { client: owner } = await seller();
  expect(code(await call('PATCH', owner.user.id, '', { birth_date }))).toEqual([409, 'birth_date_locked']);
});

it('sperrt ein Konto samt Seite und schaltet beides wieder frei', async () => {
  const { client, creator } = await seller();
  const { id } = client.user;
  const page = async () => (await h.db.creators.findUniqueOrThrow({ where: { id: creator.id } })).status;
  const suspended = (await call('POST', id, '/suspend', { reason: 'Betrug' })).json();
  expect(suspended.user.status).toBe('suspended');
  expect(suspended.actions).toHaveLength(2);
  expect(await page()).toBe('suspended');
  expect(await signedIn(client)).toBe(false);
  expect(h.jobs).toHaveLength(1);
  expect(code(await call('POST', id, '/suspend', { reason: 'Nochmals' }))).toEqual([409, 'already_active']);

  const release = (include_page: boolean) =>
    call('POST', id, '/unsuspend', { reason: 'Geklärt', include_page });
  expect((await release(false)).json().user).toMatchObject({
    status: 'active',
    creator: { status: 'suspended' },
  });
  expect(await signedIn(client)).toBe(true);
  expect(code(await release(true))).toEqual([409, 'not_suspended']);
  await call('POST', id, '/suspend', { reason: 'Doch' });
  expect((await release(true)).json().user.creator.status).toBe('published');
  expect(await h.db.audit_log.count({ where: { target_id: { in: [id, creator.id] } } })).toBe(6);
});

it('meldet auf allen Geräten ab, ausser dem eigenen', async () => {
  const client = await person();
  expect((await call('POST', client.user.id, '/sign-out')).json().sessions).toBe(0);
  expect(await signedIn(client)).toBe(false);
  expect((await call('POST', admin.user.id, '/sign-out')).json()).toMatchObject({ own: true, sessions: 1 });
});

describe('Rechte', () => {
  const role = (id: string, value: string | null) => call('PUT', id, '/role', { role: value });

  it('vergibt und entzieht sie, aber nie die eigenen', async () => {
    const client = await person();
    const { id } = client.user;
    expect((await role(id, 'moderator')).json().user.role).toBe('moderator');
    expect((await role(id, 'admin')).json().user.role).toBe('admin');
    expect((await role(id, 'admin')).statusCode).toBe(200);
    expect(h.jobs).toEqual([
      ['account_role', id],
      ['account_role', id],
    ]);
    expect(code(await role(admin.user.id, null))).toEqual([409, 'own_account']);
    expect((await role(id, null)).json().user.role).toBeNull();
    const entries = await h.db.audit_log.findMany({ where: { target_id: id }, orderBy: { id: 'asc' } });
    expect(entries.map((entry) => entry.action)).toEqual(['role.grant', 'role.grant', 'role.revoke']);
  });

  it('schützt das Team vor Sperren, Löschen und einer neuen Adresse', async () => {
    const { id } = (await signInStaff(h, 'moderator')).user;
    const staff = [409, 'target_is_staff'];
    expect(code(await call('POST', id, '/suspend', { reason: 'x' }))).toEqual(staff);
    expect(code(await call('POST', id, '/deletion', { reason: 'x', when: 'now' }))).toEqual(staff);
    expect(code(await call('PATCH', id, '', { email: newAddress() }))).toEqual(staff);
  });

  it('lässt immer einen Admin übrig, auch wenn sich zwei gleichzeitig absetzen', async () => {
    const other = await signInStaff(h, 'admin');
    const results = await Promise.all([
      role(other.user.id, null),
      other.request('PUT', `/v1/admin/users/${admin.user.id}/role`, { role: null }),
    ]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 403]);
    // Für die übrigen Tests wieder herstellen.
    await h.db.platform_roles.upsert({
      where: { user_id_role: { user_id: admin.user.id, role: 'admin' } },
      create: { user_id: admin.user.id, role: 'admin' },
      update: {},
    });
  });
});

describe('Löschen', () => {
  it('plant die Löschung, die nur das Team zurücknimmt', async () => {
    const client = await person();
    const { id } = client.user;
    // Die Person hat selbst schon darum gebeten; jetzt gilt der Entscheid des Teams.
    expect((await client.request('POST', '/v1/me/deletion')).json().by_staff).toBe(false);
    const { user } = (await call('POST', id, '/deletion', { reason: 'Wunsch per Post', when: 'now' })).json();
    expect(user.deletion.by_staff).toBe(true);
    expect(new Date(user.deletion.execute_at).getTime()).toBeLessThanOrEqual(Date.now());
    expect(h.jobs.filter(([name]) => name === 'deletion')).toHaveLength(2);
    expect(code(await client.request('DELETE', '/v1/me/deletion'))).toEqual([409, 'deletion_by_staff']);
    expect(code(await call('POST', id, '/deletion', { reason: 'x', when: 'later' }))).toEqual([
      409,
      'deletion_scheduled',
    ]);
    expect(code(await call('PUT', id, '/role', { role: 'admin' }))).toEqual([409, 'deletion_scheduled']);
    expect((await call('DELETE', id, '/deletion')).json().user.deletion).toBeNull();
    expect((await call('DELETE', id, '/deletion')).statusCode).toBe(422);
    const later = (await call('POST', id, '/deletion', { reason: 'x', when: 'later' })).json();
    const days = (new Date(later.user.deletion.execute_at).getTime() - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(14);
  });

  it('kündigt dabei auch eigene Mitgliedschaften und den Tarif', async () => {
    const { client, creator } = await seller();
    const { creator: other } = await seller();
    const { id } = client.user;
    const tier = await h.db.tiers.create({
      data: { creator_id: other.id, name: 'Fan', rank: 1, status: 'published' },
    });
    const price = await h.db.prices.create({
      data: {
        creator_id: other.id,
        tier_id: tier.id,
        currency: 'CHF',
        amount_minor: 500,
        billing_interval: 'month',
      },
    });
    const subscription = await h.db.subscriptions.create({
      data: {
        user_id: id,
        creator_id: other.id,
        tier_id: tier.id,
        price_id: price.id,
        currency: 'CHF',
        status: 'active',
        stripe_subscription_id: 'sub_fan',
        current_period_start: new Date(),
        current_period_end: new Date(Date.now() + 86_400_000),
      },
    });
    const plan = await h.db.creator_plans.create({
      data: {
        creator_id: creator.id,
        plan_code: 'pro',
        status: 'active',
        stripe_subscription_id: 'sub_pro',
        current_period_end: new Date(Date.now() + 86_400_000),
      },
    });
    const canceled: string[] = [];
    const run = () =>
      closeMemberships(
        h.db,
        { cancelMembership: async (s) => void canceled.push(s), endMembership: async () => {} },
        (err) => {
          throw err;
        },
      );
    // Bittet die Person selbst darum, kündigt sie auch selbst.
    expect(code(await client.request('POST', '/v1/me/deletion'))).toEqual([409, 'membership_active']);
    await run();
    expect(canceled).toEqual([]);
    expect((await call('POST', id, '/deletion', { reason: 'x', when: 'now' })).statusCode).toBe(200);
    await run();
    await run();
    expect(canceled.sort()).toEqual(['sub_fan', 'sub_pro']);
    expect(await h.db.subscriptions.findUnique({ where: { id: subscription.id } })).toMatchObject({
      cancel_at_period_end: true,
    });
    expect(await h.db.creator_plans.findUnique({ where: { id: plan.id } })).toMatchObject({
      cancel_at_period_end: true,
    });
  });
});
