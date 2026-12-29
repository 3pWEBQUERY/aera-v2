import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Mail } from '../src/mailer';
import { sendReceiptEmail } from '../src/receipt-email';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let creator_id: string;
let user_id: string;

beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  ({ id: user_id } = await db.users.create({ data: { email: 'gast@example.com' } }));
  const owner = await db.users.create({ data: { email: 'mira@example.com' } });
  ({ id: creator_id } = await db.creators.create({
    data: { owner_user_id: owner.id, name: 'Mira', handle: 'mira' },
  }));
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it.each([
  ['refunded', 'refunded'],
  ['disputed', 'disputed'],
  ['refunded', 'paid'],
  ['succeeded', 'refunded'],
  ['partially_refunded', 'partially_refunded'],
])('prüft vor einem verspäteten Beleg Zahlung %s und Bestellung %s', async (status, orderStatus) => {
  const buyer = { creator_id, user_id, currency: 'CHF' };
  const order = await db.orders.create({ data: { ...buyer, total_minor: 1000, status: 'paid' } });
  const { id } = await db.payments.create({
    data: {
      ...buyer,
      order_id: order.id,
      gross_minor: 1000,
      method: 'card',
      status: 'succeeded',
      paid_at: new Date(),
      receipt_number: order.id,
    },
  });
  await db.payments.update({ where: { id }, data: { status } });
  await db.orders.update({ where: { id: order.id }, data: { status: orderStatus } });
  const sent: Mail[] = [];
  const deps = {
    db,
    webOrigin: 'https://aera.example',
    sendMail: async (mail: Mail) => String(sent.push(mail)),
  };
  const count = await db.login_tokens.count();
  const retained = status === 'partially_refunded';
  expect(await sendReceiptEmail(deps, { id })).toBe(retained ? 'sent' : 'obsolete');
  expect(sent).toHaveLength(retained ? 1 : 0);
  expect(await db.login_tokens.count()).toBe(count + (retained ? 1 : 0));
});
