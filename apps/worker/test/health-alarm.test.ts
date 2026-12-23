import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { findAlarms, sendHealthAlarms } from '../src/health-alarm';
import type { Mail } from '../src/mailer';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);

it('meldet Rückstau und gehäufte Fehler bei Zahlungen, jedes nur einmal', async () => {
  expect(await findAlarms(db)).toEqual([]);
  const event = (event_id: string, received_at: Date, status = 'received') =>
    db.webhook_events.create({
      data: { provider: 'stripe', event_id, type: 'x', payload: {}, status, received_at },
    });
  await event('neu', ago(5));
  await event('erledigt', ago(60), 'processed');
  expect(await findAlarms(db)).toEqual([]);
  await event('alt', ago(20), 'failed');
  expect(await findAlarms(db)).toEqual([{ kind: 'webhook_backlog', waiting: 1 }]);

  const admin = await db.users.create({
    data: {
      email: 'admin@example.com',
      platform_roles_platform_roles_user_idTousers: { create: { role: 'admin' } },
    },
  });
  const { id: creator_id } = await db.creators.create({
    data: { owner_user_id: admin.id, handle: 'mira', name: 'Mira' },
  });
  const orders = (status: string, count: number, created_at: Date) =>
    db.orders.createMany({
      data: Array.from({ length: count }, () => ({
        creator_id,
        user_id: admin.id,
        currency: 'CHF',
        total_minor: 500,
        status,
        created_at,
      })),
    });
  const paid = async (count: number, created_at: Date) => {
    for (let i = 0; i < count; i++) {
      const order = { creator_id, user_id: admin.id, currency: 'CHF', created_at };
      const { id: order_id } = await db.orders.create({ data: { ...order, total_minor: 500 } });
      await db.payments.create({
        data: { ...order, order_id, status: 'succeeded', method: 'card', gross_minor: 500 },
      });
    }
  };
  // Wenige Versuche sagen noch nichts.
  await orders('failed', 4, ago(60));
  await paid(5, ago(60));
  expect(await findAlarms(db)).toHaveLength(1);
  await paid(1, ago(60));
  expect((await findAlarms(db))[1]).toEqual({ kind: 'payment_failures', failed: 4, attempts: 10 });

  const mails: Mail[] = [];
  const claimed = new Set<string>();
  const send = () =>
    sendHealthAlarms(
      { db, webOrigin: 'https://aera.example', sendMail: async (mail) => `mail_${mails.push(mail)}` },
      async (kind) => !claimed.has(kind) && Boolean(claimed.add(kind)),
    );
  await send();
  await send();
  expect(mails.map((mail) => mail.subject)).toEqual([
    'Ereignisse von Stripe stauen sich',
    'Viele Zahlungen scheitern',
  ]);
  expect(mails[1]!.text).toContain('4 von 10 Zahlungen sind in den letzten 24 Stunden gescheitert.');

  // War die Quote schon vorher so hoch, ist nichts gestiegen.
  await orders('failed', 5, ago(3 * 24 * 60));
  await paid(5, ago(3 * 24 * 60));
  expect(await findAlarms(db)).toHaveLength(1);
});
