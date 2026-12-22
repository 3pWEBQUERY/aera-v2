import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isAtLeast } from '../src/lib/birth-date';
import { code, createHarness, totpFrom, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

const addPasskey = (user_id: string) =>
  h.db.passkeys.create({
    data: { user_id, credential_id: Buffer.from(randomUUID()), public_key: new Uint8Array([1]) },
  });
const makeCreator = (owner_user_id: string) =>
  h.db.creators.create({ data: { owner_user_id, handle: `c-${randomUUID().slice(0, 8)}`, name: 'C' } });

/** Danach gilt erst totp(1), weil jeder Code nur einmal zählt. Ältere Codes verfallen beim Wechsel des Zeitfensters. */
async function enableTotp(client: Awaited<ReturnType<Harness['signIn']>>) {
  const setup = (await client.request('POST', '/v1/me/mfa')).json();
  const totp = totpFrom(setup.otpauth_url);
  const response = await client.request('POST', '/v1/me/mfa/confirm', { code: totp() });
  expect(response.json()).toMatchObject({ mfa_enabled: true, mfa_verified: true });
  return { totp, recovery: setup.recovery_codes as string[] };
}

describe('Konto', () => {
  it('verlangt eine Anmeldung', async () => {
    expect(code(await h.browser().request('GET', '/v1/me'))).toEqual([401, 'unauthorized']);
    expect(code(await h.browser().request('GET', '/v1/me/sessions'))).toEqual([401, 'unauthorized']);
  });

  it('ändert nur geprüfte Angaben', async () => {
    const client = await h.signIn('profil@example.com');
    const ok = await client.request('PATCH', '/v1/me', {
      display_name: ' Mira ',
      locale: 'en',
      color_mode: 'dark',
      time_zone: 'Europe/Vienna',
      country: 'AT',
      birth_date: '1990-02-28',
    });
    expect(ok.json()).toMatchObject({
      display_name: 'Mira',
      locale: 'en',
      color_mode: 'dark',
      country: 'AT',
      birth_date: '1990-02-28',
    });
    for (const bad of [
      { color_mode: 'bunt' },
      { time_zone: 'Mond/Krater' },
      { birth_date: '2024-01-01' },
      { birth_date: '2001-02-30' },
      { email: 'neu@example.com' },
      { avatar_media_id: randomUUID() },
    ]) {
      expect((await client.request('PATCH', '/v1/me', bad)).statusCode).toBe(422);
    }
  });

  it('hält das Geburtsdatum nach dem Onboarding fest', async () => {
    const client = await h.signIn('fest@example.com');
    const creator = await makeCreator(client.user.id);
    await h.db.creators.update({ where: { id: creator.id }, data: { onboarding_completed_at: new Date() } });
    const response = await client.request('PATCH', '/v1/me', { birth_date: '1990-01-01' });
    expect(code(response)).toEqual([409, 'birth_date_locked']);
  });

  it('rechnet das Mindestalter auf den Tag genau', () => {
    const today = new Date('2026-12-22T10:00:00Z');
    expect(isAtLeast(16, '2010-12-22', today)).toBe(true);
    expect(isAtLeast(16, '2010-12-23', today)).toBe(false);
  });
});

describe('Sitzungen', () => {
  it('zeigt nur eigene, blättert und beendet einzelne', async () => {
    const a = await h.signIn('sitzung@example.com');
    const b = await h.signIn('sitzung@example.com');
    const other = await h.signIn('andere@example.com');

    const first = (await a.request('GET', '/v1/me/sessions?limit=1')).json();
    const second = (await a.request('GET', `/v1/me/sessions?limit=1&cursor=${first.next_cursor}`)).json();
    expect(second.next_cursor).toBeNull();
    const all = [...first.items, ...second.items];
    expect(all.map((s) => s.current)).toEqual([false, true]);

    expect((await other.request('DELETE', `/v1/me/sessions/${all[0].id}`)).statusCode).toBe(404);
    expect((await a.request('DELETE', `/v1/me/sessions/${all[0].id}`)).statusCode).toBe(204);
    expect((await b.request('GET', '/v1/me')).statusCode).toBe(401);
    expect((await a.request('GET', '/v1/me/sessions?cursor=quatsch')).statusCode).toBe(400);
  });

  it('beendet die Sitzung beim Abmelden und bei neuer Anmeldung im selben Browser', async () => {
    const client = await h.signIn('abmelden@example.com');
    const old = { ...client.cookies };
    const again = await h.signIn('abmelden@example.com', client);
    const replay = h.browser();
    Object.assign(replay.cookies, old);
    expect((await replay.request('GET', '/v1/me')).statusCode).toBe(401);

    expect((await again.request('POST', '/v1/auth/sign-out')).statusCode).toBe(204);
    expect(again.cookies.session).toBeUndefined();
    expect(await h.db.sessions.count({ where: { user_id: client.user.id, revoked_at: null } })).toBe(0);
  });

  it('verlängert eine genutzte Sitzung und lehnt eine abgelaufene ab', async () => {
    const client = await h.signIn('ablauf@example.com');
    const where = { user_id: client.user.id };
    const soon = new Date(Date.now() + 60_000);
    await h.db.sessions.updateMany({ where, data: { expires_at: soon, last_seen_at: new Date(0) } });
    expect((await client.request('GET', '/v1/me')).statusCode).toBe(200);
    expect((await h.db.sessions.findFirstOrThrow({ where })).expires_at.getTime()).toBeGreaterThan(
      soon.getTime(),
    );
    await h.db.sessions.updateMany({ where, data: { expires_at: new Date(0) } });
    expect((await client.request('GET', '/v1/me')).statusCode).toBe(401);
  });
});

describe('Zweiter Faktor', () => {
  it('sperrt neue Sitzungen, bis der Code stimmt, und nimmt jeden Code nur einmal', async () => {
    const { totp } = await enableTotp(await h.signIn('totp@example.com'));
    const client = await h.signIn('totp@example.com');
    expect(client.user).toMatchObject({ mfa_enabled: true, mfa_verified: false, mfa_required: true });
    for (const [method, url] of [
      ['GET', '/v1/me/sessions'],
      ['POST', '/v1/me/passkeys/challenge'],
      ['POST', '/v1/me/mfa'],
    ] as const) {
      expect(code(await client.request(method, url))).toEqual([403, 'mfa_required']);
    }
    const verify = (value: string, c: { request: typeof client.request } = client) =>
      c.request('POST', '/v1/auth/mfa/verify', { code: value });
    expect(code(await verify('abcdef'))).toEqual([422, 'code_invalid']);
    const current = totp(1);
    expect((await verify(current)).json()).toMatchObject({ mfa_verified: true, mfa_required: false });
    expect((await client.request('GET', '/v1/me/sessions')).statusCode).toBe(200);

    const attacker = await h.signIn('totp@example.com');
    expect(code(await verify(current, attacker))).toEqual([422, 'code_invalid']);
  });

  it('nimmt jeden Wiederherstellungscode genau einmal, auch gleichzeitig', async () => {
    const { recovery } = await enableTotp(await h.signIn('codes@example.com'));
    expect(new Set(recovery).size).toBe(10);
    const [a, b] = [await h.signIn('codes@example.com'), await h.signIn('codes@example.com')];
    const use = (c: typeof a) =>
      c.request('POST', '/v1/auth/mfa/verify', { code: recovery[0]!.toUpperCase() });
    expect((await Promise.all([use(a), use(b)])).map((r) => r.statusCode).sort()).toEqual([200, 422]);
  });

  it('speichert Geheimnisse nur verschlüsselt', async () => {
    const client = await h.signIn('geheim@example.com');
    const setup = (await client.request('POST', '/v1/me/mfa')).json();
    const secret = new URL(setup.otpauth_url).searchParams.get('secret')!;
    await client.request('POST', '/v1/me/mfa/confirm', { code: totpFrom(setup.otpauth_url)() });
    const factors = await h.db.mfa_factors.findMany({ where: { user_id: client.user.id } });
    expect(factors).toHaveLength(2);
    for (const f of factors) expect(Buffer.from(f.secret_encrypted).toString()).not.toContain(secret);
  });

  it('lässt den alten Faktor gelten, bis der neue bestätigt ist', async () => {
    const client = await h.signIn('umzug@example.com');
    const { totp } = await enableTotp(client);
    await client.request('POST', '/v1/me/mfa');
    const next = await h.signIn('umzug@example.com');
    expect((await next.request('POST', '/v1/auth/mfa/verify', { code: totp(1) })).statusCode).toBe(200);
  });

  it('bremst das Raten', async () => {
    await enableTotp(await h.signIn('raten@example.com'));
    const client = await h.signIn('raten@example.com');
    let last;
    for (let i = 0; i < 11; i++)
      last = await client.request('POST', '/v1/auth/mfa/verify', { code: 'falsch' });
    expect(last!.statusCode).toBe(429);
  });

  it('gilt mit Passkey für Creator, nicht aber für Fans', async () => {
    const { user } = await h.signIn('passkey@example.com');
    await addPasskey(user.id);
    expect((await h.signIn('passkey@example.com')).user).toMatchObject({
      mfa_enabled: true,
      mfa_required: false,
    });
    await makeCreator(user.id);
    expect((await h.signIn('passkey@example.com')).user).toMatchObject({ mfa_required: true });
  });
});

describe('Passkeys', () => {
  it('nimmt eine Aufgabe nur für ihren Zweck, ihr Konto und einmal an', async () => {
    const a = await h.signIn('pk-a@example.com');
    const b = await h.signIn('pk-b@example.com');
    const { challenge_id, public_key } = (await a.request('POST', '/v1/me/passkeys/challenge')).json();
    expect(public_key.rp.id).toBe('aera.example');
    const body = { challenge_id, credential: { id: 'AAAA', response: {} } };
    expect(code(await b.request('POST', '/v1/me/passkeys', body))).toEqual([409, 'challenge_expired']);
    expect(code(await a.request('POST', '/v1/me/passkeys', body))).toEqual([409, 'challenge_expired']);

    const signIn = (await a.request('POST', '/v1/auth/passkeys/challenge')).json();
    const wrong = { ...body, challenge_id: signIn.challenge_id };
    expect(code(await a.request('POST', '/v1/me/passkeys', wrong))).toEqual([409, 'challenge_expired']);
    const fresh = (await a.request('POST', '/v1/auth/passkeys/challenge')).json();
    const unknown = { ...body, challenge_id: fresh.challenge_id };
    expect(code(await a.request('POST', '/v1/auth/passkeys/verify', unknown))).toEqual([
      422,
      'passkey_unknown',
    ]);
  });

  it('löscht nur eigene und nur mit zweitem Faktor', async () => {
    const owner = await h.signIn('loeschen@example.com');
    const passkey = await addPasskey(owner.user.id);
    const url = `/v1/me/passkeys/${passkey.id}`;
    expect(code(await owner.request('DELETE', url))).toEqual([403, 'mfa_required']);

    const stranger = await h.signIn('fremd@example.com');
    await enableTotp(stranger);
    expect((await stranger.request('DELETE', url))!.statusCode).toBe(404);

    await enableTotp(owner);
    expect((await owner.request('DELETE', url)).statusCode).toBe(204);
  });

  it('lässt Creatorn ihren letzten Faktor', async () => {
    const client = await h.signIn('letzter@example.com');
    const passkey = await addPasskey(client.user.id);
    await makeCreator(client.user.id);
    await h.db.sessions.updateMany({
      where: { user_id: client.user.id },
      data: { mfa_verified_at: new Date() },
    });
    const response = await client.request('DELETE', `/v1/me/passkeys/${passkey.id}`);
    expect(code(response)).toEqual([409, 'last_factor']);
  });
});
