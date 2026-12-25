import { randomUUID } from 'node:crypto';
import { hashToken } from '@aera/core/tokens';
import { createMemoryStorage } from '@aera/core/testing';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { saveExchangeRates } from '../src/exchange-rates';
import { sendGuardianEmail, sendGuardianPayoutEmail } from '../src/guardian-email';
import { processImage } from '../src/image';
import type { Mail } from '../src/mailer';
import { sendModerationEmail } from '../src/moderation-email';
import { sendReviewEmail } from '../src/review-email';
import { applyLaterPrices, publishDuePosts } from '../src/scheduled-posts';
import { sendShopMail } from '../src/shop-mail';
import { processStripeEvent } from '../src/stripe-event';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
let creatorId: string;
let userId: string;
const sent: Mail[] = [];
beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
  ({ id: userId } = await db.users.create({ data: { email: 'lea@example.com' } }));
  ({ id: creatorId } = await db.creators.create({
    data: { owner_user_id: userId, handle: 'lea', name: 'Lea <3' },
  }));
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('versendet Bestellmails auch bei einer vollen Warteschlange ohne zugehörige Sendung', async () => {
  await db.shop_mail.createMany({
    data: Array.from({ length: 40 }, () => ({ event: 'new', next_at: new Date(0) })),
  });
  const order = await db.orders.create({
    data: { creator_id: creatorId, user_id: userId, currency: 'CHF', total_minor: 1500, status: 'paid' },
  });
  await db.shipments.create({
    data: {
      creator_id: creatorId,
      order_id: order.id,
      postage: 0,
      details: {},
      shop_mail: { create: { event: 'new' } },
    },
  });
  const messages: Mail[] = [];
  const deps = {
    db,
    webOrigin: 'https://aera.example',
    sendMail: async (mail: Mail) => String(messages.push(mail)),
  };
  await sendShopMail(deps);
  await sendShopMail(deps);
  expect(messages).toMatchObject([{ to: 'lea@example.com', subject: 'Bestellung bestätigt' }]);
  expect(messages[0]!.text).toContain('/bestellungen#' + order.id);
  expect(await db.shop_mail.count({ where: { attempts: { gt: 0 } } })).toBe(0);
});

it('veröffentlicht nur geplante Beiträge, deren Zeitpunkt da ist', async () => {
  const at = (minutes: number) => new Date(Date.now() + minutes * 60_000);
  const add = (slug: string, data: { status: string; publish_at?: Date; deleted_at?: Date }) =>
    db.posts.create({ data: { creator_id: creatorId, type: 'text', title: slug, slug, ...data } });
  const due = await add('faellig', { status: 'scheduled', publish_at: at(-1) });
  await add('spaeter', { status: 'scheduled', publish_at: at(5) });
  await add('geloescht', { status: 'scheduled', publish_at: at(-1), deleted_at: at(-2) });
  await add('entwurf', { status: 'draft' });
  expect(await publishDuePosts(db)).toBe(1);
  expect(await publishDuePosts(db)).toBe(0);
  const live = await db.posts.findMany({ where: { status: 'published' } });
  expect(live).toMatchObject([{ slug: 'faellig', published_at: due.publish_at, publish_at: null }]);
});

it('setzt den späteren Preis, sobald seine Tage um sind (V-13)', async () => {
  const day = 24 * 3600_000;
  const add = (slug: string, age: number) =>
    db.posts.create({
      data: {
        creator_id: creatorId,
        type: 'text',
        title: slug,
        slug,
        status: 'published',
        published_at: new Date(Date.now() - age * day),
        sales_rules: {
          later_price: { after_days: 7, amount_minor: 500 },
          first_buyers: { count: 3, amount_minor: 600 },
        },
        prices: { create: { currency: 'CHF', billing_interval: 'once', amount_minor: 900 } },
      },
    });
  const old = await add('alt', 8);
  const young = await add('jung', 6);
  expect(await applyLaterPrices(db)).toBe(1);
  expect(await applyLaterPrices(db)).toBe(0);
  const prices = (post_id: string) =>
    db.prices.findMany({ where: { post_id }, orderBy: { valid_from: 'asc' } });
  const [before, after] = await prices(old.id);
  expect(before!.valid_until).not.toBeNull();
  expect(after).toMatchObject({ amount_minor: 500n, valid_until: null });
  expect(await prices(young.id)).toMatchObject([{ amount_minor: 900n, valid_until: null }]);
  const { sales_rules } = await db.posts.findUniqueOrThrow({ where: { id: old.id } });
  expect(sales_rules).toMatchObject({ later_price: null, first_buyers: null });
  await db.prices.deleteMany({ where: { post_id: { in: [old.id, young.id] } } });
  await db.posts.deleteMany({ where: { id: { in: [old.id, young.id] } } });
});

/** Diese Ereignisse melden und verschicken nichts. */
const nothing = async () => undefined;

it('speichert die Kurse der EZB je Tag einmal und keinen unlesbaren Inhalt', async () => {
  const answer = (body: string, status = 200) =>
    saveExchangeRates(db, async () => new Response(body, { status }));
  const xml = `<Cube><Cube time='2026-12-21'>
    <Cube currency='USD' rate='1.0707'/>
    <Cube currency='CHF' rate='0.9277'/>
  </Cube></Cube>`;
  await answer(xml);
  await answer(xml);
  const rows = await db.fx_rates.findMany({ orderBy: { quote: 'asc' } });
  expect(rows.map((r) => [r.base, r.quote, Number(r.rate), r.as_of.toISOString().slice(0, 10)])).toEqual([
    ['EUR', 'CHF', 0.9277, '2026-12-21'],
    ['EUR', 'USD', 1.0707, '2026-12-21'],
  ]);
  await expect(answer('<html>Wartung</html>')).rejects.toThrow('unerwarteter Inhalt');
  await expect(answer('', 503)).rejects.toThrow('503');
});

describe('Bilder', () => {
  const { files, storage } = createMemoryStorage();
  const quiet = { scanners: {}, sendModeration: async () => {}, sendAlarm: async () => {}, report: () => {} };
  async function upload(body: Buffer, purpose = 'public_image') {
    const storage_key = `uploads/${randomUUID()}`;
    files.set(storage_key, body);
    const media = await db.media_assets.create({
      data: {
        creator_id: creatorId,
        uploaded_by: userId,
        kind: 'image',
        purpose,
        status: 'processing',
        storage_key,
        file_name: 'a.jpg',
        mime_type: 'image/jpeg',
        size_bytes: body.length,
      },
    });
    return { id: media.id, storage_key };
  }
  const read = (id: string) => db.media_assets.findUniqueOrThrow({ where: { id } });

  it('verkleinert, dreht richtig und entfernt Standort und Original', async () => {
    const photo = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#3057ee' } })
      .jpeg()
      .withExif({ IFD0: { Make: 'Kamera' }, IFD3: { GPSLatitude: '47/1 22/1 0/1' } })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const { id, storage_key } = await upload(photo);
    expect(await processImage({ db, storage, ...quiet }, { id })).toBe('ready');

    // Lage 6 heisst: um 90 Grad gedreht aufgenommen.
    expect(await read(id)).toMatchObject({ status: 'ready', width: 1067, height: 1600, storage_key: null });
    const display = await sharp(files.get(`images/${id}/display.webp`)!).metadata();
    expect([display.format, display.exif, display.orientation]).toEqual(['webp', undefined, undefined]);
    expect((await sharp(files.get(`images/${id}/thumbnail.webp`)!).metadata()).height).toBe(256);
    const card = await sharp(files.get(`images/${id}/og_image.jpg`)!).metadata();
    expect([card.format, card.width, card.height, card.exif]).toEqual(['jpeg', 1200, 630, undefined]);
    expect(files.has(storage_key)).toBe(false);
    expect(await processImage({ db, storage, ...quiet }, { id })).toBe('obsolete');
  });

  it('legt zu Bildern in Beiträgen unkenntliche Fassungen an', async () => {
    const photo = await sharp({ create: { width: 800, height: 400, channels: 3, background: '#3057ee' } })
      .png()
      .toBuffer();
    const { id } = await upload(photo, 'content');
    expect(await processImage({ db, storage, ...quiet }, { id })).toBe('ready');
    expect(await read(id)).toMatchObject({ width: 800, height: 400 });
    const width = async (kind: string) =>
      (await sharp(files.get(`images/${id}/${kind}.webp`)!).metadata()).width;
    expect([await width('blur_light'), await width('blur_medium'), await width('blur_strong')]).toEqual([
      32, 16, 8,
    ]);
  });

  it('schneidet Bilder eigener Avatar-Pakete quadratisch zu', async () => {
    const size = async (width: number, height: number) => {
      const photo = await sharp({ create: { width, height, channels: 3, background: '#3057ee' } })
        .png()
        .toBuffer();
      const { id } = await upload(photo, 'avatar_pack');
      expect(await processImage({ db, storage, ...quiet }, { id })).toBe('ready');
      const row = await read(id);
      return [row.width!, row.height!];
    };
    expect(await size(1600, 900)).toEqual([512, 512]);
    expect(await size(300, 300)).toEqual([300, 300]);
    // Zu kleine Bilder vergrössert der Worker nicht, die API lehnt sie dann ab.
    expect(Math.min(...(await size(1000, 200)))).toBe(200);
  });

  it('lehnt Dateien ab, die nur vorgeben, ein Bild zu sein', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>';
    for (const body of ['<html></html>', svg]) {
      const { id } = await upload(Buffer.from(body));
      expect(await processImage({ db, storage, ...quiet }, { id })).toBe('failed');
      expect((await read(id)).status).toBe('failed');
    }
  });

  it('meldet Störungen des Buckets der Warteschlange', async () => {
    const { id, storage_key } = await upload(Buffer.from('x'));
    files.delete(storage_key);
    await expect(processImage({ db, storage, ...quiet }, { id })).rejects.toThrow('fehlt');
    expect((await read(id)).status).toBe('processing');
  });
});

describe('Einwilligung', () => {
  it('schickt den Link und gilt erst nach der Ausweisprüfung', async () => {
    const consent = await db.guardian_consents.create({
      data: { creator_id: creatorId, guardian_name: 'Andrea', guardian_email: 'andrea@example.com' },
    });
    const deps = {
      db,
      webOrigin: 'https://aera.example',
      sendMail: async (mail: Mail) => `g-${sent.push(mail)}`,
    };
    expect(await sendGuardianEmail(deps, { id: consent.id })).toBe('sent');
    expect(await sendGuardianEmail(deps, { id: consent.id })).toBe('sent');
    const mail = sent.at(-1)!;
    expect(mail.to).toBe('andrea@example.com');
    expect(mail.html).toContain('Lea &#60;3');
    const url = new URL(mail.text.match(/https:\S+/)![0]);
    expect(url.pathname).toBe('/einwilligung');
    // Nur der neueste Link gilt.
    const links = await db.login_tokens.findMany({ where: { guardian_consent_id: consent.id } });
    expect(links.map((l) => l.token_hash)).toEqual([hashToken(url.hash.slice(1))]);

    const event = async (session: string) => {
      const { id } = await db.webhook_events.create({
        data: {
          provider: 'stripe',
          event_id: `evt_${session}`,
          type: 'identity.verification_session.verified',
          payload: { data: { object: { id: session, metadata: { guardian_consent_id: consent.id } } } },
        },
      });
      await processStripeEvent(
        {
          db,
          payments: null,
          sendReceipt: nothing,
          sendPlanEmail: nothing,
          notifyMessage: nothing,
          sendRequestEmail: nothing,
          sendCallEmail: nothing,
          sendSessionEmail: nothing,
          tellMessage: nothing,
          tellCommunity: nothing,
          notifyAlert: nothing,
          vatFor: () => null,
        },
        { id },
      );
      expect((await db.webhook_events.findUniqueOrThrow({ where: { id } })).status).toBe('processed');
      return (await db.guardian_consents.findUniqueOrThrow({ where: { id: consent.id } })).status;
    };
    // Ohne Zustimmung oder mit einer fremden Prüfung ändert sich nichts.
    expect(await event('vs_ohne')).toBe('requested');
    await db.guardian_consents.update({
      where: { id: consent.id },
      data: { identity_reference: 'vs_echt', decided_at: new Date() },
    });
    expect(await event('vs_fremd')).toBe('requested');
    expect(await event('vs_echt')).toBe('granted');
    expect(await sendGuardianEmail(deps, { id: consent.id })).toBe('obsolete');

    // Danach folgt der Weg zur Auszahlung, solange sie nicht bestätigt ist.
    const payout = () => sendGuardianPayoutEmail(deps, { id: consent.id });
    expect(await payout()).toBe('obsolete');
    await db.payout_accounts.create({
      data: {
        creator_id: creatorId,
        stripe_account_id: 'acct_andrea',
        account_type: 'express',
        holder: 'guardian',
        country: 'CH',
        payout_currency: 'CHF',
      },
    });
    expect(await payout()).toBe('sent');
    expect(await payout()).toBe('sent');
    const way = new URL(sent.at(-1)!.text.match(/https:\S+/)![0]);
    expect(way.pathname).toBe('/einwilligung/auszahlung');
    const ways = await db.login_tokens.findMany({
      where: { guardian_consent_id: consent.id, purpose: 'guardian_payout' },
    });
    expect(ways.map((l) => l.token_hash)).toEqual([hashToken(way.hash.slice(1))]);
    await db.payout_accounts.update({ where: { creator_id: creatorId }, data: { payouts_enabled: true } });
    expect(await payout()).toBe('obsolete');
  });

  it('hält Ereignisse fest, die sich nicht verarbeiten lassen', async () => {
    const { id } = await db.webhook_events.create({
      data: {
        provider: 'stripe',
        event_id: 'evt_kaputt',
        type: 'identity.verification_session.verified',
        payload: {},
      },
    });
    await expect(
      processStripeEvent(
        {
          db,
          payments: null,
          sendReceipt: nothing,
          sendPlanEmail: nothing,
          notifyMessage: nothing,
          sendRequestEmail: nothing,
          sendCallEmail: nothing,
          sendSessionEmail: nothing,
          tellMessage: nothing,
          tellCommunity: nothing,
          notifyAlert: nothing,
          vatFor: () => null,
        },
        { id },
      ),
    ).rejects.toThrow();
    expect(await db.webhook_events.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'failed',
      attempts: 1,
    });
  });
});

describe('E-Mail zu einer Massnahme', () => {
  const act = (data: object) =>
    db.moderation_actions.create({
      data: {
        creator_id: creatorId,
        target_type: 'creator',
        target_id: creatorId,
        action: 'suspend_account',
        reason: 'Verkauft <gefälschte> Tickets',
        created_by: userId,
        ...data,
      },
    });
  const run = (id: string, supportEmail?: string) =>
    sendModerationEmail(
      {
        db,
        webOrigin: 'https://aera.example',
        supportEmail,
        sendMail: async (mail) => `m${sent.push(mail)}-${randomUUID()}`,
      },
      { id },
    );

  it('nennt Inhalt und Begründung und geht nur einmal hinaus', async () => {
    const { id } = await act({});
    expect(await run(id, 'hilfe@example.com')).toBe('sent');
    expect(await run(id)).toBe('obsolete');
    const mail = sent.at(-1)!;
    expect(mail).toMatchObject({ to: 'lea@example.com', subject: 'Deine Seite ist gesperrt' });
    expect(mail.text).toContain('«Lea <3»');
    expect(mail.text).toContain('Begründung: Verkauft <gefälschte> Tickets');
    expect(mail.text).toContain('hilfe@example.com');
    expect(mail.html).not.toContain('<gefälschte>');
  });

  it('meldet auch das Aufheben, und bei einem Kommentar dessen Autor', async () => {
    const { id: author } = await db.users.create({ data: { email: 'fan@example.com', locale: 'en' } });
    const post = await db.posts.create({
      data: { creator_id: creatorId, type: 'text', title: 'Tour', slug: 'tour' },
    });
    const comment = await db.comments.create({
      data: { creator_id: creatorId, post_id: post.id, user_id: author, body: 'Hm' },
    });
    const target = { target_type: 'comment', target_id: comment.id };
    const { id } = await act({ ...target, action: 'block_content' });
    const lift = await act({ ...target, action: 'lift', lifts_action_id: id });
    expect(await run(lift.id)).toBe('sent');
    expect(sent.at(-1)).toMatchObject({ to: 'fan@example.com', subject: 'Your comment is available again' });
  });
});

describe('Nachricht zur Sichtung', () => {
  const decide = (review_status: string, review_reason: string | null = null) =>
    db.creators.update({
      where: { id: creatorId },
      data: { review_status, review_reason, review_notified_at: null },
    });
  const run = () =>
    sendReviewEmail(
      {
        db,
        webOrigin: 'https://aera.example',
        sendMail: async (mail) => `m${sent.push(mail)}-${randomUUID()}`,
      },
      { id: creatorId },
    );

  it('nennt bei einer Ablehnung den Grund und den nächsten Schritt, je Entscheid einmal', async () => {
    await decide('rejected', 'Das Titelbild gehört jemand anderem');
    expect(await run()).toBe('sent');
    expect(await run()).toBe('obsolete');
    const mail = sent.at(-1)!;
    expect(mail).toMatchObject({ to: 'lea@example.com', subject: 'Deine Seite ist noch nicht freigegeben' });
    expect(mail.text).toContain('Begründung: Das Titelbild gehört jemand anderem');
    expect(mail.text).toContain('https://aera.example/seite?aufgabe=payout_account');
    await decide('approved');
    expect(await run()).toBe('sent');
    expect(sent.at(-1)!.subject).toBe('Deine Seite ist freigegeben');
  });

  it('schweigt, wenn die Seite schon wieder zur Sichtung ansteht', async () => {
    await decide('pending');
    expect(await run()).toBe('obsolete');
  });
});
