import { PROOF_HEADER, solveProof } from '@aera/core/proof';
import { loginDeliveryKey } from '@aera/core/queues';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

describe('Link anfordern', () => {
  it('antwortet für neue und bekannte Adressen gleich', async () => {
    await h.signIn('bekannt@example.com');
    const known = await h.browser().request('POST', '/v1/auth/email-link', { email: 'Bekannt@Example.com ' });
    const fresh = await h
      .browser()
      .request('POST', '/v1/auth/email-link', { email: 'unbekannt@example.com' });
    expect([known.statusCode, known.body]).toEqual([202, '']);
    expect([fresh.statusCode, fresh.body]).toEqual([202, '']);
    expect(h.emails.map((e) => e.email)).toEqual(['bekannt@example.com', 'unbekannt@example.com']);
    expect(await h.db.users.count({ where: { email: 'unbekannt@example.com' } })).toBe(0);
  });

  it('ordnet die kurzlebige Quittung genau einem Versand zu, ohne Kontodaten oder Link zurückzugeben', async () => {
    const browser = h.browser();
    const email = 'quittung@example.com';
    const request = () =>
      browser.request('POST', '/v1/auth/email-link', { email }, { 'x-ovateo-delivery': '1' });
    const first = await request();
    const { receipt } = first.json();
    expect(first.statusCode).toBe(202);
    expect(first.json()).toEqual({ receipt: expect.any(String) });
    expect(h.emails.at(-1)).toMatchObject({ email, receipt });
    const second = (await request()).json().receipt;
    expect(second).not.toBe(receipt);
    const status = async (id: string) => {
      const response = await browser.request('POST', '/v1/auth/email-link/status', { receipt: id });
      expect(response.headers['cache-control']).toBe('no-store');
      return response.json();
    };
    expect(await status(receipt)).toEqual({ status: 'pending' });
    const row = await h.db.email_messages.create({
      data: { kind: 'sign_in', to_email: email, status: 'bounced' },
    });
    await h.redis.set(loginDeliveryKey(receipt), row.id, 'EX', 180);
    expect(await status(receipt)).toEqual({ status: 'failed' });
    expect(await status(second)).toEqual({ status: 'pending' });
    await h.redis.set(loginDeliveryKey(second), 'failed', 'EX', 180);
    expect(await status(second)).toEqual({ status: 'failed' });
    await h.db.email_messages.update({ where: { id: row.id }, data: { status: 'delivered' } });
    expect(await status(receipt)).toEqual({ status: 'delivered' });
    await h.redis.del(loginDeliveryKey(receipt));
    expect(await status(receipt)).toEqual({ status: 'pending' });
    expect((await browser.request('POST', '/v1/auth/email-link/status', { email })).statusCode).toBe(422);
  });

  it('verwirft fremde Ziele und übernimmt die Sprache des Browsers', async () => {
    await h
      .browser()
      .request(
        'POST',
        '/v1/auth/email-link',
        { email: 'ziel@example.com', redirect_path: '//fremd.example' },
        { 'accept-language': 'en-GB,de;q=0.5' },
      );
    expect(h.emails.at(-1)).toEqual({ email: 'ziel@example.com', redirect_path: null, locale: 'en' });
  });

  it('verlangt die Rechenaufgabe und nimmt jede Lösung nur einmal', async () => {
    const send = (proof?: string, more = {}) =>
      h
        .browser()
        .request(
          'POST',
          '/v1/auth/email-link',
          { email: 'mensch@example.com', ...more },
          { [PROOF_HEADER]: proof },
        );
    expect(code(await send())).toEqual([403, 'proof_missing']);
    const proof = await solveProof('/auth/email-link');
    expect((await send(proof)).statusCode).toBe(202);
    expect(code(await send(proof))).toEqual([403, 'proof_missing']);
    expect(code(await send(await solveProof('/auth/email-link', Date.now() - 11 * 60_000)))[0]).toBe(403);

    // In die Falle geht nur ein Programm. Es merkt nichts, und es geht keine E-Mail weg.
    const before = h.emails.length;
    expect((await send(undefined, { website: 'https://werbung.example' })).statusCode).toBe(202);
    expect(h.emails).toHaveLength(before);
  });

  it('begrenzt Anfragen je Adresse über alle Browser', async () => {
    const send = () => h.browser().request('POST', '/v1/auth/email-link', { email: 'flut@example.com' });
    for (let i = 0; i < 5; i++) expect((await send()).statusCode).toBe(202);
    const blocked = await send();
    expect(code(blocked)).toEqual([429, 'too_many_requests']);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('begrenzt Anfragen je IP', async () => {
    const client = h.browser();
    // Das IP-Limit greift vor der Bot-Prüfung. Auch Anfragen ohne Lösung zählen mit.
    for (let i = 0; i < 9; i++) {
      const response = await client.request(
        'POST',
        '/v1/auth/email-link',
        { email: `ip${i}@example.com` },
        { [PROOF_HEADER]: undefined },
      );
      expect(code(response)).toEqual([403, 'proof_missing']);
    }
    const send = (email: string) => client.request('POST', '/v1/auth/email-link', { email });
    expect((await send('ip9@example.com')).statusCode).toBe(202);
    expect(code(await send('ip10@example.com'))).toEqual([429, 'too_many_requests']);
  });

  it('zählt Lesen und Ändern je IP getrennt', async () => {
    const client = h.browser();
    const run = async (n: number, method: 'GET' | 'POST', path: string) => {
      const results = await Promise.all(Array.from({ length: n }, () => client.request(method, path)));
      return results.filter((r) => r.statusCode === 429).length;
    };
    expect(await run(301, 'GET', '/v1/me')).toBe(0);
    expect(await run(300, 'POST', '/v1/posts')).toBe(0);
    expect(await run(1, 'POST', '/v1/posts')).toBe(1);
    expect(await run(1, 'GET', '/v1/me')).toBe(0);
  });

  it('meldet ungültige Eingaben je Feld', async () => {
    const response = await h.browser().request('POST', '/v1/auth/email-link', { email: 'kein-at' });
    expect(response.statusCode).toBe(422);
    expect(response.json().errors[0].field).toBe('email');
  });
});

describe('Link einlösen', () => {
  it('legt ein Konto an und startet eine Sitzung mit sicheren Cookies', async () => {
    const client = h.browser();
    const token = await h.createLink('neu@example.com');
    const response = await client.request('POST', '/v1/auth/email-link/verify', { token });
    expect(response.json()).toMatchObject({
      email: 'neu@example.com',
      email_verified: true,
      mfa_required: false,
    });
    expect(response.cookies.find((c) => c.name === 'session')).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      path: '/',
    });
    expect((await client.request('GET', '/v1/me')).statusCode).toBe(200);
    const user = await h.db.users.findUniqueOrThrow({ where: { email: 'neu@example.com' } });
    expect(user.age_confirmed_at).not.toBeNull();
  });

  it('gilt nur einmal, auch bei gleichzeitigen Anfragen', async () => {
    const token = await h.createLink('einmal@example.com');
    const verify = () => h.browser().request('POST', '/v1/auth/email-link/verify', { token });
    const statuses = (await Promise.all([verify(), verify(), verify()])).map((r) => r.statusCode);
    expect(statuses.sort()).toEqual([200, 422, 422]);
  });

  it('lehnt abgelaufene Links und Links für andere Zwecke ab', async () => {
    const expired = await h.createLink('x@example.com', { expires_at: new Date(Date.now() - 1000) });
    const guardian = await h.createLink('x@example.com', { purpose: 'guardian_consent' });
    for (const token of [expired, guardian, 'erfunden']) {
      const response = await h.browser().request('POST', '/v1/auth/email-link/verify', { token });
      expect(code(response)).toEqual([422, 'link_invalid']);
    }
  });

  it('macht aus einem Gastkonto ein volles Konto', async () => {
    const guest = await h.db.users.create({ data: { email: 'gast@example.com', is_guest: true } });
    const token = await h.createLink('gast@example.com', { purpose: 'guest_access' });
    const response = await h.browser().request('POST', '/v1/auth/email-link/verify', { token });
    expect(response.json()).toMatchObject({ id: guest.id, email_verified: true });
    expect((await h.db.users.findUniqueOrThrow({ where: { id: guest.id } })).is_guest).toBe(false);
  });

  it('lässt gesperrte Konten weder hinein noch weiterarbeiten', async () => {
    const client = await h.signIn('gesperrt@example.com');
    await h.db.users.update({ where: { id: client.user.id }, data: { status: 'suspended' } });
    expect((await client.request('GET', '/v1/me')).statusCode).toBe(401);
    const token = await h.createLink('gesperrt@example.com');
    const response = await h.browser().request('POST', '/v1/auth/email-link/verify', { token });
    expect(code(response)).toEqual([403, 'account_unavailable']);
  });
});

describe('Schutz vor fremden Seiten', () => {
  it('lehnt schreibende Anfragen mit fremder Herkunft ab', async () => {
    const response = await h
      .browser()
      .request(
        'POST',
        '/v1/auth/email-link',
        { email: 'a@example.com' },
        { origin: 'https://fremd.example' },
      );
    expect(code(response)).toEqual([403, 'origin_mismatch']);
  });

  it('verlangt das Merkmal der eigenen Sitzung', async () => {
    const a = await h.signIn('csrf-a@example.com');
    const b = await h.signIn('csrf-b@example.com');
    const patch = (token?: string) =>
      a.request('PATCH', '/v1/me', { display_name: 'A' }, { 'x-csrf-token': token });
    expect(code(await patch(undefined))).toEqual([403, 'csrf_token_invalid']);
    expect(code(await patch(b.cookies.csrf))).toEqual([403, 'csrf_token_invalid']);
    expect((await patch(a.cookies.csrf)).statusCode).toBe(200);
  });
});
