import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { code, createHarness, WEBHOOK_SECRET, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());

const sign = (id: string, time: string, body: string) =>
  `v1,${createHmac('sha256', Buffer.from(WEBHOOK_SECRET.slice(6), 'base64'))
    .update(`${id}.${time}.${body}`)
    .digest('base64')}`;

/** Meldung, wie Resend sie schickt. */
const send = (type: string, data: object, { id = randomUUID() as string, age = 0, signature = '' } = {}) => {
  const body = JSON.stringify({ type, created_at: new Date().toISOString(), data });
  const time = String(Math.floor(Date.now() / 1000) - age);
  return h.browser().request('POST', '/webhooks/email', body, {
    'content-type': 'application/json',
    'svix-id': id,
    'svix-timestamp': time,
    'svix-signature': signature || `v1,falsch ${sign(id, time, body)}`,
  });
};
const mail = (to_email: string, more: object = {}) =>
  h.db.email_messages.create({ data: { to_email, kind: 'receipt', status: 'sent', ...more } });
const statusOf = async (id: string) =>
  (await h.db.email_messages.findUniqueOrThrow({ where: { id } })).status;
const suppressed = async (email: string) =>
  (await h.db.email_suppressions.findUnique({ where: { email } }))?.reason;

it('hält fest, was zugestellt ist und was zurückkommt', async () => {
  const known = await mail('lea@example.com', { provider_message_id: '<a1@aera.example>' });
  const later = await mail('lea@example.com');
  const to = ['Lea@example.com'];
  expect((await send('email.delivered', { to, message_id: '<a1@aera.example>' })).statusCode).toBe(200);
  expect(await statusOf(known.id)).toBe('delivered');
  expect(await statusOf(later.id)).toBe('sent');

  // Ohne bekannte Kennung zählt die letzte E-Mail an diese Adresse. Ein volles Postfach sperrt nicht.
  await send('email.bounced', { to, email_id: 'unbekannt', bounce: { type: 'Temporary' } });
  expect(await statusOf(later.id)).toBe('bounced');
  expect(await suppressed('lea@example.com')).toBeUndefined();
  await send('email.bounced', { to, bounce: { type: 'Permanent' } });
  expect(await suppressed('lea@example.com')).toBe('bounce');
});

it('ordnet einen verspäteten Rückläufer nicht der neuen Anmeldemail zu', async () => {
  const to = ['login@example.com'];
  const id = randomUUID();
  const newer = await mail(to[0]!, { kind: 'sign_in', provider_message_id: id });
  await send('email.bounced', { to, email_id: randomUUID(), bounce: { type: 'Transient' } });
  expect(await statusOf(newer.id)).toBe('sent');
  await send('email.delivered', { to, email_id: id });
  expect(await statusOf(newer.id)).toBe('delivered');
});

it('schreibt nach einer Beschwerde nicht mehr und zählt jede Meldung einmal', async () => {
  const sent = await mail('noa@example.com', { provider_message_id: 'n1' });
  const id = randomUUID();
  const complain = () => send('email.complained', { to: ['noa@example.com'], email_id: 'n1' }, { id });
  await complain();
  expect(await statusOf(sent.id)).toBe('complained');
  expect(await suppressed('noa@example.com')).toBe('complaint');
  await h.db.email_suppressions.deleteMany();
  expect((await complain()).statusCode).toBe(200);
  expect(await suppressed('noa@example.com')).toBeUndefined();
  // Eine verspätete Zustellung ändert daran nichts.
  await send('email.delivered', { to: ['noa@example.com'], email_id: 'n1' });
  expect(await statusOf(sent.id)).toBe('complained');
  const rows = await h.db.webhook_events.findMany({ where: { event_id: id } });
  expect(rows).toMatchObject([{ provider: 'email', status: 'processed' }]);
  expect(JSON.stringify(rows[0]!.payload)).not.toContain('noa@');
});

it('nimmt nur frische, richtig signierte Meldungen an', async () => {
  const data = { to: ['x@example.com'], bounce: { type: 'Permanent' } };
  expect(code(await send('email.bounced', data, { signature: 'v1,falsch' }))).toEqual([
    401,
    'signature_invalid',
  ]);
  expect(code(await send('email.bounced', data, { age: 301 }))).toEqual([401, 'signature_invalid']);
  expect((await send('email.opened', data)).statusCode).toBe(200);
  expect(await suppressed('x@example.com')).toBeUndefined();
});
