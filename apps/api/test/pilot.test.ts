import { randomUUID } from 'node:crypto';
import { DEMO_CREATORS } from '@aera/core/demo';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { fixtures } from './fixtures';
import { code, createHarness, type Harness } from './harness';
import { signInStaff } from './staff';

let h: Harness;
let staff: Awaited<ReturnType<typeof signInStaff>>;
const path = '/v1/admin/pilot';
const own = '/v1/studio/pilot';
const enroll = (creator_id: string, application_id?: string) =>
  staff.request('POST', path, {
    creator_id,
    live: h.app.ctx.env.CREATOR_PILOT_MODE === 'real',
    consent: true,
    real_creator: true,
    application_id,
  });
const read = async () => {
  const result = await staff.request('GET', path);
  expect(result.statusCode).toBe(200);
  return result.json();
};
const conversation = {
  revision: 1,
  note: 'Fehlende Angaben zusammen geprüft',
  blocker: 'Prüfung offen',
  next_contact_on: null,
  payout_received_on: null,
  stop: false,
};
beforeAll(async () => {
  h = await createHarness();
  staff = await signInStaff(h, 'admin');
}, 60_000);
beforeEach(async () => {
  await h.db.creator_pilot.deleteMany();
  h.app.ctx.env.CREATOR_PILOT_MODE = 'practice';
});
afterAll(() => h?.close());

it('schützt die Begleitung und die Gesprächsnotizen auch vor Moderation und Admin ohne zweiten Faktor', async () => {
  const mod = await signInStaff(h, 'moderator');
  const missing = await signInStaff(h, 'admin', { factor: false });
  expect((await h.browser().request('GET', path)).statusCode).toBe(401);
  expect(code(await mod.request('GET', path))).toEqual([403, 'role_required']);
  expect(code(await missing.request('GET', path))).toEqual([403, 'mfa_required']);
  expect(
    (
      await mod.request('POST', path, {
        creator_id: randomUUID(),
        live: false,
        consent: true,
        real_creator: true,
      })
    ).statusCode,
  ).toBe(403);
  expect(
    (
      await staff.request('POST', path, {
        creator_id: randomUUID(),
        live: false,
        consent: false,
        real_creator: true,
      })
    ).statusCode,
  ).toBe(422);
  expect(
    (
      await staff.request('POST', path, {
        creator_id: randomUUID(),
        live: false,
        consent: true,
        real_creator: false,
      })
    ).statusCode,
  ).toBe(422);
});

it('verlangt ausdrückliche Zustimmung, trennt die Konten und lässt einen Widerruf nicht aus einem alten Fenster überschreiben', async () => {
  const c = await fixtures(h).creator(),
    other = await fixtures(h).creator();
  h.app.ctx.env.CREATOR_PILOT_MODE = undefined;
  const apply = () => c.request('POST', own, { consent: true, live: false });
  expect((await c.get('/studio/pilot')).state).toBe('unavailable');
  expect((await apply()).statusCode).toBe(409);
  h.app.ctx.env.CREATOR_PILOT_MODE = 'practice';
  expect((await c.request('POST', own, { consent: false, live: false })).statusCode).toBe(422);
  expect((await apply()).statusCode).toBe(204);
  expect((await apply()).statusCode).toBe(409);
  const before = await read();
  expect(before.items).toHaveLength(0);
  const application = before.applications[0];
  expect(application.creator_id).toBe(c.id);
  expect((await other.request('DELETE', own + '?id=' + application.id)).statusCode).toBe(409);
  expect((await c.request('DELETE', own + '?id=' + application.id)).statusCode).toBe(204);
  expect(code(await enroll(c.id, application.id))).toEqual([409, 'pilot_changed']);
  expect((await apply()).statusCode).toBe(204);
  const id = (await read()).applications[0].id;
  const decline = path + '/applications/' + c.id + '?application_id=';
  expect((await staff.request('DELETE', decline + application.id)).statusCode).toBe(409);
  expect((await staff.request('DELETE', decline + id)).statusCode).toBe(204);
  expect((await apply()).statusCode).toBe(204);
  const newId = (await read()).applications[0].id;
  expect((await enroll(c.id, newId)).statusCode).toBe(204);
  expect((await staff.request('DELETE', decline + newId)).statusCode).toBe(409);
  expect((await read()).applications).toEqual([]);
  const check = path + '/' + newId + '/checkins';
  expect((await staff.request('POST', check, conversation)).statusCode).toBe(204);
  expect(await c.get('/studio/pilot')).toEqual({ id: newId, state: 'enrolled', live: false });
  expect(code(await c.request('GET', path))).toEqual([403, 'role_required']);
  expect((await c.request('DELETE', own + '?id=' + newId)).statusCode).toBe(204);
  expect(await h.db.pilot_checkins.count()).toBe(0);
  const entries = await h.db.audit_log.findMany({ where: { target_id: newId } });
  expect(entries).toHaveLength(2);
  expect(JSON.stringify(entries)).not.toContain(conversation.note);
  expect((await read()).items).toEqual([]);
});

it('ordnet parallele Aufnahmen genau zehn Plätzen zu, einschliesslich vorzeitig beendeter Fälle', async () => {
  const creators = await Promise.all(Array.from({ length: 11 }, () => fixtures(h).creator()));
  const statuses = await Promise.all(creators.map(async (c) => (await enroll(c.id)).statusCode));
  expect(statuses.filter((status) => status === 204)).toHaveLength(10);
  const rejected = creators[statuses.indexOf(409)]!;
  expect(code(await enroll(rejected.id))).toEqual([409, 'pilot_full']);
  const row = (await read()).items[0];
  expect(code(await enroll(row.creator_id))).toEqual([409, 'pilot_exists']);
  expect(
    (await staff.request('POST', path + '/' + row.id + '/checkins', { ...conversation, stop: true }))
      .statusCode,
  ).toBe(204);
  expect((await rejected.get('/studio/pilot')).state).toBe('full');
  expect((await enroll(rejected.id)).statusCode).toBe(409);
  expect((await staff.request('DELETE', path + '/' + row.id + '?revision=1')).statusCode).toBe(409);
  expect((await staff.request('DELETE', path + '/' + row.id + '?revision=2')).statusCode).toBe(204);
  expect((await enroll(rejected.id)).statusCode).toBe(204);
  expect((await read()).items).toHaveLength(10);
}, 45_000);

it('trennt echte Anmeldungen von Testgruppe, Demos und Konten der Plattform', async () => {
  const c = await fixtures(h).creator();
  expect((await enroll(c.id)).statusCode).toBe(204);
  const other = await fixtures(h).creator();
  await h.db.users.update({ where: { id: other.user.id }, data: { email: randomUUID() + '@pilotteam.ch' } });
  expect((await enroll(other.id)).statusCode).toBe(409);
  h.app.ctx.env.CREATOR_PILOT_MODE = 'real';
  expect((await read()).items).toHaveLength(0);
  expect((await read()).payments_live).toBe(false);
  expect(
    code(
      await staff.request('POST', path, {
        creator_id: other.id,
        live: false,
        consent: true,
        real_creator: true,
      }),
    ),
  ).toEqual([409, 'pilot_changed']);
  expect((await enroll(other.id)).statusCode).toBe(204);
  const fake = await fixtures(h).creator();
  expect(code(await enroll(fake.id))).toEqual([409, 'pilot_ineligible']);
  expect(code(await enroll(DEMO_CREATORS['demo-yuna']))).toEqual([409, 'pilot_ineligible']);
  h.app.ctx.env.CREATOR_PILOT_MODE = 'practice';
  await h.db.platform_roles.create({ data: { user_id: fake.user.id, role: 'moderator' } });
  expect(code(await enroll(fake.id))).toEqual([409, 'pilot_ineligible']);
  expect((await read()).items.map((i: { creator_id: string }) => i.creator_id)).toEqual([c.id]);
});

it('misst ab Registrierung, prüft Gutschriften und friert den letzten Stand bei Abbruch ein', async () => {
  const c = await fixtures(h).creator();
  const now = Date.now(),
    ago = (days: number) => new Date(now - days * 86_400_000);
  await h.db.users.update({ where: { id: c.user.id }, data: { created_at: ago(34) } });
  await h.db.creators.update({
    where: { id: c.id },
    data: { created_at: ago(34), published_at: new Date(ago(34).getTime() + 899_000) },
  });
  expect((await enroll(c.id)).statusCode).toBe(204);
  expect((await enroll((await fixtures(h).creator()).id)).statusCode).toBe(204);
  const id = (await read()).items.find((i: { creator_id: string }) => i.creator_id === c.id).id;
  const log = (change: object) =>
    staff.request('POST', path + '/' + id + '/checkins', { ...conversation, ...change });
  const receipt = ago(1).toISOString().slice(0, 10);
  expect(code(await log({ payout_received_on: receipt }))).toEqual([422, 'pilot_date']);
  const user_id = (await fixtures(h).fan(c, 'Mira')).id;
  const sale = { user_id, creator_id: c.id, currency: 'CHF', paid_at: ago(26) };
  const order = await h.db.orders.create({ data: { ...sale, total_minor: 100, status: 'paid' } });
  const payment = await h.db.payments.create({
    data: {
      ...sale,
      order_id: order.id,
      status: 'succeeded',
      gross_minor: 100,
      method: 'card',
      live_mode: false,
    },
  });
  expect((await read()).summary).toMatchObject({
    published_under_15m: 1,
    sold_7d: { total: 1, count: 0 },
    sold_30d: { total: 1, count: 1 },
    access_under_5s: { total: 0, count: 0 },
  });
  for (const date of [ago(30), ago(-3)])
    expect((await log({ payout_received_on: date.toISOString().slice(0, 10) })).statusCode).toBe(422);
  expect((await log({ next_contact_on: receipt })).statusCode).toBe(422);
  expect((await log({ payout_received_on: receipt, stop: true })).statusCode).toBe(204);
  expect((await log({ revision: 2 })).statusCode).toBe(409);
  await h.db.payments.update({ where: { id: payment.id }, data: { status: 'refunded' } });
  const final = (await read()).items.find((i: { id: string }) => i.id === id);
  expect(final).toMatchObject({
    payout_received_on: receipt,
    first_sale_at: sale.paid_at.toISOString(),
    revision: 2,
  });
  expect(final.checkins).toHaveLength(1);
  expect(final.stopped_at).not.toBeNull();
});
