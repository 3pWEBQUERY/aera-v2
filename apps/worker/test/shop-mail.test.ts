import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Mail } from '../src/mailer';
import { sendShopMail } from '../src/shop-mail';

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

async function order(status: string, event: string, position: number) {
  const { id } = await db.orders.create({
    data: { creator_id, user_id, currency: 'CHF', total_minor: 1000, status },
  });
  await db.shipments.create({
    data: {
      creator_id,
      order_id: id,
      postage: 0,
      details: {},
      status: event === 'seller' ? 'new' : event,
      shop_mail: { create: { event, next_at: new Date(position * 1000) } },
    },
  });
  return id;
}

it('überspringt eine im Versandstapel erstattete Bestellung und meldet weiterhin Rücksendungen', async () => {
  await order('partially_refunded', 'new', 1);
  const second = await order('paid', 'seller', 2);
  await order('disputed', 'new', 3);
  await order('refunded', 'returned', 4);
  const sent: Mail[] = [];
  const deps = {
    db,
    webOrigin: 'https://aera.example',
    sendMail: async (mail: Mail) => {
      if (!sent.length) await db.orders.update({ where: { id: second }, data: { status: 'refunded' } });
      return String(sent.push(mail));
    },
  };
  await sendShopMail(deps);
  await sendShopMail(deps);
  expect(sent.map((mail) => mail.subject)).toEqual(['Bestellung bestätigt', 'Rücksendung eingetroffen']);
  expect(await db.shop_mail.count()).toBe(0);
});
