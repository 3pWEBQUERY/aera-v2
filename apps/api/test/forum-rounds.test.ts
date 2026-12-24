import { randomUUID } from 'node:crypto';
import { refundQuestions } from '@aera/db/forum';
import { bookPayment, completeOrder, recordPayment } from '@aera/db/purchases';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { creator, fan, type Client } from './fans';
import { createFakeBilling, createHarness, type Harness } from './harness';

let h: Harness;
const { billing } = createFakeBilling();
beforeAll(async () => {
  h = await createHarness({ billing });
}, 60_000);
afterAll(() => h?.close());

const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const text = (value: string) => [{ kind: 'paragraph', content: { text: value } }];
const fail = (err: unknown) => {
  throw err;
};

async function call(
  client: Client | null,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: object,
) {
  const headers = path === '/checkout' ? { 'idempotency-key': randomUUID() } : undefined;
  const response = await (client ?? h.browser()).request(method, `/v1${path}`, body, headers);
  return { status: response.statusCode, json: response.body ? response.json() : null };
}
async function ok(...args: Parameters<typeof call>) {
  const { status, json } = await call(...args);
  expect(status, JSON.stringify(json)).toBeLessThan(300);
  return json;
}
const codeOf = async (...args: Parameters<typeof call>) => {
  const { status, json } = await call(...args);
  return `${status} ${json?.errors?.[0]?.code ?? json?.code}`;
};

/** Creator mit Auszahlung und einem Forum, in dem alle mit Konto antworten dürfen. */
async function setup() {
  const c = await creator(h);
  await h.db.payout_accounts.create({
    data: {
      creator_id: c.id,
      stripe_account_id: `acct_${c.id}`,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  const forum = await ok(c, 'POST', '/forums', {
    name: 'Allgemein',
    access: ['read', 'thread', 'comment'].map((action) => ({ action, kind: 'public' })),
    auto: { links: 'allowed', seconds_between: 0 },
  });
  return { c, forum };
}
type Owner = Awaited<ReturnType<typeof setup>>['c'];
const PRICES = [{ currency: 'CHF', amount_minor: 1500 }];
const open = (c: Client, forum: { id: string }, round: object = {}) =>
  ok(c, 'POST', `/forums/${forum.id}/threads`, {
    type: 'questions',
    title: 'Fragt mich alles',
    blocks: text('Eine Woche lang.'),
    round: { ends_at: at(7), prices: PRICES, ...round },
  });
const buy = (c: Owner, thread: { id: string }, value: string, more: object = {}) => ({
  creator_id: c.id,
  item: { kind: 'question', id: thread.id, blocks: text(value), ...more },
  currency: 'CHF',
  age_confirmed: true,
  withdrawal_waiver: true,
});
/** Was der Worker nach der Zahlung festhält. */
const pay = (orderId: string) =>
  h.db.$transaction(async (tx) => {
    const order = (await completeOrder(tx, orderId, new Date()))!;
    const payment = await recordPayment(tx, {
      creatorId: order.creator_id,
      userId: order.user_id,
      for: { orderId },
      method: 'card',
      currency: 'CHF',
      gross: Number(order.total_minor),
      tax: 0,
      chargeId: `ch_${orderId}`,
      paidAt: new Date(),
    });
    await bookPayment(tx, payment.id, { processingFee: 73, settlementCurrency: 'CHF', settlementRate: 1 });
    return payment;
  });
async function paid(c: Owner, client: Client, thread: { id: string }, value: string) {
  const { order_id, checkout_token } = await ok(client, 'POST', '/checkout', buy(c, thread, value));
  const payment = await pay(order_id);
  const row = await h.db.forum_paid_questions.findUniqueOrThrow({ where: { order_id } });
  const transfer = () => h.db.transfers.findFirstOrThrow({ where: { payment_id: payment.id } });
  const read = () => h.db.forum_paid_questions.findUniqueOrThrow({ where: { order_id } });
  return { order_id, token: checkout_token, id: row.comment_id!, payment, transfer, read };
}
const ask = (client: Client, thread: { id: string }, value: string, parent_id?: string) =>
  ok(client, 'POST', `/threads/${thread.id}/comments`, { blocks: text(value), parent_id });
const words = (list: { items: { blocks: { content: { text: string } }[] }[] }) =>
  list.items.map((item) => item.blocks[0]?.content.text);

describe('Fragerunde (FO-18)', () => {
  it('eröffnet nur der Creator, und nur mit gültigem Zeitraum', async () => {
    const { c, forum } = await setup();
    const lea = await fan(h, 'Lea');
    const body = { type: 'questions', title: 'Frag mich', round: { ends_at: at(2) } };
    const path = `/forums/${forum.id}/threads`;
    expect(await codeOf(lea, 'POST', path, body)).toBe('403 forbidden');
    const wrong = (round: object) => codeOf(c, 'POST', path, { ...body, round });
    expect(await wrong({ ends_at: at(-1) })).toBe('422 in_past');
    expect(await wrong({ starts_at: at(-3), ends_at: at(1) })).toBe('422 in_past');
    expect(await wrong({ starts_at: at(3), ends_at: at(2) })).toBe('422 before_start');
    expect(await wrong({ ends_at: at(15) })).toBe('422 too_long');

    const thread = await open(c, forum);
    expect(thread.round).toMatchObject({
      state: 'open',
      prices: PRICES,
      question_count: 0,
      paid_open_count: 0,
    });
    const seen = await ok(lea, 'GET', `/creators/${c.handle}/forums/${forum.slug}/threads/${thread.slug}`);
    expect(seen.thread.round).toMatchObject({ prices: PRICES, paid_open_count: null });

    await h.db.payout_accounts.deleteMany({ where: { creator_id: c.id } });
    expect(await wrong({ ends_at: at(2), prices: PRICES })).toBe('409 payout_missing');
    await ok(c, 'POST', path, body);
  });

  it('nimmt Fragen nur an, solange sie läuft', async () => {
    const { c, forum } = await setup();
    const lea = await fan(h, 'Lea');
    const later = await open(c, forum, { starts_at: at(1) });
    expect(later.round.state).toBe('upcoming');
    const send = (thread: { id: string }) =>
      codeOf(lea, 'POST', `/threads/${thread.id}/comments`, { blocks: text('Warum?') });
    expect(await send(later)).toBe('409 round_not_open');
    expect(await codeOf(lea, 'POST', '/checkout/quote', buy(c, later, 'Warum?'))).toBe('409 round_not_open');

    const thread = await open(c, forum);
    const question = await ask(lea, thread, 'Wie lange schneidest du?');
    expect(question.question).toEqual({ answered: false, paid: false, sale: null });
    expect(await codeOf(c, 'POST', `/threads/${thread.id}/comments`, { blocks: text('Hallo') })).toBe(
      '409 answer_below',
    );
    await h.db.forum_question_rounds.update({
      where: { thread_id: thread.id },
      data: { starts_at: new Date(at(-2)), ends_at: new Date(at(-1)) },
    });
    expect(await send(thread)).toBe('409 round_closed');
    expect(await codeOf(lea, 'POST', '/checkout', buy(c, thread, 'Warum?'))).toBe('409 round_closed');
    // Antworten gehen auch danach.
    await ask(c, thread, 'Etwa vier Stunden.', question.id);
    const list = await ok(lea, 'GET', `/threads/${thread.id}/comments`);
    expect(list.items[0].question.answered).toBe(true);
    expect(list.items[1].question).toBeNull();

    const third = await open(c, forum);
    await ok(c, 'PATCH', `/threads/${third.id}`, { closed: true });
    expect(await codeOf(lea, 'POST', '/checkout', buy(c, third, 'Warum?'))).toBe('409 round_closed');
  });

  it('verkauft Fragen nur an Angemeldete, die hier schreiben dürfen', async () => {
    const { c, forum } = await setup();
    const thread = await open(c, forum);
    const lea = await fan(h, 'Lea');
    const quote = await ok(lea, 'POST', '/checkout/quote', buy(c, thread, 'Warum?'));
    expect(quote).toMatchObject({ item_label: 'Frage an Mira Vale', total: { amount_minor: 1500 } });
    expect((await call(null, 'POST', '/checkout', buy(c, thread, 'Warum?'))).status).toBe(401);
    expect(await codeOf(c, 'POST', '/checkout', buy(c, thread, 'Warum?'))).toBe('409 own_page');
    expect(await codeOf(lea, 'POST', '/checkout', { ...buy(c, thread, 'Warum?'), currency: 'EUR' })).toBe(
      '409 not_for_sale',
    );

    await h.db.word_filters.create({ data: { creator_id: c.id, word: 'doof', action: 'block' } });
    expect(await codeOf(lea, 'POST', '/checkout/quote', buy(c, thread, 'Bist du doof?'))).toBe(
      '422 word_blocked',
    );
    const nameless = await fan(h, 'Tom');
    await h.db.users.update({ where: { id: nameless.user.id }, data: { display_name: null } });
    expect(await codeOf(nameless, 'POST', '/checkout', buy(c, thread, 'Warum?'))).toBe('422 missing');
    await ok(nameless, 'POST', '/checkout', buy(c, thread, 'Warum?', { author_name: 'Tom' }));

    await h.db.community_bans.create({
      data: { creator_id: c.id, user_id: lea.user.id, kind: 'mute', reason: 'x', created_by: c.user.id },
    });
    expect(await codeOf(lea, 'POST', '/checkout', buy(c, thread, 'Warum?'))).toBe('403 muted');
    await h.db.users.update({ where: { id: c.user.id }, data: { birth_date: new Date(at(-17 * 365)) } });
    expect(await codeOf(nameless, 'POST', '/checkout', buy(c, thread, 'Warum?'))).toBe('409 not_for_sale');
  });

  it('zeigt bezahlte Fragen erst nach der Zahlung und immer oben', async () => {
    const { c, forum } = await setup();
    const thread = await open(c, forum);
    const [lea, tom] = [await fan(h, 'Lea'), await fan(h, 'Tom')];
    const free = [];
    for (const value of ['Eins', 'Zwei', 'Drei']) free.push(await ask(tom, thread, value));
    await ok(lea, 'PUT', '/votes', { comment_id: free[1].id, value: 1 });
    const path = `/threads/${thread.id}/comments`;
    const { order_id } = await ok(lea, 'POST', '/checkout', buy(c, thread, 'Bezahlt A'));
    expect((await ok(c, 'GET', path)).items).toHaveLength(3);
    await pay(order_id);
    const second = await paid(c, lea, thread, 'Bezahlt B');

    const pages = async (query: string) => {
      const all: string[] = [];
      for (let cursor: string | null = ''; cursor !== null;) {
        const list = await ok(tom, 'GET', `${path}?limit=2&${query}${cursor && `&cursor=${cursor}`}`);
        all.push(...(words(list) as string[]));
        cursor = list.next_cursor;
      }
      return all;
    };
    expect(await pages('sort=best')).toEqual(['Bezahlt A', 'Bezahlt B', 'Zwei', 'Eins', 'Drei']);
    expect(await pages('sort=new')).toEqual(['Bezahlt B', 'Bezahlt A', 'Drei', 'Zwei', 'Eins']);
    expect(await pages('sort=old')).toEqual(['Bezahlt A', 'Bezahlt B', 'Eins', 'Zwei', 'Drei']);

    // Betrag und Frist sehen nur die beiden Beteiligten.
    const first = async (client: Client) => (await ok(client, 'GET', path)).items[0].question;
    expect(await first(tom)).toEqual({ answered: false, paid: true, sale: null });
    const due = (await second.read()).answer_due_at!.toISOString();
    const sale = { status: 'open', amount: PRICES[0], answer_due_at: due };
    expect((await first(lea)).sale).toMatchObject(sale);
    expect((await first(c)).sale).toMatchObject(sale);
    // Drei Tage nach dem Ende der Runde.
    expect(new Date(due).getTime()).toBe(new Date(thread.round.ends_at).getTime() + 3 * DAY);

    const { items } = await ok(c, 'GET', '/community-notices');
    expect(items.filter((n: { kind: string }) => n.kind === 'question')).toHaveLength(2);
    expect((await ok(c, 'GET', '/studio/home')).tasks).toContainEqual(
      expect.objectContaining({
        kind: 'question_due',
        title: '2 bezahlte Fragen beantworten',
        target_path: `/c/${c.handle}/forum/${forum.slug}/${thread.slug}?fragen=offen`,
      }),
    );
    expect((await ok(c, 'GET', '/studio/activity?limit=1')).items).toMatchObject([
      { kind: 'question', fan_name: 'Lea', amount: { amount_minor: 1500 } },
    ]);
    expect(await ok(lea, 'GET', `/checkout/${second.token}`)).toMatchObject({
      status: 'paid',
      kind: 'question',
      target_path: `/c/${c.handle}/forum/${forum.slug}/${thread.slug}?ast=${second.id}`,
    });

    await ask(c, thread, 'Gern!', second.id);
    expect(await pages('questions=answered')).toEqual(['Bezahlt B', 'Gern!']);
    expect(await pages('questions=open')).not.toContain('Bezahlt B');
  });

  it('gibt das Geld mit der ersten Antwort frei', async () => {
    const { c, forum } = await setup();
    const thread = await open(c, forum);
    const [lea, tom] = [await fan(h, 'Lea'), await fan(h, 'Tom')];
    const question = await paid(c, lea, thread, 'Warum?');
    expect((await question.transfer()).status).toBe('awaiting_delivery');
    await ask(tom, thread, 'Das wüsste ich auch gern', question.id);
    expect((await question.read()).status).toBe('open');
    const answer = await ask(c, thread, 'Darum.', question.id);
    expect(await question.read()).toMatchObject({ status: 'answered', answer_comment_id: answer.id });
    expect((await question.transfer()).status).toBe('scheduled');
    expect((await ok(lea, 'GET', '/community-notices')).items[0]).toMatchObject({ kind: 'reply' });

    // Wofür bezahlt wurde, bleibt stehen.
    expect(await codeOf(c, 'DELETE', `/forum-comments/${answer.id}`)).toBe('409 question_answered');
    expect(await codeOf(c, 'DELETE', `/threads/${thread.id}`)).toBe('409 question_answered');
    await ok(c, 'PATCH', `/forum-comments/${answer.id}`, { blocks: text('Darum, genauer.') });
    await h.db.forum_paid_questions.updateMany({
      where: { order_id: question.order_id },
      data: { answer_due_at: new Date(at(-1)) },
    });
    expect(await refundQuestions(h.db, fail)).toEqual([]);
  });

  it('erstattet, was ohne Antwort bleibt oder verschwindet', async () => {
    const { c, forum } = await setup();
    const thread = await open(c, forum);
    const lea = await fan(h, 'Lea');
    const late = await paid(c, lea, thread, 'Zu spät');
    const withdrawn = await paid(c, lea, thread, 'Zurückgezogen');
    const waiting = await paid(c, lea, thread, 'Wartet noch');
    expect(await refundQuestions(h.db, fail)).toEqual([]);
    await h.db.forum_paid_questions.update({
      where: { order_id: late.order_id },
      data: { answer_due_at: new Date(at(-1)) },
    });
    await call(lea, 'DELETE', `/forum-comments/${withdrawn.id}`);
    expect((await refundQuestions(h.db, fail)).sort()).toEqual([late.order_id, withdrawn.order_id].sort());
    const reason = async ({ payment }: typeof late) =>
      (await h.db.refunds.findFirstOrThrow({ where: { payment_id: payment.id } })).reason;
    expect(await reason(late)).toBe('question_unanswered');
    expect(await reason(withdrawn)).toBe('question_removed');
    const list = await ok(lea, 'GET', `/threads/${thread.id}/comments`);
    expect(words(list)).toEqual(['Wartet noch', 'Zu spät']);
    expect(list.items[1].question).toMatchObject({ paid: false, sale: { status: 'refunded' } });

    // Kommt die Antwort doch noch, ändert sie am Geld nichts mehr.
    await ask(c, thread, 'Entschuldige', late.id);
    expect((await late.read()).status).toBe('refunded');
    expect((await late.transfer()).status).toBe('awaiting_delivery');

    await ok(c, 'DELETE', `/threads/${thread.id}`);
    expect(await refundQuestions(h.db, fail)).toEqual([waiting.order_id]);
  });

  it('lässt eine Frage auf die Freigabe warten, wenn eine Regel es verlangt', async () => {
    const { c, forum } = await setup();
    await h.db.word_filters.create({ data: { creator_id: c.id, word: 'Steuern', action: 'hold' } });
    const thread = await open(c, forum);
    const [lea, tom] = [await fan(h, 'Lea'), await fan(h, 'Tom')];
    const question = await paid(c, lea, thread, 'Wie machst du deine Steuern?');
    const path = `/threads/${thread.id}/comments`;
    expect((await ok(tom, 'GET', path)).items).toEqual([]);
    expect((await ok(lea, 'GET', path)).items[0].status).toBe('pending');
    const questions = async () =>
      (await ok(c, 'GET', '/community-notices')).items.filter((n: { kind: string }) => n.kind === 'question');
    expect(await questions()).toEqual([]);
    await ok(c, 'POST', `/creators/${c.handle}/moderation/decisions`, {
      action: 'approve',
      comment_ids: [question.id],
    });
    expect(await questions()).toHaveLength(1);
    expect((await ok(tom, 'GET', path)).items[0].question.paid).toBe(true);
  });
});

describe('Wiki-Seite (FO-19)', () => {
  it('pflegen Creator und Moderation, lesen alle mit Zugang', async () => {
    const { c, forum } = await setup();
    const [lea, mo] = [await fan(h, 'Lea'), await fan(h, 'Mo')];
    await h.db.forum_moderators.create({ data: { creator_id: c.id, user_id: mo.user.id } });
    const page = `/creators/${c.handle}/forums/${forum.slug}/wiki`;
    const path = `/forums/${forum.id}/wiki`;
    expect(await ok(lea, 'GET', page)).toMatchObject({ wiki: null, forum: { has_wiki: false } });
    expect(await codeOf(lea, 'PUT', path, { blocks: text('Hallo'), revision: 0 })).toBe('403 forbidden');
    expect((await call(null, 'PUT', path, { blocks: [], revision: 0 })).status).toBe(401);
    expect(await ok(c, 'PUT', path, { blocks: text('Erste Fassung'), revision: 0 })).toMatchObject({
      revision: 1,
      updated_by: 'Mira Vale',
    });
    await ok(mo, 'PUT', path, { blocks: text('Zweite Fassung'), revision: 1 });
    // Wer auf einem alten Stand schreibt, überschreibt nichts.
    for (const revision of [0, 1])
      expect(await codeOf(c, 'PUT', path, { blocks: text('Alt'), revision })).toBe('409 wiki_changed');
    expect(await ok(null, 'GET', page)).toMatchObject({
      wiki: { blocks: text('Zweite Fassung'), revision: 2, updated_by: 'Mo' },
      forum: { has_wiki: true },
    });
    const { items } = await ok(mo, 'GET', `${path}/revisions`);
    expect(items.map((r: { revision: number; author: string }) => [r.revision, r.author])).toEqual([
      [2, 'Mo'],
      [1, 'Mira Vale'],
    ]);
    expect((await ok(c, 'GET', `${path}/revisions/1`)).blocks).toEqual(text('Erste Fassung'));
    expect((await call(c, 'GET', `${path}/revisions/9`)).status).toBe(404);
    expect((await call(lea, 'GET', `${path}/revisions`)).status).toBe(403);

    await ok(c, 'PUT', path, { blocks: [], revision: 2 });
    expect((await ok(lea, 'GET', page)).forum.has_wiki).toBe(false);

    const tier = await h.db.tiers.create({ data: { creator_id: c.id, name: 'Kreis', rank: 1 } });
    await ok(c, 'PUT', path, { blocks: text('Geheim'), revision: 3 });
    await ok(c, 'PATCH', `/forums/${forum.id}`, {
      access: ['read', 'thread', 'comment'].map((action) => ({ action, kind: 'tier', tier_id: tier.id })),
    });
    expect(await ok(lea, 'GET', page)).toMatchObject({
      wiki: null,
      forum: { can_read: false, has_wiki: false },
    });
  });

  it('behält die letzten 50 Fassungen', async () => {
    const { c, forum } = await setup();
    await ok(c, 'PUT', `/forums/${forum.id}/wiki`, { blocks: text('1'), revision: 0 });
    await h.db.forum_wiki_pages.update({ where: { forum_id: forum.id }, data: { revision: 60 } });
    await ok(c, 'PUT', `/forums/${forum.id}/wiki`, { blocks: text('61'), revision: 60 });
    const { items } = await ok(c, 'GET', `/forums/${forum.id}/wiki/revisions`);
    expect(items).toHaveLength(1);
  });
});

describe('Auswertung (FO-20)', () => {
  it('zählt Aktive, Themen und Antwortzeit', async () => {
    const { c, forum } = await setup();
    const [lea, tom] = [await fan(h, 'Lea'), await fan(h, 'Tom')];
    const post = (client: Client, title: string) =>
      ok(client, 'POST', `/forums/${forum.id}/threads`, { type: 'text', title });
    const [one, two] = [await post(lea, 'Eins'), await post(lea, 'Zwei')];
    await post(c, 'Vom Creator');
    const answer = await ask(c, one, 'Antwort');
    await ok(tom, 'PUT', '/votes', { thread_id: two.id, value: 1 });
    const round = await open(c, forum);
    const question = await ask(tom, round, 'Frage');
    const reply = await ask(c, round, 'Antwort', question.id);
    const shift = (id: string, hours: number) =>
      h.db.forum_comments.update({
        where: { id },
        data: { created_at: new Date(Date.now() + hours * 3600_000) },
      });
    await shift(answer.id, 2);
    await shift(reply.id, 4);
    const day = (days: number) => at(days).slice(0, 10);
    const path = `/analytics/forums?from=${day(-29)}&to=${day(1)}`;
    const stats = await ok(c, 'GET', path);
    expect(stats).toMatchObject({
      active_members: 2,
      new_threads: 4,
      replies: 3,
      asked: 3,
      answered_bps: 6667,
      retention: null,
      forums: [{ id: forum.id, active_members: 2, new_threads: 4, replies: 3 }],
    });
    expect(Math.round(stats.answer_seconds / 3600)).toBe(3);
    expect(stats.series.length).toBeGreaterThan(0);
    expect(await ok(c, 'GET', `${path}&forum_id=${forum.id}`)).toMatchObject({ active_members: 2 });
    const other = await setup();
    expect((await call(c, 'GET', `${path}&forum_id=${other.forum.id}`)).status).toBe(404);
    expect(await ok(other.c, 'GET', path)).toMatchObject({ active_members: 0, answer_seconds: null });
  });

  it('vergleicht, wie viele Aktive und wie viele andere Mitglied bleiben', async () => {
    const { c, forum } = await setup();
    const thread = await ok(c, 'POST', `/forums/${forum.id}/threads`, { type: 'text', title: 'Hallo' });
    const tier = await h.db.tiers.create({ data: { creator_id: c.id, name: 'Kreis', rank: 1 } });
    const price = await h.db.prices.create({
      data: {
        creator_id: c.id,
        tier_id: tier.id,
        currency: 'CHF',
        amount_minor: 900,
        billing_interval: 'month',
      },
    });
    /** Mitglied seit 90 Tagen; geht vor 5 Tagen, wenn es nicht bleibt. */
    const member = async (active: boolean, stays: boolean) => {
      const { id } = await h.db.users.create({ data: { email: `${randomUUID()}@example.com` } });
      const { id: subscription_id } = await h.db.subscriptions.create({
        data: {
          creator_id: c.id,
          user_id: id,
          tier_id: tier.id,
          price_id: price.id,
          currency: 'CHF',
          stripe_subscription_id: `sub_${id}`,
          status: stays ? 'active' : 'canceled',
        },
      });
      const event = { creator_id: c.id, subscription_id, mrr_delta_minor: 0 };
      await h.db.subscription_events.create({
        data: { ...event, type: 'started', occurred_at: new Date(at(-90)) },
      });
      if (!stays)
        await h.db.subscription_events.create({
          data: { ...event, type: 'canceled', occurred_at: new Date(at(-5)) },
        });
      if (active)
        await h.db.forum_votes.create({
          data: {
            creator_id: c.id,
            user_id: id,
            thread_id: thread.id,
            value: 1,
            created_at: new Date(at(-40)),
          },
        });
    };
    for (let i = 0; i < 5; i++) await member(true, i > 0);
    for (let i = 0; i < 4; i++) await member(false, i > 1);
    const path = `/analytics/forums?from=${at(-29).slice(0, 10)}&to=${at(0).slice(0, 10)}`;
    expect((await ok(c, 'GET', path)).retention).toBeNull();
    await member(false, false);
    expect((await ok(c, 'GET', path)).retention).toEqual({
      active: { members: 5, stayed_bps: 8000 },
      others: { members: 5, stayed_bps: 4000 },
    });
  });
});
