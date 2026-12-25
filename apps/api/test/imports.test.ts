import { hashToken } from '@aera/core/tokens';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { code, createHarness, totpFrom, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

const HEAD = 'Name,Email,Patron Status,Pledge Amount,Tier,Currency\n';
const FILE = `${HEAD}Anna,anna@example.com,Active patron,5.00,Fan,CHF
Ben,ben@example.com,Active patron,5.00,Fan,CHF
Cleo,cleo@example.com,Active patron,20.00,Crew,USD
Dana,dana@example.com,Former patron,5.00,Fan,CHF
`;

async function creator(handle: string) {
  const client = await h.signIn(`${handle}@example.com`);
  for (const [n, body] of [
    [1, { name: `Seite ${handle}`, handle, birth_date: '1996-03-14' }],
    [2, { creator_types: [] }],
    [3, { features: [] }],
    [4, {}],
    [5, { kind: 'tips' }],
  ] as const)
    expect((await client.request('PUT', `/v1/onboarding/steps/${n}`, body)).statusCode).toBe(200);
  const { id } = await h.db.creators.findUniqueOrThrow({ where: { handle } });
  /** Lädt eine Datei hoch und beginnt damit den Umzug. */
  const start = async (text: string) => {
    const upload = await client.request('POST', '/v1/media', {
      kind: 'file',
      purpose: 'content',
      file_name: 'members.csv',
      mime_type: 'text/csv',
      size_bytes: Buffer.byteLength(text),
    });
    const { media_id } = upload.json();
    const { storage_key } = await h.db.media_assets.findUniqueOrThrow({ where: { id: media_id } });
    h.files.set(storage_key!, Buffer.from(text));
    await client.request('POST', `/v1/media/${media_id}/complete`);
    // Geprüft und freigegeben hat sie der Worker.
    await h.db.media_assets.update({ where: { id: media_id }, data: { status: 'ready' } });
    const response = await client.request('POST', '/v1/imports', {
      source: 'patreon_csv',
      file_media_id: media_id,
    });
    // Die Datei bleibt nie liegen, auch nicht nach einem Fehler.
    expect(h.files.has(storage_key!)).toBe(false);
    return response;
  };
  const members = async (importId: string) =>
    (await client.request('GET', `/v1/imports/${importId}/members`)).json().items;
  return { ...client, id, start, members };
}

it('übernimmt die Datei, ordnet Stufen zu und ergänzt eine zweite Datei (W-1)', async () => {
  const mira = await creator('mira');
  expect((await mira.request('GET', '/v1/imports')).json()).toEqual({ items: [] });
  expect(code(await mira.start('Name\nAnna'))).toEqual([422, 'import_no_email']);

  const first = await mira.start(FILE);
  expect(first.statusCode).toBe(201);
  const data = first.json();
  expect(data).toMatchObject({ status: 'needs_mapping', member_count: 3, invited_count: 0 });
  expect(data.tiers).toMatchObject([
    { name: 'Fan', amount_minor: 500, currency: 'CHF', member_count: 2, tier_id: null },
    { name: 'Crew', amount_minor: 2000, currency: 'USD', member_count: 1, tier_id: null },
  ]);
  const url = `/v1/imports/${data.id}`;
  const patch = (body: object) => mira.request('PATCH', url, body);

  const [fan, crew] = data.tiers;
  expect((await patch({ discount_percent: 20 })).statusCode).toBe(422);
  const mapped = await patch({
    tier_mapping: [{ import_tier_id: fan.id, create_tier: true }, { import_tier_id: crew.id }],
    discount_percent: 20,
    discount_months: 3,
  });
  expect(mapped.json()).toMatchObject({ status: 'ready', discount_percent: 20, discount_months: 3 });
  const { tier_id } = mapped.json().tiers[0];
  // Ein zweites Speichern legt keine zweite Stufe an.
  await patch({ tier_mapping: [{ import_tier_id: fan.id, create_tier: true }] });
  const tiers = (await mira.request('GET', '/v1/tiers')).json().items;
  expect(tiers).toMatchObject([
    { id: tier_id, name: 'Fan', status: 'draft', prices: [{ amount_minor: 500, currency: 'CHF' }] },
  ]);

  // Fremde kommen nicht heran, auch nicht an die Stufen.
  const other = await creator('andere');
  expect((await other.request('GET', url)).statusCode).toBe(404);
  const foreign = (await other.start(FILE)).json();
  expect(
    (
      await other.request('PATCH', `/v1/imports/${foreign.id}`, {
        tier_mapping: [{ import_tier_id: foreign.tiers[0].id, tier_id }],
      })
    ).statusCode,
  ).toBe(422);

  await h.db.import_members.updateMany({
    where: { import_id: data.id, email: 'ben@example.com' },
    data: { unsubscribed_at: new Date() },
  });
  const second = await mira.start(`${HEAD}Eva,eva@example.com,Active patron,5.00,Fan,CHF\n`);
  expect(second.json()).toMatchObject({ id: data.id, status: 'ready', member_count: 2, invitable_count: 1 });
  expect(second.json().tiers).toMatchObject([{ id: fan.id, tier_id }]);
  expect((await mira.members(data.id)).map((m: { email: string }) => m.email).sort()).toEqual([
    'ben@example.com',
    'eva@example.com',
  ]);
});

it('lädt erst ein, wenn die Leute auch abschliessen können', async () => {
  const lena = await creator('lena');
  const data = (await lena.start(FILE)).json();
  const url = `/v1/imports/${data.id}`;
  const invite = (body: object = { consent_confirmed: true }) => lena.request('POST', `${url}/invite`, body);
  expect(code(await invite())).toEqual([403, 'mfa_required']);
  const setup = (await lena.request('POST', '/v1/me/mfa')).json();
  await lena.request('POST', '/v1/me/mfa/confirm', { code: totpFrom(setup.otpauth_url)() });

  expect((await invite({ consent_confirmed: false })).statusCode).toBe(422);
  expect(code(await invite())).toEqual([409, 'import_not_mapped']);
  const mapped = await lena.request('PATCH', url, {
    tier_mapping: [
      { import_tier_id: data.tiers[0].id, create_tier: true },
      { import_tier_id: data.tiers[1].id, tier_id: null },
    ],
  });
  expect(code(await invite())).toEqual([409, 'page_not_published']);
  await h.db.creators.update({ where: { id: lena.id }, data: { status: 'published' } });
  expect(code(await invite())).toEqual([409, 'payouts_missing']);
  await h.db.payout_accounts.create({
    data: {
      creator_id: lena.id,
      stripe_account_id: 'acct_lena',
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  expect(code(await invite())).toEqual([409, 'tier_not_published']);
  expect(h.jobs.filter(([name]) => name === 'invite')).toEqual([]);

  // Wer ohne Stufe kommt, hängt nicht am Entwurf.
  const cleo = (await lena.members(data.id)).find((m: { name: string }) => m.name === 'Cleo');
  const one = await invite({ consent_confirmed: true, member_ids: [cleo.id] });
  expect(one.statusCode).toBe(202);
  expect(one.json().status).toBe('inviting');
  const { tier_id } = mapped.json().tiers[0];
  await h.db.tiers.update({ where: { id: tier_id }, data: { status: 'published' } });
  expect((await invite()).statusCode).toBe(202);
  // Niemand kommt zweimal in die Warteschlange.
  await invite();
  expect(h.jobs.filter(([name]) => name === 'invite')).toHaveLength(3);

  await h.db.import_members.updateMany({
    where: { import_id: data.id },
    data: { invited_at: new Date() },
  });
  expect((await lena.request('GET', url)).json()).toMatchObject({ status: 'done', invited_count: 3 });
});

it('zeigt die Einladung mit Stufe und Rabatt und meldet auf Wunsch ab', async () => {
  const { id: import_id, creator_id } = await h.db.imports.findFirstOrThrow({
    where: { creators: { handle: 'lena' } },
  });
  const offer = await h.db.offers.create({
    data: {
      creator_id,
      kind: 'switch_from_patreon',
      percent_off: 2000,
      duration_months: 3,
      expires_at: new Date(Date.now() + 60_000),
    },
  });
  const where = { import_id_email: { import_id, email: 'anna@example.com' } };
  await h.db.import_members.update({
    where,
    data: { invite_token_hash: hashToken('geheim'), offer_id: offer.id },
  });
  const guest = h.browser();
  const see = async () => (await guest.request('GET', '/v1/invites/geheim')).json();
  expect(await see()).toMatchObject({
    creator: { handle: 'lena' },
    tier: { name: 'Fan' },
    percent_off: 20,
    duration_months: 3,
    email_hint: 'a…@example.com',
  });
  expect((await h.db.import_members.findUniqueOrThrow({ where })).opened_at).not.toBeNull();
  await h.db.offers.update({ where: { id: offer.id }, data: { expires_at: new Date(0) } });
  expect(await see()).toMatchObject({ percent_off: null, duration_months: null });
  expect((await guest.request('GET', '/v1/invites/falsch')).statusCode).toBe(404);

  await h.db.email_messages.create({
    data: {
      creator_id,
      to_email: 'anna@example.com',
      kind: 'invite',
      unsubscribe_token_hash: hashToken('abmelden'),
    },
  });
  expect((await guest.request('POST', '/v1/email-unsubscribe', { token: 'abmelden' })).statusCode).toBe(204);
  expect((await h.db.import_members.findUniqueOrThrow({ where })).unsubscribed_at).not.toBeNull();
});

it('importiert deutsche CSV-Dateien trotz ungültigem Beitrittsdatum', async () => {
  const mira = await creator('patreon-de');
  const result = await mira.start(
    'E-Mail-Adresse;Status;Beitrag;Stufe;Währung;Mitglied seit\nlea@example.com;Aktiv;7,50;Crew;CHF;2025-02-30\nben@example.com;Ehemalig;7,50;Crew;CHF;25.01.2023',
  );
  expect(result.statusCode).toBe(201);
  expect(result.json()).toMatchObject({
    member_count: 1,
    tiers: [{ name: 'Crew', amount_minor: 750, currency: 'CHF' }],
  });
});
