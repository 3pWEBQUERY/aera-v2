import { applyRefund } from '@aera/db/refunds';
import { anonymizeAccount, deletionWaits, pageNeededUntil } from '@aera/db/deletion';
import { alignAccess, syncSubscription } from '@aera/db/purchases';
import { randomUUID } from 'node:crypto';
import { completeOrder, recordPayment, abandonCheckout } from '@aera/db/purchases';
import { pendingFootball } from '@aera/db/football';
import { beforeAll, afterAll, expect, it } from 'vitest';
import { season } from '../../../packages/core/test/fm-fixture';
import { creator, fan } from './fans';
import { createHarness, createFakeBilling, type Harness } from './harness';
let h: Harness;
beforeAll(async () => {
  h = await createHarness({ billing: createFakeBilling().billing });
}, 60000);
afterAll(() => h?.close());
it('trennt Import, Veröffentlichung, Lesestand, private Daten und OBS', async () => {
  const c = await creator(h),
    other = await creator(h),
    lea = await fan(h),
    guest = h.browser();
  const edit = (x: object) => c.request('POST', '/v1/fm/studio', x);
  const input = { title: 'Am Fluss', slug: 'am-fluss' };
  expect((await edit({ op: 'enable', enabled: true })).statusCode).toBe(200);
  const book = (await edit({ op: 'book', input })).json().id;
  expect(book).toBeTruthy();
  const url = '/v1/fm/read?handle=' + c.handle + '&slug=am-fluss';
  const ingest = (episode: number, packet: object = season(episode)) =>
    edit({ op: 'import', book, episode, confirm: true, packet });
  expect((await ingest(8, { ...season(), pa: 3 })).statusCode).toBe(422);
  const s = (await ingest(8)).json();
  expect(s.id).toBeTruthy();
  expect((await ingest(8)).json()).toEqual({ ...s, duplicate: true });
  expect((await guest.request('GET', url)).statusCode).toBe(404);
  await other.request('POST', '/v1/fm/studio', { op: 'enable', enabled: true });
  expect(
    (await other.request('POST', '/v1/fm/studio', { op: 'release', book, stand: s.id })).statusCode,
  ).toBe(404);
  expect(
    (
      await edit({
        op: 'edit',
        stand: s.id,
        book,
        episode: 8,
        input: { headline: 'Debüt', paper: 'Reportage' },
      })
    ).statusCode,
  ).toBe(200);
  expect((await edit({ op: 'release', book, stand: s.id })).statusCode).toBe(200);
  const view = await guest.request('GET', url);
  expect(view.json().frames[0].data.players[1].name).toBe('Nico Blum');
  expect(view.body).not.toContain('wage"');
  expect(view.body).not.toContain('123456');
  expect((await lea.request('POST', '/v1/fm/fan', { op: 'progress', book, episode: 8 })).statusCode).toBe(
    200,
  );
  const t = (await ingest(21)).json();
  await edit({ op: 'release', book, stand: t.id });
  expect((await lea.request('GET', url)).body).not.toContain('Winterrekord');
  expect((await lea.request('GET', url + '&q=Winterrekord')).json().archive).toEqual([]);
  expect(
    (await guest.request('GET', url + '&q=Winterrekord'))
      .json()
      .archive.map((item: { episode: number }) => item.episode),
  ).toEqual([21]);
  expect((await guest.request('GET', url + '&q=123456')).json().archive).toEqual([]);
  expect((await lea.request('GET', url + '&stand=' + t.id)).statusCode).toBe(404);
  expect((await lea.request('GET', url.replace('read', 'pdf') + '&stand=' + t.id)).statusCode).toBe(404);
  expect((await guest.request('GET', url)).body).toContain('Winterrekord');
  expect(
    (await guest.request('GET', url.replace('read', 'pdf') + '&stand=' + s.id)).rawPayload
      .subarray(0, 4)
      .toString(),
  ).toBe('%PDF');
  expect((await ingest(22, season(22, 'other'))).statusCode).toBe(409);
  await lea.request('POST', '/v1/fm/fan', { op: 'personal', packet: season() });
  expect((await other.request('GET', '/v1/fm/library')).json().personal).toBeNull();
  const token = (await edit({ op: 'overlay', action: 'rotate' })).json().token;
  const signal = {
    op: 'signal',
    kind: 'recap',
    stand: s.id,
    book,
    title: 'Spiel',
    text: 'Debüt',
    confirmed: true,
  };
  await edit(signal);
  await edit(signal);
  const consume = () => guest.request('POST', '/v1/fm/stream', { token });
  expect((await consume()).json().event.title).toBe('Spiel');
  expect((await consume()).json().event).toBeNull();
  await edit({ op: 'overlay', action: 'rotate' });
  expect((await consume()).statusCode).toBe(404);
  await edit({ op: 'enable', enabled: false });
  expect((await guest.request('GET', url)).statusCode).toBe(404);
}, 30000);
it('reserviert höchstens einen Platz und bindet eine Stimme an den Stichtag', async () => {
  const c = await creator(h),
    a = await fan(h),
    b = await fan(h);
  const edit = (x: object) => c.request('POST', '/v1/fm/studio', x);
  await edit({ op: 'enable', enabled: true });
  const book = (await edit({ op: 'book', input: { title: 'Jugend', slug: 'jugend' } })).json().id;
  const stand = (await edit({ op: 'import', book, episode: 1, confirm: true, packet: season() })).json().id;
  await edit({ op: 'release', book, stand });
  const deadline = new Date(Date.now() + 3600000).toISOString();
  const round = (
    await edit({
      op: 'round',
      book,
      stand,
      input: { kind: 'sponsor', title: 'Jugend', players: ['p1'], terms: '1 Saison', deadline },
    })
  ).json().id;
  const seat = { op: 'seat', book, round, player: 'p1' };
  const [x, y] = await Promise.all([a, b].map((f) => f.request('POST', '/v1/fm/fan', seat)));
  expect([x?.json().seat.status, y?.json().seat.status].sort()).toEqual(['active', 'wait']);
  const poll = (
    await edit({
      op: 'round',
      book,
      stand,
      input: { kind: 'board', title: 'Neuer Vertrag?', choices: ['Ja', 'Nein'], deadline },
    })
  ).json().id;
  const vote = { op: 'entry', book, stand, round: poll, kind: 'answer', body: { choice: 0 } };
  expect((await a.request('POST', '/v1/fm/fan', vote)).statusCode).toBe(200);
  expect((await a.request('POST', '/v1/fm/fan', vote)).statusCode).toBe(409);
  const later = await fan(h);
  expect((await later.request('POST', '/v1/fm/fan', vote)).statusCode).toBe(409);
  expect((await c.request('GET', '/v1/fm/studio')).json().entries).toEqual([]);
});
async function setup() {
  const c = await creator(h),
    edit = (x: object) => c.request('POST', '/v1/fm/studio', x);
  await edit({ op: 'enable', enabled: true });
  const book = (await edit({ op: 'book', input: { title: 'Auenpark', slug: 'auenpark' } })).json().id;
  const stand = (await edit({ op: 'import', book, episode: 8, confirm: true, packet: season() })).json().id;
  await edit({
    op: 'edit',
    book,
    stand,
    episode: 8,
    input: { headline: 'Nur im Heft', teaser: 'Öffentliche Vorschau' },
  });
  expect((await edit({ op: 'release', book, stand })).statusCode).toBe(200);
  const deadline = new Date(Date.now() + 3600000).toISOString();
  const url = '/v1/fm/read?handle=' + c.handle + '&slug=auenpark';
  return { c, edit, book, stand, url, deadline };
}
async function shop() {
  const base = await setup(),
    creator_id = base.c.id;
  await h.db.creator_features.createMany({
    data: ['memberships', 'shop'].map((feature) => ({ creator_id, feature, enabled: true })),
  });
  await h.db.payout_accounts.create({
    data: {
      creator_id,
      stripe_account_id: 'acct_' + base.c.handle,
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  const product = await h.db.products.create({
    data: { creator_id, kind: 'file', name: 'Sonderausgabe', slug: 'sonderausgabe', status: 'published' },
  });
  const tier = await h.db.tiers.create({
    data: { creator_id, name: 'Mitglied', rank: 1, status: 'published' },
  });
  await h.db.prices.create({
    data: {
      creator_id,
      product_id: product.id,
      currency: 'CHF',
      billing_interval: 'once',
      amount_minor: 900,
    },
  });
  const buy = (client: ReturnType<Harness['browser']>, email?: string, seat?: string) =>
    client.request(
      'POST',
      '/v1/checkout',
      {
        creator_id,
        currency: 'CHF',
        age_confirmed: true,
        withdrawal_waiver: true,
        email,
        item: { kind: 'product', id: product.id },
        football: { slug: 'auenpark', episode: 8, seat, stand: base.stand, section: 'paper' },
      },
      { 'idempotency-key': randomUUID() },
    );
  return { ...base, creator_id, buy, tier, product };
}
it('prüft Vorschau, Gastkauf, Übernahme und unabhängige Zugangsgründe im selben Heft', async () => {
  const { book, creator_id, edit, buy, url, tier, product, stand } = await shop();
  const guest = h.browser(),
    email = randomUUID() + '@example.com';
  expect(
    (
      await edit({
        op: 'rule',
        book,
        input: { section: 'book', audience: 'offer', tier_id: tier.id, product_id: product.id },
      })
    ).statusCode,
  ).toBe(200);
  const preview = await guest.request('GET', url);
  expect(preview.json().frames).toHaveLength(0);
  expect(preview.body).toContain('Öffentliche Vorschau');
  expect(preview.body).not.toMatch(/Nur im Heft|Nico Blum/);
  const checkout = await buy(guest, email);
  expect(checkout.statusCode, checkout.body).toBe(201);
  const order = checkout.json().order_id;
  await h.db.$transaction((tx) => completeOrder(tx, order, new Date()));
  expect(await h.db.$transaction((tx) => completeOrder(tx, order, new Date()))).toBeNull();
  expect((await guest.request('GET', url)).body).toContain('Nur im Heft');
  const member = await h.signIn(email);
  expect((await guest.request('GET', url)).body).not.toContain('Nur im Heft');
  const grant = await h.db.entitlements.create({
    data: {
      creator_id,
      user_id: member.user.id,
      resource_type: 'tier',
      resource_id: tier.id,
      source_type: 'manual',
    },
  });
  expect((await member.request('GET', url)).body).toContain('Nur im Heft');
  await h.db.entitlements.update({
    where: { id: grant.id },
    data: { revoked_at: new Date(), revoke_reason: 'ended' },
  });
  expect((await member.request('GET', url)).body).toContain('Nur im Heft');
  await h.db.entitlements.updateMany({
    where: { source_id: order },
    data: { revoked_at: new Date(), revoke_reason: 'refund' },
  });
  expect((await member.request('GET', url + '&stand=' + stand)).json().frames).toHaveLength(0);
  expect(await h.db.fm_sales.count({ where: { book_id: book, episode: 8 } })).toBe(1);
}, 30000);
it('verhindert Kauf ohne Reservierung und erstattet verspätetes Geld bei Neuvergabe einmal', async () => {
  const { book, edit, buy, stand, product, deadline, creator_id } = await shop();
  const a = await fan(h),
    b = await fan(h);
  const round = (
    await edit({
      op: 'round',
      book,
      stand,
      input: {
        kind: 'sponsor',
        title: 'Der Nachwuchs',
        players: ['p1'],
        terms: 'Eine Saison',
        product: product.id,
        deadline,
      },
    })
  ).json().id;
  expect(round).toBeTruthy();
  const seat = { op: 'seat', book, round, player: 'p1' };
  expect((await buy(a)).statusCode).toBe(409);
  const held = (await a.request('POST', '/v1/fm/fan', seat)).json().seat;
  expect(held.status).toBe('reserved');
  expect((await buy(b, undefined, held.id)).statusCode).toBe(409);
  const checkout = await buy(a, undefined, held.id);
  expect(checkout.statusCode, checkout.body).toBe(201);
  const orderId = checkout.json().order_id;
  expect((await a.request('POST', '/v1/fm/fan', { op: 'cancel', seat: held.id, book })).statusCode).toBe(200);
  await h.db.$transaction((tx) => abandonCheckout(tx, { order_id: orderId }, 'expired'));
  const next = (await b.request('POST', '/v1/fm/fan', seat)).json().seat;
  expect(next.status).toBe('reserved');
  const paidAt = new Date();
  await h.db.$transaction((tx) => completeOrder(tx, orderId, paidAt));
  const payment = await recordPayment(h.db, {
    creatorId: creator_id,
    userId: a.user.id,
    for: { orderId },
    method: 'card',
    currency: 'CHF',
    gross: 900,
    tax: 0,
    chargeId: 'ch_' + randomUUID(),
    paidAt,
  });
  await pendingFootball(h.db);
  await pendingFootball(h.db);
  expect(await h.db.refunds.count({ where: { payment_id: payment.id } })).toBe(1);
  expect(await h.db.fm_notices.count({ where: { book_id: book, kind: 'refund', user_id: a.user.id } })).toBe(
    1,
  );
  expect(await h.db.entitlements.count({ where: { source_id: orderId, revoked_at: null } })).toBe(0);
  expect((await a.request('POST', '/v1/fm/fan', seat)).json().seat.status).toBe('wait');
  expect(await h.db.fm_seats.count({ where: { round_id: round, slot: { not: null } } })).toBe(1);
}, 30000);
it('hält Tipps und Ergebnisse bis zum richtigen Stand zurück, berichtigt sie und entfernt widerrufene Zitate', async () => {
  const { book, edit, url, stand, deadline } = await setup(),
    f = await fan(h),
    g = h.browser();
  const round = (
    await edit({
      op: 'round',
      book,
      stand,
      input: {
        kind: 'scouts',
        players: ['p0', 'p1', 'p2'],
        team: '10',
        title: 'Ligaminuten',
        target: season(21).day,
        deadline,
      },
    })
  ).json().id;
  expect(round).toBeTruthy();
  const vote = {
    op: 'entry',
    kind: 'answer',
    book,
    stand,
    round,
    body: { player: 'p1', name: 'Kiebitz', consent: true, quoted: true, text: 'Sein erster Winter' },
  };
  const entry = (await f.request('POST', '/v1/fm/fan', vote)).json().id;
  expect(entry).toBeTruthy();
  expect((await g.request('GET', url)).body).not.toContain('Kiebitz');
  await h.db.fm_rounds.update({ where: { id: round }, data: { closes_at: new Date(0) } });
  expect((await edit({ op: 'moderate', book, entry, state: 'approved' })).statusCode).toBe(200);
  const end = (await edit({ op: 'import', book, episode: 21, packet: season(21), confirm: true })).json().id;
  await edit({ op: 'release', book, stand: end });
  const resolve = { op: 'resolve', book, round, stand: end, publish: true, broadcast: true, entry };
  expect((await edit({ ...resolve, publish: false })).json().result.lead).toBe(242);
  expect((await g.request('GET', url)).json().rounds[0].result).toBeNull();
  const token = (await edit({ op: 'overlay', action: 'rotate' })).json().token;
  await Promise.all([edit(resolve), edit(resolve)]);
  expect((await f.request('GET', url)).json().rounds[0].result).toBeNull();
  expect((await g.request('GET', url)).json().rounds[0].result.winners).toEqual(['p1']);
  expect((await g.request('GET', url)).json().rounds[0].ranking[0]).toMatchObject({
    name: 'Kiebitz',
    winner: true,
  });
  const card = async () => (await f.request('GET', '/v1/fm/library')).json().entries[0].card;
  expect(await card()).toBeUndefined();
  await f.request('POST', '/v1/fm/fan', { op: 'progress', book, episode: 21 });
  expect(await card()).toMatchObject({ kind: 'scouts', points: 1, stand: end });
  expect((await f.request('POST', '/v1/fm/fan', { op: 'revoke', entry })).statusCode).toBe(200);
  expect((await g.request('GET', url)).json().rounds[0].ranking).toEqual([]);
  const event = await g.request('POST', '/v1/fm/stream', { token });
  expect(event.json().event).toBeTruthy();
  expect(event.body).not.toMatch(/Kiebitz|Sein erster Winter/);
  const packet = season(21);
  packet.stats[0]!.minutes = 1700;
  const corrected = (
    await edit({
      op: 'import',
      book,
      episode: 21,
      packet,
      confirm: true,
      correct: end,
      reason: 'Zahlendreher',
    })
  ).json().id;
  const review = await edit({ op: 'review', book, stand: corrected });
  expect(review.json().changes[0]).toMatchObject({ before: { winners: ['p1'] }, after: { winners: ['p0'] } });
  expect((await g.request('GET', url)).json().rounds[0].result.winners).toEqual(['p1']);
  expect((await edit({ op: 'release', book, stand: corrected })).statusCode).toBe(409);
  expect((await edit({ op: 'release', book, stand: corrected, confirm: true })).statusCode).toBe(200);
  expect((await g.request('GET', url)).json().rounds[0].result.winners).toEqual(['p0']);
  expect(await h.db.fm_results.count({ where: { round_id: round } })).toBe(2);
  expect(await h.db.fm_stream.count({ where: { snapshot_id: end } })).toBe(1);
}, 30000);
it('widerruft Freigaben und schaltet global inklusive OBS ab, ohne Ausgaben zu löschen', async () => {
  const { signInStaff } = await import('./staff');
  const admin = await signInStaff(h, 'admin'),
    { book, stand, edit, url } = await setup(),
    f = await fan(h),
    guest = h.browser();
  const body = {
    players: season().players.map((p) => p.id),
    formation: '4-4-2',
    captain: 'p3',
    name: 'Kein öffentlicher Name',
    consent: true,
  };
  const api = (x: object) => f.request('POST', '/v1/fm/fan', x);
  const entry = (await api({ op: 'entry', kind: 'lineup', book, stand, body })).json().id;
  const share = (await api({ op: 'share', entry })).json().token;
  const link = url + '&share=' + share;
  const read = await guest.request('GET', link);
  expect(read.json().shared.players).toHaveLength(14);
  expect(read.body).not.toContain(body.name);
  await api({ op: 'revoke', entry });
  expect((await guest.request('GET', link)).statusCode).toBe(404);
  const token = (await edit({ op: 'overlay', action: 'rotate' })).json().token;
  await edit({ op: 'overlay', action: 'test' });
  const toggle = (enabled: boolean) => admin.request('PUT', '/v1/admin/feature-flags/football', { enabled });
  expect((await toggle(false)).statusCode).toBe(200);
  try {
    expect((await guest.request('GET', url)).statusCode).toBe(404);
    expect((await guest.request('GET', '/v1/fm/index')).json().enabled).toBe(false);
    expect((await api({ op: 'share', entry })).statusCode).toBe(404);
    expect((await edit({ op: 'enable', enabled: true })).statusCode).toBe(404);
  } finally {
    await toggle(true);
  }
  expect((await guest.request('POST', '/v1/fm/stream', { token })).statusCode).toBe(404);
  expect((await guest.request('GET', url)).json().frames[0].id).toBe(stand);
}, 30000);
it('bindet die Transferentscheidung an die belegte Folge und behält den ursprünglichen Vorschlag', async () => {
  const { book, stand, edit, url } = await setup(),
    f = await fan(h),
    g = h.browser();
  const entry = (
    await f.request('POST', '/v1/fm/fan', {
      op: 'entry',
      book,
      kind: 'transfer',
      stand,
      body: { player: 'p13', text: 'Winter vorschlagen', estimate: 60000 },
    })
  ).json().id;
  expect((await edit({ op: 'moderate', book, entry, state: 'approved' })).statusCode).toBe(200);
  expect((await edit({ op: 'moderate', book, entry, state: 'signed', stand })).statusCode).toBe(409);
  const end = (await edit({ op: 'import', book, episode: 21, packet: season(21), confirm: true })).json().id;
  await edit({ op: 'release', book, stand: end });
  expect(
    (await edit({ op: 'moderate', book, entry, state: 'signed', stand: end, note: 'Vertrag beim SV Hafen' }))
      .statusCode,
  ).toBe(200);
  expect((await g.request('GET', url)).json().entries[0]).toMatchObject({
    state: 'signed',
    snapshot_id: stand,
    decisions: [{ stand: end }],
  });
  const early = await f.request('GET', url);
  expect(early.json().entries[0].state).toBe('approved');
  expect(early.body).not.toContain('Vertrag beim SV Hafen');
  const mine = () => f.request('GET', '/v1/fm/library');
  expect((await mine()).body).not.toContain('Vertrag beim SV Hafen');
  await f.request('POST', '/v1/fm/fan', { op: 'progress', book, episode: 21 });
  expect((await mine()).json().entries[0].decisions).toMatchObject([
    { stand: end, note: 'Vertrag beim SV Hafen' },
  ]);
  await edit({ op: 'withdraw', stand: end, book, confirm: true });
  expect((await g.request('GET', url)).json().entries[0].decisions).toHaveLength(0);
}, 30000);
it('zeigt Teams und Quizlösungen erst nach Freigabe und vergleicht zwei Hefte nur am vereinbarten Tag', async () => {
  const one = await setup(),
    two = await setup(),
    { book, stand, edit, deadline, url } = one,
    f = await fan(h),
    g = h.browser();
  const round = (input: object) =>
    edit({ op: 'round', book, stand, input: { deadline, title: 'Spieltag', ...input } });
  const quiz = (await round({ kind: 'quiz', choices: ['Nord', 'Süd'], answer: 1 })).json().id;
  const manager = (
    await round({
      kind: 'manager',
      team: '10',
      players: ['p0', 'p1', 'p2', 'p3', 'p4', 'p5'],
      changes: 1,
      target: season(21).day,
    })
  ).json().id;
  const vote = (round: string, body: object) =>
    f.request('POST', '/v1/fm/fan', { op: 'entry', kind: 'answer', round, stand, book, body });
  expect((await vote(quiz, { choice: 1 })).statusCode).toBe(200);
  expect((await vote(quiz, { choice: 0 })).statusCode).toBe(409);
  expect((await vote(manager, { players: ['p0', 'p1', 'p2', 'p3', 'p4'], captain: 'p3' })).statusCode).toBe(
    200,
  );
  const team = {
    players: ['p0', 'p1', 'p2', 'p3', 'p5'],
    captain: 'p3',
    name: 'Flutlicht',
    consent: true,
    publishTeam: true,
  };
  expect((await vote(manager, team)).statusCode).toBe(200);
  expect((await vote(manager, { ...team, players: ['p0', 'p1', 'p2', 'p3', 'p4'] })).statusCode).toBe(409);
  const entry = (await h.db.fm_entries.findFirstOrThrow({ where: { round_id: manager } })).id;
  const fresh = await g.request('GET', url);
  expect(fresh.body).not.toContain('"answer":1');
  expect(fresh.body).not.toContain('"captain":"p3"');
  const rules = {
    title: 'Stichtag',
    day: season(21).day,
    metric: 'points',
    season: season().season,
    game: 'FM26',
    terms: 'Platzierung im Winter',
  };
  expect((await edit({ op: 'challenge', book, guest: two.book, rules })).statusCode).toBe(200);
  const challenge = await h.db.fm_challenges.findFirstOrThrow({ where: { host_id: book } });
  expect(
    (await two.edit({ op: 'respond', book: two.book, challenge: challenge.id, action: 'accepted' }))
      .statusCode,
  ).toBe(200);
  for (const owner of [one, two]) {
    const end = (
      await owner.edit({ op: 'import', book: owner.book, episode: 21, packet: season(21), confirm: true })
    ).json().id;
    await owner.edit({ op: 'release', book: owner.book, stand: end });
    if (owner === one) {
      expect((await g.request('GET', url)).json().challenges).toHaveLength(0);
      await h.db.fm_rounds.updateMany({ where: { book_id: book }, data: { closes_at: new Date(0) } });
      expect((await edit({ op: 'moderate', book, entry, state: 'approved' })).statusCode).toBe(200);
      expect((await g.request('GET', url)).body).not.toContain('Flutlicht');
      for (const id of [quiz, manager])
        expect((await edit({ op: 'resolve', book, round: id, stand: end, publish: true })).statusCode).toBe(
          200,
        );
    }
  }
  const published = (await g.request('GET', url)).json();
  expect(published.challenges[0].results).toHaveLength(2);
  expect(published.rounds.find((r: { id: string }) => r.id === quiz).result.correct).toBe(1);
  expect(published.rounds.find((r: { id: string }) => r.id === manager).result.scores).toHaveLength(6);
  expect(published.rounds.find((r: { id: string }) => r.id === manager).ranking[0]).toMatchObject({
    name: team.name,
    team: { players: team.players, captain: team.captain },
  });
  await f.request('POST', '/v1/fm/fan', { op: 'revoke', entry });
  expect((await g.request('GET', url)).body).not.toContain('Flutlicht');
  expect((await f.request('GET', url)).json().challenges).toHaveLength(0);
  await f.request('POST', '/v1/fm/fan', { op: 'progress', book, episode: 21 });
  await f.request('POST', '/v1/fm/fan', { op: 'progress', book: two.book, episode: 8 });
  expect((await f.request('GET', url)).json().challenges).toHaveLength(0);
  await f.request('POST', '/v1/fm/fan', { op: 'progress', book: two.book, episode: 21 });
  expect((await f.request('GET', url)).json().challenges).toHaveLength(1);
  await two.edit({ op: 'respond', book: two.book, challenge: challenge.id, action: 'left' });
  expect((await g.request('GET', url)).json().challenges).toHaveLength(0);
}, 30000);
it('begrenzte Zeitpässe, Wahlrecht beim Austritt und begründetes Ergebnis bei Stimmengleichheit', async () => {
  const { book, stand, edit, deadline, creator_id, tier, url } = await shop(),
    f = await fan(h),
    b = await fan(h),
    late = await fan(h);
  const grant = (user_id: string) =>
    h.db.entitlements.create({
      data: { user_id, creator_id, resource_type: 'tier', resource_id: tier.id, source_type: 'manual' },
    });
  const row = await grant(f.user.id);
  await grant(b.user.id);
  const round = (
    await edit({
      op: 'round',
      book,
      stand,
      input: {
        title: 'Bleibt er?',
        kind: 'board',
        quorum: 2,
        members: true,
        choices: ['Ja', 'Nein'],
        tie: 'repeat',
        deadline,
      },
    })
  ).json().id;
  await grant(late.user.id);
  await h.db.entitlements.update({
    where: { id: row.id },
    data: { revoked_at: new Date(), revoke_reason: 'ended' },
  });
  const vote = (client: typeof f, choice: number) =>
    client.request('POST', '/v1/fm/fan', {
      op: 'entry',
      kind: 'answer',
      book,
      stand,
      round,
      body: { choice },
    });
  expect((await vote(f, 1)).statusCode).toBe(200);
  expect((await vote(b, 0)).statusCode).toBe(200);
  expect((await vote(late, 1)).statusCode).toBe(409);
  await h.db.fm_rounds.update({ where: { id: round }, data: { closes_at: new Date(0) } });
  expect((await vote(b, 1)).statusCode).toBe(409);
  const resolve = { op: 'resolve', book, stand, round, publish: true };
  expect((await edit(resolve)).statusCode).toBe(409);
  expect((await edit({ ...resolve, outcome: 'Neue Wahl nach der Winterpause' })).json().result).toMatchObject(
    { tie: 'repeat', quorum: true, counts: [1, 1] },
  );
  const pass = await h.db.passes.create({ data: { creator_id, hours: 24, status: 'published' } });
  await edit({
    op: 'rule',
    book,
    input: { section: 'profiles', season: season().season, pass_id: pass.id, audience: 'offer' },
  });
  expect((await f.request('GET', url)).json().frames[0].data.players[0].born).toBeUndefined();
  const right = await h.db.entitlements.create({
    data: {
      user_id: f.user.id,
      creator_id,
      resource_type: 'pass',
      resource_id: pass.id,
      source_type: 'order',
      source_id: randomUUID(),
      starts_at: new Date(Date.now() - 5000),
      ends_at: new Date(Date.now() + 50000),
    },
  });
  expect((await f.request('GET', url)).json().frames[0].data.players[0].born).toBeTruthy();
  await h.db.entitlements.update({ where: { id: right.id }, data: { ends_at: new Date(Date.now() - 2000) } });
  expect((await f.request('GET', url)).json().frames[0].data.players[0].born).toBeUndefined();
}, 30000);
it('zeigt nur ausdrücklich freigegebene offene Abstimmungen live und sperrt bezahlte Wertungen', async () => {
  const { book, edit, stand, deadline } = await setup(),
    f = await fan(h),
    guest = h.browser();
  const poll = async (secret: boolean) =>
    (
      await edit({
        op: 'round',
        book,
        stand,
        input: { kind: 'board', title: 'Kapitän', choices: ['Luca', 'Nico'], deadline, secret },
      })
    ).json().id;
  const hidden = await poll(true),
    open = await poll(false);
  const emit = (id: string) =>
    edit({
      op: 'signal',
      book,
      stand,
      kind: 'board',
      title: 'Kapitän',
      text: 'Zwischenstand',
      poll: id,
      confirmed: true,
    });
  expect((await emit(hidden)).statusCode).toBe(409);
  const token = (await edit({ op: 'overlay', action: 'rotate' })).json().token;
  expect((await emit(open)).statusCode).toBe(200);
  const read = () => guest.request('POST', '/v1/fm/stream', { token });
  const initial = await read();
  expect(initial.json().live[0]).toEqual({ label: 'Luca', count: 0 });
  expect(initial.body).not.toContain(open);
  expect(
    (
      await f.request('POST', '/v1/fm/fan', {
        op: 'entry',
        kind: 'answer',
        round: open,
        stand,
        book,
        body: { choice: 0 },
      })
    ).statusCode,
  ).toBe(200);
  const update = await read();
  expect(update.json().event).toBeNull();
  expect(update.json().live[0].count).toBe(1);
  await edit({
    op: 'round',
    book,
    stand,
    input: { kind: 'quiz', title: 'Spieltag', choices: ['A', 'B'], answer: 1, deadline },
  });
  expect(
    (await edit({ op: 'rule', book, input: { section: 'community', audience: 'member' } })).statusCode,
  ).toBe(409);
}, 30000);

it('trennt Rückdatierung, Zwischenstand, Planung und neutrale Hinweise auch nach erneutem Worker-Lauf', async () => {
  const { edit, book, url, stand } = await setup();
  const f = await fan(h),
    visitor = h.browser();
  const read = () => visitor.request('GET', url);
  const post = (body: object) => f.request('POST', '/v1/fm/fan', body);
  const library = () => f.request('GET', '/v1/fm/library');
  const progress = { op: 'progress', book, episode: 8, topics: ['edition'], saved: [stand], favorite: true };
  expect((await post(progress)).statusCode).toBe(200);
  const early = season();
  early.day = '2027-07-20';
  early.matches = [];
  early.tables = [];
  early.finances = [];
  early.stats = [];
  const upload = (packet: object, episode: number) =>
    edit({ op: 'import', book, episode, confirm: true, packet });
  const old = (await upload(early, 7)).json().id;
  expect(old).toBeTruthy();
  expect((await read()).json().frames).toHaveLength(1);
  expect((await edit({ op: 'release', stand: old, book })).statusCode).toBe(200);
  const noon = season();
  noon.manager = 'Dani Schmid II';
  const middle = (await upload(noon, 8)).json().id;
  expect(
    (
      await edit({
        op: 'edit',
        book,
        stand: middle,
        episode: 8,
        input: { headline: 'Pause', intermediate: true },
      })
    ).statusCode,
  ).toBe(200);
  await edit({ op: 'release', book, stand: middle });
  expect((await read()).json().index.map((x: { episode: number }) => x.episode)).toEqual([7, 8, 8]);
  expect((await visitor.request('GET', url + '&stand=' + stand)).body).not.toContain('Dani Schmid II');
  expect(
    (await visitor.request('GET', url + '&stand=' + middle)).json().frames.at(-1).editorial.intermediate,
  ).toBe(true);
  const future = (await upload(season(21), 21)).json().id;
  await edit({ op: 'release', book, stand: future, at: new Date(Date.now() + 3600000).toISOString() });
  expect((await visitor.request('GET', url + '&stand=' + future)).statusCode).toBe(404);
  await pendingFootball(h.db);
  const before = (await library()).json();
  expect(before.books[0]).toMatchObject({ favorite: true, episode: 8, saved: [stand] });
  expect(before.notices.filter((n: { kind: string }) => n.kind === 'edition')).toHaveLength(2);
  await h.db.fm_snapshots.update({ where: { id: future }, data: { release_at: new Date() } });
  await pendingFootball(h.db);
  await pendingFootball(h.db);
  const after = await library();
  expect(after.json().notices.filter((n: { kind: string }) => n.kind === 'edition')).toHaveLength(3);
  expect(after.body).not.toContain('Winterrekord');
  expect((await f.request('GET', url)).body).not.toContain('Winterrekord');
  expect((await read()).body).toContain('Winterrekord');
  await post({ ...progress, topics: ['digest'] });
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  await h.db.fm_notices.create({
    data: { user_id: f.user.id, book_id: book, kind: 'digest', event_key: 'digest-' + tomorrow },
  });
  const digest = (await library()).json().notices[0].issues;
  expect(digest.some((i: { headline: string }) => i.headline === 'Pause')).toBe(true);
  expect(digest.some((i: { episode: number }) => i.episode === 21)).toBe(false);
  await post({ ...progress, topics: [] });
  expect((await library()).json().notices).toEqual([]);
  await edit({ op: 'withdraw', book, stand: future, confirm: true });
  expect((await visitor.request('GET', url + '&stand=' + future)).statusCode).toBe(404);
  expect((await read()).body).not.toContain('Winterrekord');
}, 30000);

it('verbindet die freigegebene Ausgabe mit ihrer eigenen Fragerunde und dem Fragen-Checkout', async () => {
  const { book, c, edit, url, creator_id } = await shop();
  const f = await fan(h, 'Lea');
  const forum = (
    await c.request('POST', '/v1/forums', {
      name: 'Tribüne',
      access: ['read', 'thread', 'comment'].map((action) => ({ action, kind: 'public' })),
      auto: { links: 'allowed', seconds_between: 0 },
    })
  ).json();
  const prices = [{ currency: 'CHF', amount_minor: 1500 }];
  const source = await c.request('POST', '/v1/forums/' + forum.id + '/threads', {
    type: 'questions',
    title: 'Fragen zur Winterpause',
    round: { ends_at: new Date(Date.now() + 86400000).toISOString(), prices },
  });
  expect(source.statusCode, source.body).toBeLessThan(300);
  const question = source.json().id;
  const stand = (await edit({ op: 'import', book, episode: 21, confirm: true, packet: season(21) })).json()
    .id;
  const change = (id: string) => edit({ op: 'edit', book, stand, episode: 21, input: { question: id } });
  expect((await change(randomUUID())).statusCode).toBe(404);
  expect((await change(question)).statusCode).toBe(200);
  expect((await edit({ op: 'release', book, stand })).statusCode).toBe(200);
  const read = (episode: number) => f.request('GET', url + '&history=community&episode=' + episode);
  expect((await read(8)).body).not.toContain(question);
  const view = (await read(21)).json();
  expect(view.question).toMatchObject({ id: question, canWrite: true, round: { prices, state: 'open' } });
  const order = await f.request(
    'POST',
    '/v1/checkout',
    {
      creator_id,
      currency: 'CHF',
      age_confirmed: true,
      withdrawal_waiver: true,
      item: {
        kind: 'question',
        id: view.question.id,
        blocks: [{ kind: 'paragraph', content: { text: 'Wer trainiert im Winter?' } }],
      },
      football: { slug: 'auenpark', episode: 21, stand, section: 'community' },
    },
    { 'idempotency-key': randomUUID() },
  );
  expect(order.statusCode, order.body).toBe(201);
  expect(await h.db.forum_paid_questions.count({ where: { order_id: order.json().order_id } })).toBe(1);
  await h.db.forum_threads.update({ where: { id: question }, data: { status: 'removed' } });
  expect((await read(21)).body).not.toContain(question);
}, 30000);

it('reserviert für einen Beitritt genau einmal und schützt die Neubesetzung vor einer Spätzahlung', async () => {
  const { creator_id, book, stand, edit, deadline, tier } = await shop();
  const first = await fan(h),
    waiting = await fan(h),
    late = await fan(h);
  const price = await h.db.prices.create({
    data: { creator_id, tier_id: tier.id, currency: 'CHF', amount_minor: 900, billing_interval: 'month' },
  });
  const input = {
    kind: 'sponsor',
    title: 'Mitglied und Pate',
    players: ['p1', 'p2'],
    terms: '30 Tage',
    days: 30,
    deadline,
    tier: tier.id,
    guaranteed: true,
  };
  const open = (spec: object) => edit({ op: 'round', book, stand, input: spec });
  expect((await open({ ...input, allocation: 'application' })).statusCode).toBe(409);
  const opened = await open(input);
  expect(opened.statusCode, opened.body).toBe(200);
  const round = opened.json().id;
  type Client = typeof first;
  const seat = async (who: Client, player: string) =>
    (await who.request('POST', '/v1/fm/fan', { op: 'seat', round, book, player })).json().seat;
  const buy = (who: Client, seat: string) =>
    who.request(
      'POST',
      '/v1/checkout',
      {
        creator_id,
        currency: 'CHF',
        age_confirmed: true,
        withdrawal_waiver: true,
        item: { kind: 'tier', id: tier.id, price_id: price.id },
        football: { slug: 'auenpark', stand, episode: 8, seat, section: 'sponsors' },
      },
      { 'idempotency-key': randomUUID() },
    );
  const activate = (id: string) =>
    h.db.$transaction((tx) =>
      syncSubscription(tx, id, {
        stripeId: 'sub_' + id,
        status: 'active',
        periodStart: new Date(),
        periodEnd: new Date(Date.now() + 86400000 * 30),
        canceledAt: null,
        endedAt: null,
        cancelAtPeriodEnd: false,
      }),
    );
  const held = await seat(first, 'p1');
  expect(held.status).toBe('reserved');
  expect((await seat(waiting, 'p1')).status).toBe('wait');
  expect((await buy(waiting, held.id)).statusCode).toBe(409);
  const order = await buy(first, held.id);
  expect(order.statusCode, order.body).toBe(201);
  const id = order.json().subscription_id;
  const read = (id: string) => h.db.fm_seats.findUniqueOrThrow({ where: { id } });
  await activate(id);
  const activated = await read(held.id);
  expect(activated).toMatchObject({ status: 'active', subscription_id: id });
  await activate(id);
  expect((await read(held.id)).until_at).toEqual(activated.until_at);
  const lost = await seat(late, 'p2');
  const old = await buy(late, lost.id);
  expect(old.statusCode, old.body).toBe(201);
  const subscriptionId = old.json().subscription_id;
  await h.db.$transaction((tx) => abandonCheckout(tx, { subscription_id: subscriptionId }, 'expired'));
  expect((await read(lost.id)).status).toBe('cancelled');
  const newHold = await seat(waiting, 'p2');
  expect(newHold.status).toBe('reserved');
  await activate(subscriptionId);
  const payment = await recordPayment(h.db, {
    creatorId: creator_id,
    userId: late.user.id,
    for: { subscriptionId },
    method: 'card',
    currency: 'CHF',
    gross: 900,
    tax: 0,
    paidAt: new Date(),
    chargeId: 'ch_' + randomUUID(),
  });
  await pendingFootball(h.db);
  await pendingFootball(h.db);
  expect(await h.db.refunds.count({ where: { payment_id: payment.id } })).toBe(1);
  expect((await read(newHold.id)).status).toBe('reserved');
  expect((await read(lost.id)).status).toBe('refund');
  expect(await h.db.entitlements.count({ where: { source_id: subscriptionId, revoked_at: null } })).toBe(0);
}, 30000);

it('plant eine Ersatzfassung, hebt sie auf und ersetzt erst nach erneuter Prüfung einmalig', async () => {
  const { book, edit, url, stand } = await setup();
  const guest = h.browser();
  const later = (
    await edit({
      op: 'edit',
      book,
      stand,
      episode: 8,
      input: { headline: 'Neue Ausgabe', paper: 'Wochenausgabe' },
    })
  ).json().id;
  const schedule = () =>
    edit({
      op: 'release',
      book,
      stand: later,
      at: new Date(Date.now() + 86400000).toISOString(),
      confirm: true,
    });
  expect((await schedule()).statusCode).toBe(200);
  expect((await guest.request('GET', url)).body).not.toContain('Neue Ausgabe');
  expect((await edit({ op: 'unschedule', book, stand: later })).statusCode).toBe(200);
  expect((await schedule()).statusCode).toBe(200);
  expect(
    (await edit({ op: 'edit', book, stand: later, episode: 8, input: { headline: 'Manipulation' } }))
      .statusCode,
  ).toBe(409);
  await h.db.fm_snapshots.update({
    where: { id: later },
    data: { scheduled_at: new Date(Date.now() - 1000) },
  });
  await h.db.$transaction((tx) => pendingFootball(tx));
  await h.db.$transaction((tx) => pendingFootball(tx));
  const { lineage } = await h.db.fm_snapshots.findUniqueOrThrow({ where: { id: stand } });
  const next = (await guest.request('GET', url + '&stand=' + lineage)).json();
  expect(next.frames).toHaveLength(1);
  expect(next.frames[0].editorial.headline).toBe('Neue Ausgabe');
  const broken = (
    await edit({ op: 'edit', book, stand: later, episode: 8, input: { headline: 'Unbestätigt' } })
  ).json().id;
  expect(
    (
      await edit({
        op: 'release',
        book,
        stand: broken,
        at: new Date(Date.now() + 86400000).toISOString(),
        confirm: true,
      })
    ).statusCode,
  ).toBe(200);
  await edit({ op: 'withdraw', book, stand: later, confirm: true });
  await h.db.fm_snapshots.update({
    where: { id: broken },
    data: { scheduled_at: new Date(Date.now() - 1000) },
  });
  await h.db.$transaction((tx) => pendingFootball(tx));
  expect(await h.db.fm_snapshots.findUnique({ where: { id: broken } })).toMatchObject({
    release_at: null,
    scheduled_at: null,
    schedule_error: 'stale',
  });
  expect((await guest.request('GET', url)).statusCode).toBe(404);
});

it('trennt Teamrollen für Entwürfe, Veröffentlichung, Moderation, Stream und Finanzdaten', async () => {
  const { book, c, stand } = await setup();
  await h.db.creator_plans.create({
    data: { creator_id: c.id, plan_code: 'pro', status: 'active', stripe_subscription_id: 'sub_' + c.handle },
  });
  const author = await fan(h);
  const entry = (
    await author.request('POST', '/v1/fm/fan', {
      op: 'entry',
      kind: 'proposal',
      book,
      stand,
      body: { text: 'Sitzung am Sonntag' },
    })
  ).json().id;
  for (const role of ['editorial', 'moderation', 'finance', 'inbox']) {
    const member = await fan(h, role);
    const { id } = (
      await c.request('POST', '/v1/team/members', { email: member.user.email, roles: [role] })
    ).json();
    expect((await member.request('POST', '/v1/me/teams/' + id + '/accept')).statusCode).toBe(204);
    await h.db.sessions.updateMany({
      where: { user_id: member.user.id },
      data: { mfa_verified_at: new Date() },
    });
    expect((await member.request('PUT', '/v1/me/workspace', { creator_id: c.id })).statusCode).toBe(200);
    const info = await member.request('GET', '/v1/fm/studio?book=' + book);
    const status = () => member.request('GET', '/v1/fm/studio?status=1');
    const post = (data: object) => member.request('POST', '/v1/fm/studio', data);
    if (role === 'inbox') {
      expect(info.statusCode).toBe(403);
      expect((await status()).statusCode).toBe(403);
      continue;
    }
    expect((await status()).json()).toEqual({ enabled: true });
    expect(info.statusCode).toBe(200);
    const view = info.json();
    expect(view.frames.length > 0).toBe(role === 'editorial');
    expect(view.entries.length > 0).toBe(role === 'moderation');
    expect(view.reports.length > 0).toBe(role === 'finance');
    for (const command of [
      { op: 'enable', enabled: false },
      { op: 'release', stand, book },
      { op: 'withdraw', stand, book, confirm: true },
      { op: 'overlay', action: 'rotate' },
    ]) {
      expect((await post(command)).statusCode).toBe(403);
    }
    expect(
      (await post({ op: 'import', book, episode: 21, confirm: true, packet: season(21) })).statusCode,
    ).toBe(role === 'editorial' ? 200 : 403);
    expect((await post({ op: 'moderate', book, entry, state: 'approved' })).statusCode).toBe(
      role === 'moderation' ? 200 : 403,
    );
    expect(
      (await post({ op: 'rule', book, input: { section: 'budget', audience: 'member' } })).statusCode,
    ).toBe(role === 'finance' ? 200 : 403);
    expect((await c.request('POST', '/v1/fm/studio', { op: 'enable', enabled: false })).statusCode).toBe(200);
    expect((await status()).json()).toEqual({ enabled: false });
    expect((await member.request('GET', '/v1/fm/studio?book=' + book)).statusCode).toBe(404);
    expect((await c.request('POST', '/v1/fm/studio', { op: 'enable', enabled: true })).statusCode).toBe(200);
  }
});

it('zählt Heftaufrufe ohne Kennung und ignoriert eigene Aufrufe sowie Suchmaschinen', async () => {
  const { book, c } = await setup();
  const guest = h.browser();
  const body = { page: 'football', book, handle: c.handle };
  expect((await guest.request('POST', '/v1/visits', body)).statusCode).toBe(204);
  await c.request('POST', '/v1/visits', body);
  await guest.request('POST', '/v1/visits', body, { 'user-agent': 'PreviewBot' });
  const info = (await c.request('GET', '/v1/fm/studio?book=' + book)).json();
  expect(info.reports[0].views).toBe(1);
});

it('druckt belegte Zitate auf mehreren Seiten und prüft Sperre und Widerruf erneut', async () => {
  const { book, stand, edit, url } = await setup(),
    f = await fan(h),
    guest = h.browser();
  const quote = (
    await f.request('POST', '/v1/fm/fan', {
      op: 'entry',
      kind: 'proposal',
      book,
      stand,
      body: { name: 'Lina', consent: true, text: 'Mehr Einsatz für die Jugend', paperConsent: true },
    })
  ).json().id;
  const paper = 'Eine Geschichte aus dem Auenpark. '.repeat(17);
  const request = {
    op: 'edit',
    book,
    stand,
    episode: 8,
    input: {
      headline: 'Die Woche',
      paper: Array.from({ length: 44 }, (_, i) => String(i + 1) + ' ' + paper).join('\n\n'),
      paperPeriod: 'month',
      paperQuotes: [quote],
    },
  };
  expect((await edit(request)).statusCode).toBe(409);
  await edit({ op: 'moderate', book, entry: quote, state: 'approved' });
  const draft = (await edit(request)).json().id;
  expect((await edit({ op: 'release', book, stand: draft, confirm: true })).statusCode).toBe(200);
  const view = async () => (await guest.request('GET', url)).json();
  expect((await view()).quotations).toMatchObject([{ text: 'Mehr Einsatz für die Jugend', name: 'Lina' }]);
  expect((await view()).frames[0].editorial.paperQuotes).toBeUndefined();
  const pdf = async () => guest.request('GET', url.replace('/read', '/pdf') + '&stand=' + draft);
  const response = await pdf();
  expect(response.statusCode).toBe(200);
  const bytes = response.rawPayload.toString('latin1');
  expect(bytes.match(/\/Type \/Page\b/g)!.length).toBeGreaterThan(3);
  expect(bytes).toContain('section=board');
  await edit({ op: 'rule', book, input: { section: 'board', audience: 'member' } });
  expect((await view()).quotations).toEqual([]);
  expect((await pdf()).rawPayload.toString('latin1')).not.toContain('section=board');
  await edit({ op: 'rule', book, input: { section: 'board', audience: 'public' } });
  expect((await view()).quotations).toHaveLength(1);
  await f.request('POST', '/v1/fm/fan', { op: 'revoke', entry: quote });
  expect((await view()).quotations).toEqual([]);
  expect((await pdf()).rawPayload.toString('latin1')).not.toContain('section=board');
}, 30000);

it('verbindet nur erlaubte Anträge und weist einer freien Empfehlung erst am Belegdatum eine Spielerakte zu', async () => {
  const { book, stand, edit, url } = await setup(),
    f = await fan(h),
    guest = h.browser();
  const add = async (text: string, kind = 'proposal') => {
    const id = (
      await f.request('POST', '/v1/fm/fan', { op: 'entry', kind, book, stand, body: { text } })
    ).json().id;
    expect((await edit({ op: 'moderate', book, entry: id, state: 'approved' })).statusCode).toBe(200);
    return id;
  };
  const a = await add('Neuer Trainingsplatz'),
    b = await add('Trainingsgelände ausbauen'),
    c = await add('Talent aus der Hafenstadt', 'transfer');
  const combine = (entry: string, target: string) =>
    edit({ op: 'moderate', book, entry, target, state: 'merged', note: 'Ähnliche Idee' });
  expect((await combine(a, a)).statusCode).toBe(409);
  expect((await combine(a, c)).statusCode).toBe(409);
  expect((await combine(a, b)).statusCode).toBe(200);
  expect((await combine(b, a)).statusCode).toBe(409);
  const read = async () => (await guest.request('GET', url)).json();
  expect(JSON.stringify((await read()).entries)).toContain('"target":"' + b + '"');
  await edit({ op: 'moderate', book, entry: b, state: 'hidden' });
  expect(JSON.stringify((await read()).entries)).not.toContain(b);
  const end = (await edit({ op: 'import', book, episode: 21, packet: season(21), confirm: true })).json().id;
  await edit({ op: 'release', book, stand: end });
  const sign = (player: string) =>
    edit({ op: 'moderate', book, entry: c, state: 'signed', stand: end, player, note: 'Belegt' });
  expect((await sign('p7')).statusCode).toBe(409);
  expect((await sign('p13')).statusCode).toBe(200);
  const transfer = (v: { entries: { id: string; body: { player?: string } }[] }) =>
    v.entries.find((x) => x.id === c)!.body.player;
  expect(transfer(await read())).toBe('p13');
  expect(transfer((await f.request('GET', url)).json())).toBeUndefined();
});

it('wartet auf bezahlte Laufzeiten und erhält nach der Schliessung nur gekaufte Ausgaben bis zum Refund', async () => {
  const { book, c, creator_id, edit, buy, url, product } = await shop();
  const buyer = await fan(h, 'Anita'),
    other = await fan(h);
  const pass = await h.db.passes.create({ data: { creator_id, hours: 24, status: 'published' } });
  expect(
    (await edit({ op: 'rule', book, input: { section: 'profiles', pass_id: pass.id, audience: 'offer' } }))
      .statusCode,
  ).toBe(200);
  const end = new Date(Date.now() + 86400000);
  const temporary = await h.db.entitlements.create({
    data: {
      user_id: buyer.user.id,
      creator_id,
      resource_type: 'pass',
      resource_id: pass.id,
      source_type: 'order',
      source_id: randomUUID(),
      ends_at: end,
    },
  });
  expect(await pageNeededUntil(h.db, c.user.id)).toEqual(end);
  expect(await deletionWaits(h.db, c.user.id)).toBe(true);
  await h.db.entitlements.update({
    where: { id: temporary.id },
    data: { revoked_at: new Date(), revoke_reason: 'refund' },
  });
  expect(await deletionWaits(h.db, c.user.id)).toBe(false);
  await edit({
    op: 'rule',
    book,
    input: { section: 'book', episode: 8, product_id: product.id, audience: 'offer' },
  });
  const second = (await edit({ op: 'import', book, episode: 21, packet: season(21), confirm: true })).json()
    .id;
  await edit({ op: 'release', book, stand: second });
  const pay = await buy(buyer);
  expect(pay.statusCode, pay.body).toBe(201);
  const order = pay.json().order_id;
  await h.db.$transaction((tx) => completeOrder(tx, order, new Date()));
  await h.db.$transaction((tx) => anonymizeAccount(tx, c.user.id), { timeout: 20000 });
  expect((await buyer.request('GET', url)).statusCode).toBe(404);
  const erased = await h.db.fm_snapshots.findUniqueOrThrow({ where: { id: second } });
  expect(erased.withdrawn_at).toBeTruthy();
  expect(erased.content).toEqual({});
  expect(erased.editorial).toEqual({});
  const library = (await buyer.request('GET', '/v1/fm/library')).json();
  expect(library.retained).toHaveLength(1);
  const copy = '/v1/fm/read?handle=' + library.retained[0].handle + '&slug=auenpark';
  const data = await buyer.request('GET', copy);
  expect(data.statusCode, data.body.slice(0, 60)).toBe(200);
  expect(data.json().frames.map((f: { episode: number }) => f.episode)).toEqual([8]);
  expect(data.json().offers).toEqual([]);
  expect(data.body).toContain('Nur im Heft');
  expect((await other.request('GET', copy)).statusCode).toBe(404);
  expect((await h.browser().request('GET', copy)).statusCode).toBe(404);
  await h.db.entitlements.updateMany({
    where: { source_id: order },
    data: { revoked_at: new Date(), revoke_reason: 'refund' },
  });
  expect((await buyer.request('GET', copy)).statusCode).toBe(404);
  expect((await buyer.request('GET', '/v1/fm/library')).json().retained).toEqual([]);
}, 30000);
it('blättert in den eigenen Karten ohne Überschneidungen oder fremde Beiträge', async () => {
  const { book, stand } = await setup(),
    f = await fan(h);
  await f.request('POST', '/v1/fm/fan', { op: 'progress', book, episode: 8 });
  await h.db.fm_entries.createMany({
    data: Array.from({ length: 305 }, (_, i) => ({
      book_id: book,
      snapshot_id: stand,
      user_id: f.user.id,
      kind: 'proposal',
      body: { text: 'Antrag ' + i },
    })),
  });
  const first = (await f.request('GET', '/v1/fm/library')).json();
  expect(first.entries).toHaveLength(300);
  const page = (await f.request('GET', '/v1/fm/library?before=' + first.before)).json();
  expect(page.entries).toHaveLength(5);
  expect(page.before).toBeUndefined();
  expect(new Set([...first.entries, ...page.entries].map((e) => e.id)).size).toBe(305);
  expect(
    (await (await fan(h)).request('GET', '/v1/fm/library?before=' + first.before)).json().entries,
  ).toEqual([]);
});

it('führt Jahresbeitritt, Pause, Wechsel, Karenz und zeitgleiche Kaufrechte durch dieselbe Freigabe', async () => {
  const { creator_id, book, stand, edit, buy, url, tier, product } = await shop(),
    f = await fan(h);
  const annual = await h.db.prices.create({
    data: { creator_id, tier_id: tier.id, currency: 'CHF', billing_interval: 'year', amount_minor: 9600 },
  });
  const next = await h.db.tiers.create({
    data: { creator_id, name: 'Ehrentribüne', rank: 2, status: 'published' },
  });
  const price = await h.db.prices.create({
    data: { creator_id, tier_id: next.id, currency: 'CHF', billing_interval: 'month', amount_minor: 1600 },
  });
  const set = async (section: string, tier_id: string, seasonName: string, product_id?: string) =>
    expect(
      (
        await edit({
          op: 'rule',
          book,
          input: { section, season: seasonName, audience: 'offer', tier_id, product_id },
        })
      ).statusCode,
    ).toBe(200);
  await set('profiles', tier.id, season().season, product.id);
  await set('profiles', next.id, season(22).season);
  const second = (await edit({ op: 'import', book, episode: 22, packet: season(22), confirm: true })).json()
    .id;
  await edit({ op: 'release', book, stand: second });
  const granted = async () =>
    (await f.request('GET', url))
      .json()
      .frames.map((x: { editorial: { sections: string[] } }) => x.editorial.sections.includes('profiles'));
  expect(await granted()).toEqual([false, false]);
  const join = await f.request(
    'POST',
    '/v1/checkout',
    {
      creator_id,
      currency: 'CHF',
      age_confirmed: true,
      withdrawal_waiver: true,
      item: { kind: 'tier', id: tier.id, price_id: annual.id },
      football: { slug: 'auenpark', stand, episode: 8, section: 'profiles' },
    },
    { 'idempotency-key': randomUUID() },
  );
  expect(join.statusCode, join.body).toBe(201);
  const id = join.json().subscription_id;
  expect(await h.db.fm_joins.findUnique({ where: { subscription_id: id } })).toMatchObject({
    book_id: book,
    episode: 8,
  });
  const now = Date.now(),
    day = 86400000;
  const sync = (priceId: string, status: 'active' | 'past_due' | 'canceled' = 'active', start = now) =>
    h.db.$transaction((tx) =>
      syncSubscription(tx, id, {
        stripeId: 'sub_' + id,
        status,
        priceId,
        periodStart: new Date(start),
        periodEnd: new Date(start + 365 * day),
        canceledAt: status === 'canceled' ? new Date() : null,
        endedAt: status === 'canceled' ? new Date() : null,
        cancelAtPeriodEnd: false,
      }),
    );
  await sync(annual.id);
  await sync(annual.id);
  expect(await granted()).toEqual([true, false]);
  await edit({
    op: 'book',
    book,
    input: { slug: 'auenpark', title: 'Auenpark', founders: true, founder_limit: 1 },
  });
  const early = async (showMembership: boolean) => {
    const reply = await f.request('POST', '/v1/fm/fan', {
      op: 'entry',
      stand,
      book,
      kind: 'proposal',
      body: { text: 'Turnier', name: 'Lea', consent: true, showMembership },
    });
    const entry = reply.json().id;
    expect((await edit({ op: 'moderate', book, entry, state: 'approved' })).statusCode).toBe(200);
    const item = (await h.browser().request('GET', url + '&history=board'))
      .json()
      .entries.find((v: { id: string }) => v.id === entry);
    expect(item.founder).toBe(true);
    expect(!!item.foundingMember).toBe(showMembership);
    expect(item.body.showMembership).toBeUndefined();
  };
  await early(false);
  await early(true);
  await f.request('POST', '/v1/fm/fan', { op: 'progress', book, episode: 22 });
  expect(await h.db.entitlements.count({ where: { source_id: id, revoked_at: null } })).toBe(1);
  const state = (status: string) =>
    h.db.$transaction(async (tx) =>
      alignAccess(
        tx,
        await tx.subscriptions.update({
          where: { id },
          data: {
            status,
            paused_at: status === 'paused' ? new Date(now) : null,
            resumes_at: status === 'paused' ? new Date(now + 30 * day) : null,
          },
        }),
      ),
    );
  await state('paused');
  await sync(annual.id);
  expect(await granted()).toEqual([false, false]);
  await state('active');
  await sync(price.id);
  expect(await granted()).toEqual([false, true]);
  await sync(price.id, 'past_due');
  expect(await granted()).toEqual([false, true]);
  await sync(price.id, 'past_due', now - 45 * day);
  expect(await granted()).toEqual([false, false]);
  await sync(price.id);
  const receipt = await buy(f);
  expect(receipt.statusCode, receipt.body).toBe(201);
  await h.db.$transaction((tx) => completeOrder(tx, receipt.json().order_id, new Date()));
  expect(await granted()).toEqual([true, true]);
  await sync(price.id, 'canceled');
  await sync(price.id, 'canceled');
  expect(await granted()).toEqual([true, false]);
}, 30000);
it('prüft das Recht auf einen Portalnamen, seine Freigabe und den Widerruf nach einem Wechsel', async () => {
  const { book, stand, edit, deadline, url } = await setup(),
    f = await fan(h),
    guest = h.browser(),
    other = await fan(h);
  const round = (
    await edit({
      op: 'round',
      book,
      stand,
      input: { kind: 'sponsor', title: 'Akademie', players: ['p1'], terms: 'Laufzeit 30 Tage', deadline },
    })
  ).json().id;
  const propose = (who: typeof f, player = 'p1') =>
    who.request('POST', '/v1/fm/fan', {
      op: 'entry',
      book,
      stand,
      kind: 'name',
      body: { player, text: 'Der Flügelblitz', name: 'Mira aus Bern', consent: true, quoted: true },
    });
  expect((await propose(other)).statusCode).toBe(409);
  await f.request('POST', '/v1/fm/fan', { op: 'seat', round, book, player: 'p1' });
  expect((await propose(f, 'p0')).statusCode).toBe(409);
  const created = await propose(f);
  expect(created.statusCode, created.body).toBe(200);
  const entry = created.json().id;
  const read = () => guest.request('GET', url + '&history=sponsors');
  expect((await read()).body).not.toContain('Flügelblitz');
  expect((await edit({ op: 'moderate', book, entry, state: 'approved' })).statusCode).toBe(200);
  const changed = season(21);
  changed.players[1]!.club = 'harbor';
  const end = (await edit({ op: 'import', book, episode: 21, confirm: true, packet: changed })).json().id;
  await edit({ op: 'release', book, stand: end });
  expect((await read()).body).toContain('Mira aus Bern');
  expect((await read()).json().frames.at(-1).data.players[1].name).toBe('Nico Blum');
  expect((await f.request('GET', url)).json().seats[0].player).toBe('p1');
  await f.request('POST', '/v1/fm/fan', { op: 'revoke', entry });
  expect((await read()).body).not.toMatch(/Flügelblitz|Mira aus Bern/);
});

it('liefert der Redaktion belegte Monats- und Saisonquellen ohne fremde Entwürfe oder Finanzdaten', async () => {
  const { c, book, edit } = await setup(),
    other = await creator(h);
  const next = (await edit({ op: 'import', book, episode: 21, confirm: true, packet: season(21) })).json().id;
  const url = '/v1/fm/studio?book=' + book + '&at=' + next + '&press=';
  const month = await c.request('GET', url + 'month'),
    full = await c.request('GET', url + 'season');
  expect(month.json().rows.map((x: { episode: number }) => x.episode)).toEqual([21]);
  expect(full.json().rows.map((x: { episode: number }) => x.episode)).toEqual([8, 21]);
  expect(full.json().awards).toContain('Winterrekord');
  expect(full.json().moves).toHaveLength(1);
  expect(full.body).not.toMatch(/"fee"|"wage"|"value"|"identity"/);
  expect((await other.request('GET', url + 'season')).statusCode).toBe(404);
});

it('prüft vor dem Rückzug die Anzahl aktiver Käufer erneut und sperrt danach auch alte Links', async () => {
  const { buy, book, stand, edit, product, url } = await shop();
  await edit({ op: 'rule', book, input: { section: 'book', product_id: product.id, audience: 'offer' } });
  const buyers = [await fan(h), await fan(h)];
  for (const buyer of buyers) {
    const pay = await buy(buyer);
    await h.db.$transaction((tx) => completeOrder(tx, pay.json().order_id, new Date()));
    expect((await buyer.request('GET', url)).json().frames.length).toBe(1);
  }
  expect((await edit({ op: 'review', book, stand })).json()).toEqual({ affected: 2 });
  const remove = (affected: number) => edit({ op: 'withdraw', book, stand, confirm: true, affected });
  expect((await remove(1)).statusCode).toBe(409);
  expect((await remove(2)).statusCode).toBe(200);
  expect((await buyers[0]!.request('GET', url + '&stand=' + stand)).statusCode).toBe(404);
});

it('korrigiert eine Managerwertung, erhält die Quizantwort und erzeugt kein zweites Streamereignis', async () => {
  const { book, stand, edit, deadline, url } = await setup(),
    client = await fan(h);
  const add = async (input: object) =>
    (await edit({ op: 'round', book, stand, input: { title: 'Abendrunde', deadline, ...input } })).json().id;
  const players = ['p0', 'p1', 'p2', 'p3', 'p4'];
  const game = await add({ kind: 'manager', players, team: '10', target: season(21).day });
  const quiz = await add({ kind: 'quiz', choices: ['A', 'B'], answer: 1 });
  for (const [round, body] of [
    [game, { players, captain: 'p1' }],
    [quiz, { choice: 1 }],
  ] as const)
    expect(
      (await client.request('POST', '/v1/fm/fan', { op: 'entry', round, book, stand, kind: 'answer', body }))
        .statusCode,
    ).toBe(200);
  const end = (await edit({ op: 'import', book, episode: 21, packet: season(21), confirm: true })).json().id;
  await edit({ op: 'release', book, stand: end });
  await h.db.fm_rounds.updateMany({
    where: { book_id: book },
    data: { closes_at: new Date(Date.now() - 9000) },
  });
  for (const round of [game, quiz])
    expect(
      (await edit({ op: 'resolve', book, stand: end, round, publish: true, broadcast: true })).statusCode,
    ).toBe(200);
  await client.request('POST', '/v1/fm/fan', { op: 'progress', book, episode: 21 });
  const live = async () => (await client.request('GET', url)).json().rounds;
  const getPoints = async () => (await live()).find((r: { id: string }) => r.id === game).ranking[0].points;
  const before = await getPoints();
  const packet = season(21);
  packet.stats[1]!.goals = 8;
  const update = (
    await edit({ op: 'import', book, episode: 21, packet, confirm: true, correct: end, reason: 'Torzahl' })
  ).json().id;
  const preview = await edit({ op: 'review', book, stand: update });
  expect(preview.json().changes).toHaveLength(2);
  expect(await getPoints()).toBe(before);
  expect((await edit({ op: 'release', book, stand: update, confirm: true })).statusCode).toBe(200);
  expect(await getPoints()).toBeGreaterThan(before);
  expect((await live()).find((r: { id: string }) => r.id === quiz).result.correct).toBe(1);
  expect(await h.db.fm_results.count({ where: { round_id: game } })).toBe(2);
  expect(await h.db.fm_stream.count({ where: { snapshot_id: { in: [update, end] } } })).toBe(2);
});
it('hält die sichtbare Einblendung an, widerruft ein laufendes Zitat und überspringt genau einen Eintrag', async () => {
  const { edit, book, stand } = await setup(),
    f = await fan(h),
    guest = h.browser();
  const entry = (
    await f.request('POST', '/v1/fm/fan', {
      op: 'entry',
      kind: 'proposal',
      stand,
      book,
      body: { text: 'Die Tribüne', quoted: true },
    })
  ).json().id;
  await edit({ op: 'moderate', book, entry, state: 'approved' });
  const act = (action: string) => edit({ op: 'overlay', action });
  const token = (await act('rotate')).json().token;
  const consume = async () => (await guest.request('POST', '/v1/fm/stream', { token })).json();
  for (const [i, kind] of [
    'recap',
    'record',
    'lineup',
    'table',
    'milestone',
    'transfer',
    'sponsor',
    'tip',
    'member',
  ].entries()) {
    const result = await edit({
      op: 'signal',
      kind,
      stand,
      book,
      entry: i === 0 ? entry : undefined,
      title: 'Am Platz',
      text: 'Bericht ' + i,
      confirmed: true,
    });
    expect(result.statusCode, result.body).toBe(200);
  }
  expect((await consume()).event.quote).toBe('Die Tribüne');
  await f.request('POST', '/v1/fm/fan', { op: 'revoke', entry });
  expect((await consume()).clearQuote).toBe(true);
  await act('pause');
  expect((await consume()).clear).toBe(true);
  await act('skip');
  await act('resume');
  expect((await consume()).event.kind).toBe('lineup');
  await act('skip');
  expect((await consume()).event.kind).toBe('table');
});

it('ordnet Verkäufe und Verlängerungen genau einem Heft zu und berücksichtigt Teilrückzahlungen', async () => {
  const { c, creator_id, book, stand, edit, product, tier, buy } = await shop(),
    member = await fan(h);
  const other = (await edit({ op: 'book', input: { title: 'Zweite Karriere', slug: 'zweite' } })).json().id;
  expect(other).toBeTruthy();
  for (const id of [book, other])
    expect(
      (
        await edit({
          op: 'rule',
          book: id,
          input: { section: 'book', audience: 'offer', tier_id: tier.id, product_id: product.id },
        })
      ).statusCode,
    ).toBe(200);
  const report = async (id: string) => (await c.request('GET', '/v1/fm/studio?book=' + id)).json().reports;
  const user_id = member.user.id;
  await h.db.fm_previews.create({ data: { book_id: book, episode: 8, user_id } });
  const purchase = await buy(member);
  expect(purchase.statusCode, purchase.body).toBe(201);
  const orderId = purchase.json().order_id;
  const payment = {
    creatorId: creator_id,
    userId: user_id,
    method: 'card',
    currency: 'CHF',
    tax: 0,
    paidAt: new Date(),
  } as const;
  await h.db.$transaction((tx) => completeOrder(tx, orderId, payment.paidAt));
  const first = await recordPayment(h.db, {
    ...payment,
    for: { orderId },
    gross: 900,
    chargeId: 'ch_' + randomUUID(),
  });
  expect(await report(book)).toContainEqual(
    expect.objectContaining({ gross_minor: '900', fees_minor: null, net_minor: null }),
  );
  await h.db.payments.update({
    where: { id: first.id },
    data: { creator_net_minor: 810, platform_fee_bps: 500, platform_fee_minor: 45, processing_fee_minor: 45 },
  });
  const refund = await h.db.refunds.create({
    data: { creator_id, payment_id: first.id, reason: 'requested', amount_minor: 300 },
  });
  const event = { stripeId: 're_' + randomUUID(), status: 'succeeded' } as const;
  for (let n = 0; n < 2; n++) await h.db.$transaction((tx) => applyRefund(tx, refund.id, event));
  expect(await report(book)).toContainEqual(
    expect.objectContaining({
      currency: 'CHF',
      purchases: 1,
      refunds: 1,
      gross_minor: '900',
      returned_minor: '300',
      fees_minor: '90',
      net_minor: '540',
    }),
  );
  const price = await h.db.prices.create({
    data: { creator_id, tier_id: tier.id, currency: 'CHF', billing_interval: 'month', amount_minor: 500 },
  });
  const signup = await member.request(
    'POST',
    '/v1/checkout',
    {
      creator_id,
      currency: 'CHF',
      age_confirmed: true,
      withdrawal_waiver: true,
      item: { kind: 'tier', id: tier.id, price_id: price.id },
      football: { slug: 'auenpark', stand, episode: 99 },
    },
    { 'idempotency-key': randomUUID() },
  );
  expect(signup.statusCode, signup.body).toBe(201);
  for (let n = 0; n < 2; n++)
    await recordPayment(h.db, {
      ...payment,
      for: { subscriptionId: signup.json().subscription_id },
      chargeId: 'ch_' + randomUUID(),
      invoiceId: 'in_' + randomUUID(),
      gross: 500,
    });
  const sales = await report(book);
  expect(sales).toContainEqual(
    expect.objectContaining({
      purchases: 3,
      gross_minor: '1900',
      returned_minor: '300',
      fees_minor: null,
      net_minor: null,
    }),
  );
  expect(sales).toContainEqual({ episode: 8, sales: 2, previews: 1, converted: 1 });
  expect(await report(other)).toHaveLength(1);
}, 30000);

it('blättert ohne Vorschau auf spätere Daten und begrenzt die Analyse auf freigegebene Rubriken', async () => {
  const { edit, book, stand, url } = await setup();
  const guest = h.browser(),
    fanReader = await fan(h);
  const second = (await edit({ op: 'import', book, episode: 21, confirm: true, packet: season(21) })).json()
    .id;
  await edit({ op: 'release', book, stand: second });
  const first = (await guest.request('GET', url + '&stand=' + stand + '&history=datacenter')).json();
  expect(first.index).toHaveLength(1);
  expect(first.frames.at(-1).episode).toBe(8);
  expect(first.nextLineage).toBe((await guest.request('GET', url)).json().frames.at(-1).lineage);
  expect(JSON.stringify(first)).not.toContain('Winterrekord');
  await fanReader.request('POST', '/v1/fm/fan', { op: 'progress', book, episode: 8 });
  for (const history of ['datacenter', 'development', 'journey']) {
    const view = await fanReader.request('GET', url + '&history=' + history + '&stand=' + stand);
    expect(view.statusCode).toBe(200);
    expect(view.json().nextLineage).toBeUndefined();
    expect(view.body).not.toMatch(/Winterrekord|"wage"|"value":820000/);
  }
  // Force the compact projection, even with the small fixture.
  await h.db.fm_snapshots.update({ where: { id: second }, data: { packet_bytes: 4000000 } });
  await h.db.fm_snapshots.update({ where: { id: stand }, data: { packet_bytes: 4000000 } });
  const earlier = async (history: string) =>
    (await guest.request('GET', url + '&history=' + history)).json().earlier[0].data;
  const growth = await earlier('development');
  expect(growth.players[1].attributes.pace).toBe(13);
  expect(growth.players[1].wage).toBeUndefined();
  expect(growth.players[1].value).toBeUndefined();
  expect(growth.matches).toHaveLength(0);
  const stats = await earlier('datacenter');
  expect(stats.matches[0].xg).toEqual([1.6, 0.7]);
  expect(stats.players[1].attributes).toBeUndefined();
  expect(stats.stats[1].minutes).toBe(45);
  expect(
    (await edit({ op: 'rule', book, input: { section: 'profiles', audience: 'follow' } })).statusCode,
  ).toBe(200);
  const gated = await guest.request('GET', url + '&history=development');
  expect(gated.json().earlier).toBeUndefined();
  expect(gated.body).not.toContain('"attributes"');
  expect(
    (await edit({ op: 'rule', book, input: { section: 'book', episode: 21, audience: 'follow' } }))
      .statusCode,
  ).toBe(200);
  expect((await guest.request('GET', url + '&stand=' + stand)).json().nextLineage).toBeUndefined();
});
it('bindet nur eigene freigegebene Bilder an gültige Spieler und schützt Stationsdaten im Rückblick', async () => {
  const c = await creator(h),
    other = await creator(h),
    guest = h.browser();
  const edit = (x: object) => c.request('POST', '/v1/fm/studio', x);
  await edit({ op: 'enable', enabled: true });
  const book = (await edit({ op: 'book', input: { title: 'Im Stadion', slug: 'im-stadion' } })).json().id;
  const packet = season();
  packet.clubs[0]!.identity = 'club-private-id';
  packet.clubs[0]!.stadiumId = 'ground-private-id';
  packet.matches[0]!.stadiumId = 'ground-private-id';
  packet.players[1]!.identity = 'person-private-id';
  packet.matches[0]!.stadium = 'Auenpark';
  const stand = (await edit({ op: 'import', book, episode: 8, packet, confirm: true })).json().id;
  const photo = async (who: typeof c) =>
    (
      await h.db.media_assets.create({
        data: {
          creator_id: who.id,
          uploaded_by: who.user.id,
          kind: 'image',
          purpose: 'public_image',
          status: 'ready',
          storage_key: randomUUID() + '.png',
          file_name: 'player.png',
          mime_type: 'image/png',
          size_bytes: 1000,
        },
      })
    ).id;
  const stadiumPhoto = await photo(c),
    image = await photo(c);
  const save = (input: object) => edit({ op: 'edit', book, stand, episode: 8, input });
  const ground = { stadiumPhoto, capacity: 6400, trainingLevel: 7, stationStory: 'Fussball am Fluss' };
  const player = { player: 'p1', image };
  const texture = await photo(c);
  const portraitStyle = {
    base: 'blue',
    custom: [texture],
    overrides: [
      { player: 'p1', background: texture },
      { player: 'p3', background: 'red' },
    ],
    rules: [{ metric: 'appearances', scope: 'season', minimum: 10, background: 'gold' }],
  };
  expect(
    (await save({ portraitStyle: { ...portraitStyle, custom: [texture, await photo(other)] } })).statusCode,
  ).toBe(404);
  expect(
    (
      await save({
        portraitStyle: { ...portraitStyle, overrides: [{ player: 'outsider', background: 'gold' }] },
      })
    ).statusCode,
  ).toBe(404);
  expect((await save({ ground: { crest: await photo(other) } })).statusCode).toBe(404);
  expect((await save({ portraits: [{ ...player, player: 'outsider' }] })).statusCode).toBe(404);
  expect((await save({ portraits: [player, player] })).statusCode).toBe(422);
  expect((await save({ ground: { trainingPhoto: 'https://example.org/stadion.jpg' } })).statusCode).toBe(422);
  expect((await save({ ground: { trainingLevel: 11 } })).statusCode).toBe(422);
  const venue = { stadium: 'Auenpark', home: 'FC Flussstadt', image: await photo(c) };
  expect((await save({ venues: [{ ...venue, stadium: 'Fremder Platz' }] })).statusCode).toBe(404);
  expect(
    (await save({ ground, portraits: [player], portraitStyle, favourites: ['p1'], venues: [venue] }))
      .statusCode,
  ).toBe(200);
  expect((await edit({ op: 'release', book, stand })).statusCode).toBe(200);
  const later = (await edit({ op: 'import', book, episode: 21, packet: season(21), confirm: true })).json()
    .id;
  expect((await edit({ op: 'release', book, stand: later })).statusCode).toBe(200);
  const get = (history: string) =>
    guest.request('GET', '/v1/fm/read?handle=' + c.handle + '&slug=im-stadion&history=' + history);
  expect((await get('journey')).json().frames[0].editorial).toMatchObject({
    ground,
    portraits: [player],
    favourites: ['p1'],
  });
  const club = await get('club');
  expect(club.body).not.toContain('portraitStyle');
  expect(club.json().frames[0].portraitBackgrounds).toMatchObject({ p1: texture, p2: 'blue' });
  // p1's private FM identity was not supplied in the second packet.
  expect(club.json().frames.at(-1).portraitBackgrounds).toMatchObject({ p1: 'gold', p2: 'gold', p3: 'red' });
  expect(club.body).not.toContain('private-id');
  expect(club.json().frames[0].editorial.ground).toEqual(ground);
  expect(club.json().frames[0].editorial.venues).toEqual([venue]);
  expect(
    (await edit({ op: 'rule', book, input: { section: 'matches', audience: 'follow' } })).statusCode,
  ).toBe(200);
  const gated = await get('journey');
  expect(gated.body).not.toContain(venue.image);
  expect(gated.body).toContain(stadiumPhoto);
  expect(club.body).not.toContain('123456');
  for (const section of ['club', 'squad', 'profiles'])
    expect((await edit({ op: 'rule', book, input: { section, audience: 'follow' } })).statusCode).toBe(200);
  for (const history of ['club', 'journey']) {
    const response = await get(history);
    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain(stadiumPhoto);
    expect(response.body).not.toContain(texture);
    expect(response.body).not.toContain('portraitBackgrounds');
    expect(response.body).not.toContain(image);
    expect(response.body).not.toContain('Fussball am Fluss');
    expect(response.body).not.toContain('Nico Blum');
  }
});

it('liefert freigegebene Teamfotos und Nachweise erst nach Auswahl und nur an berechtigte Leser', async () => {
  const c = await creator(h),
    guest = h.browser();
  const edit = (body: object) => c.request('POST', '/v1/fm/studio', body);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = (await edit({ op: 'book', input: { title: 'Teamfotos', slug: 'teamfotos' } })).json();
  const packet = season();
  packet.game = 'FM27';
  packet.build = '27.2.1+2536568';
  Object.assign(packet.players[0]!, { name: 'Christian Mathenia', identity: '92021439', born: '1992-03-31' });
  Object.assign(packet.clubs[0]!, { name: '1. FC Nürnberg', identity: '899' });
  const { id: stand } = (await edit({ op: 'import', book, packet, episode: 8, confirm: true })).json();
  const studio = (await c.request('GET', '/v1/fm/studio?book=' + book)).json();
  const [logo, player] = studio.frames[0].teamMatches;
  expect(studio.teamImages[player.image].credit).toBe('Granada');
  expect(studio.teamImages[logo.image].rights.license).toBe('Public domain');
  const url = '/v1/fm/read?handle=' + c.handle + '&slug=teamfotos';
  const preview = () => c.request('GET', url + '&preview=guest&draft=' + stand + '&stand=' + stand);
  expect((await preview()).body).not.toMatch(/teamMatches|teamImages|data:image/);
  const proofURL = url + '&preview=guest&draft=' + stand + '&stand=' + stand + '&proof=portraits';
  const proof = await c.request('GET', proofURL);
  expect(proof.json().portraitProof).toEqual({ active: true, count: 1 });
  expect(Object.keys(proof.json().teamImages)).toEqual([player.image]);
  expect(proof.body).not.toMatch(/"identity"|photoSelection|92021439/);
  expect((await guest.request('GET', proofURL)).statusCode).toBe(404);
  expect((await c.request('GET', url + '&proof=portraits')).statusCode).toBe(404);
  expect((await preview()).body).not.toMatch(/teamMatches|teamImages|data:image/);
  const save = (photoSelection: string[]) =>
    edit({ op: 'edit', stand, book, episode: 8, input: { photoSelection } });
  expect((await save(['wre-monogram-1'])).statusCode).toBe(404);
  expect((await save([logo.image, logo.image])).statusCode).toBe(422);
  expect((await save([logo.image, player.image])).statusCode).toBe(200);
  expect((await preview()).json().teamImages).toEqual(studio.teamImages);
  expect((await guest.request('GET', url)).statusCode).toBe(404);
  expect((await edit({ op: 'release', book, stand })).statusCode).toBe(200);
  const read = () => guest.request('GET', url);
  const visible = await read();
  expect(visible.json().teamImages).toEqual(studio.teamImages);
  expect(visible.json().portraitProof).toBeUndefined();
  expect((await guest.request('GET', url + '&proof=portraits')).statusCode).toBe(404);
  expect(visible.body).not.toMatch(/"identity"|photoSelection|92021439/);
  for (const section of ['profiles', 'squad'])
    await edit({ op: 'rule', book, input: { section, audience: 'follow' } });
  const partial = await read();
  expect(partial.body).not.toContain(player.image);
  expect(partial.body).not.toContain('Granada');
  expect(Object.keys(partial.json().teamImages)).toEqual([logo.image]);
  await edit({ op: 'rule', book, input: { section: 'club', audience: 'follow' } });
  expect((await read()).body).not.toMatch(/teamMatches|teamImages|data:image/);
});

it('zeigt das FM27-Stadionpaket nur für freigegebene Bereiche und respektiert die Bildauswahl', async () => {
  const c = await creator(h),
    guest = h.browser();
  const edit = (body: object) => c.request('POST', '/v1/fm/studio', body);
  await edit({ op: 'enable', enabled: true });
  const { id: book } = (await edit({ op: 'book', input: { title: 'Arena', slug: 'arena' } })).json();
  const packet = season();
  packet.game = 'FM27';
  packet.build = '27.2.1+2536568';
  Object.assign(packet.clubs[0]!, {
    identity: '899',
    name: '1. FC Nürnberg',
    lat: undefined,
    lon: undefined,
    stadium: '#1287',
    stadiumId: '1287',
  });
  Object.assign(packet.matches[0]!, {
    homeId: '12',
    home: 'Wrexham',
    awayId: packet.team,
    stadiumId: '741',
    stadium: '#741',
  });
  const { id: stand } = (await edit({ op: 'import', book, packet, episode: 8, confirm: true })).json();
  const read = async (preview = false) =>
    await (preview ? c : guest).request(
      'GET',
      '/v1/fm/read?handle=' +
        c.handle +
        '&slug=arena' +
        (preview ? '&preview=guest&draft=' + stand + '&stand=' + stand : ''),
    );
  const save = (hideStadiumPack: boolean) =>
    edit({ op: 'edit', stand, book, episode: 8, input: { ground: { hideStadiumPack } } });
  expect((await save(true)).statusCode).toBe(200);
  const draft = await read(true);
  expect(draft.statusCode).toBe(200);
  expect(draft.body).not.toMatch(/max-morlock-stadion|racecourse-ground/);
  expect(draft.json().frames[0].places).toMatchObject({
    home: { city: 'Nürnberg', region: 'DEU' },
    games: { m8: { city: 'Wrexham', region: 'WLS' } },
  });
  expect(draft.json().frames[0].data.clubs[0].lat).toBeCloseTo(49.42624);
  expect((await save(false)).statusCode).toBe(200);
  expect((await edit({ op: 'release', book, stand })).statusCode).toBe(200);
  const visible = await read();
  expect(visible.json().frames[0].stadiumPhotos).toEqual({
    home: 'max-morlock-stadion',
    games: { m8: 'racecourse-ground' },
  });
  expect(visible.body).not.toMatch(/"stadiumId"|"identity"|#1287|#741/);
  await edit({ op: 'rule', book, input: { section: 'matches', audience: 'follow' } });
  const limited = await read();
  expect(limited.body).not.toContain('racecourse-ground');
  expect(limited.json().frames[0].places.games).toBeUndefined();
  expect(limited.body).toContain('max-morlock-stadion');
  await edit({ op: 'rule', book, input: { section: 'club', audience: 'follow' } });
  expect((await read()).body).not.toMatch(/"stadiumPhotos"|"places"/);
});

it('synchronisiert Sammelkarten nur innerhalb des Kontos und der freigegebenen Saison', async () => {
  const c = await creator(h),
    lea = await fan(h),
    tom = await fan(h, 'Tom'),
    guest = h.browser();
  const edit = (body: object) => c.request('POST', '/v1/fm/studio', body);
  await edit({ op: 'enable', enabled: true });
  const book = (await edit({ op: 'book', input: { title: 'Mein Album', slug: 'mein-album' } })).json().id;
  const ingest = async (episode: number) =>
    (await edit({ op: 'import', book, episode, packet: season(episode), confirm: true })).json().id;
  const stand = await ingest(8);
  const url = '/v1/fm/album';
  const get = (id: string) => url + '?book=' + book + '&stand=' + id;
  const library = async () => (await lea.request('GET', '/v1/fm/library')).json().albums;
  const change = (players: string[], collect = true, at = stand) => ({
    book,
    stand: at,
    owner: lea.user.id,
    players,
    collect,
  });
  const post = (players: string[], collect = true, at = stand) =>
    lea.request('POST', url, change(players, collect, at));
  expect((await guest.request('GET', get(stand))).statusCode).toBe(401);
  expect((await guest.request('POST', url, change(['p0']))).statusCode).toBe(401);
  expect((await post(['p0'])).statusCode).toBe(404);
  expect((await edit({ op: 'release', book, stand })).statusCode).toBe(200);
  expect((await tom.request('POST', url, change(['p0']))).statusCode).toBe(404);
  expect((await post(['p0', 'unknown'])).statusCode).toBe(404);
  expect((await lea.request('GET', get(stand))).json().players).toEqual([]);
  const results = await Promise.all([post(['p0', 'p0']), post(['p1']), post(['p0', 'p2'])]);
  expect(results.map((x) => x.statusCode)).toEqual([200, 200, 200]);
  const read = await lea.request('GET', get(stand));
  expect(read.headers['cache-control']).toContain('no-store');
  expect(read.json()).toEqual({ owner: lea.user.id, editable: true, players: ['p0', 'p1', 'p2'] });
  expect((await tom.request('GET', get(stand))).json().players).toEqual([]);
  expect((await tom.request('GET', '/v1/fm/library')).json().albums).toEqual([]);
  expect((await post(['p0'], false)).json().players).toEqual(['p1', 'p2']);
  expect((await post(['p0'], false)).json().players).toEqual(['p1', 'p2']);
  expect(await library()).toMatchObject([{ title: 'Mein Album', season: '2027/28', episode: 8 }]);
  expect(await h.db.fm_readers.count({ where: { user_id: lea.user.id, book_id: book } })).toBe(0);
  const later = await ingest(21);
  await edit({ op: 'release', book, stand: later });
  expect((await lea.request('GET', get(later))).json().players).toEqual(['p1', 'p2']);
  const next = await ingest(22);
  await edit({ op: 'release', book, stand: next });
  expect((await lea.request('GET', get(next))).json().players).toEqual([]);
  expect((await post(['p1'], true, next)).json().players).toEqual(['p1']);
  await lea.request('POST', '/v1/fm/fan', { op: 'progress', book, episode: 8 });
  expect((await lea.request('GET', get(next))).statusCode).toBe(404);
  expect((await post(['p1'], false, next)).statusCode).toBe(404);
  expect(await library()).toHaveLength(1);
  await edit({ op: 'rule', book, input: { section: 'squad', audience: 'member' } });
  expect((await post(['p1'], false)).statusCode).toBe(404);
  expect((await lea.request('GET', get(stand))).statusCode).toBe(404);
  expect(await library()).toEqual([]);
  await edit({ op: 'rule', book, input: { section: 'squad', audience: 'public' } });
  expect((await lea.request('GET', get(stand))).json().players).toEqual(['p1', 'p2']);
  await edit({ op: 'withdraw', book, stand, confirm: true });
  expect((await lea.request('GET', get(stand))).statusCode).toBe(404);
  expect(await library()).toEqual([]);
});
