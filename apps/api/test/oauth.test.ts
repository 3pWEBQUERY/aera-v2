import { createHash, generateKeyPairSync } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { decodeJwt, exportJWK, SignJWT } from 'jose';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createOAuthProviders } from '../src/lib/oauth';
import { createHarness, ORIGIN, type Harness } from './harness';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const appleKey = generateKeyPairSync('ec', { namedCurve: 'P-256' });

/** Nachgebauter Anbieter mit Token- und Schlüssel-Adresse. */
let server: Server;
let issuer: string;
let claims: Record<string, unknown> = {};
let tokenRequest: URLSearchParams;
const revoked: string[] = [];
let h: Harness;

beforeAll(async () => {
  server = createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/jwks') {
      res.end(JSON.stringify({ keys: [{ ...(await exportJWK(publicKey)), kid: 'k', alg: 'RS256' }] }));
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    if (req.url === '/revoke') {
      revoked.push(new URLSearchParams(body).get('token')!);
      res.end();
      return;
    }
    tokenRequest = new URLSearchParams(body);
    const id_token = await new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'k' })
      .setIssuer(issuer)
      .setAudience((claims.aud as string) ?? tokenRequest.get('client_id')!)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);
    res.end(JSON.stringify({ id_token, refresh_token: `token-${claims.sub as string}` }));
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const endpoints = {
    issuer,
    authorize: `${issuer}/authorize`,
    token: `${issuer}/token`,
    jwks: `${issuer}/jwks`,
    revoke: `${issuer}/revoke`,
  };
  h = await createHarness({
    oauth: (env) =>
      createOAuthProviders(
        {
          ...env,
          APPLE_CLIENT_ID: 'apple-client',
          APPLE_TEAM_ID: 'team',
          APPLE_KEY_ID: 'key',
          APPLE_PRIVATE_KEY: appleKey.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
        },
        { google: endpoints, apple: endpoints },
      ),
  });
});
afterAll(async () => {
  await h?.close();
  server?.close();
});

async function start(provider: 'google' | 'apple', client = h.browser()) {
  const response = await client.request('GET', `/v1/auth/oauth/${provider}/start?redirect_path=/ziel`);
  expect(response.statusCode).toBe(302);
  const sent = new URL(response.headers.location!).searchParams;
  return { client, response, sent, state: sent.get('state')!, nonce: sent.get('nonce')! };
}
async function google(identity: Record<string, unknown>, client = h.browser()) {
  const { state, nonce } = await start('google', client);
  claims = { nonce, email_verified: true, ...identity };
  return client.request('GET', `/v1/auth/oauth/google/callback?state=${state}&code=c`);
}

it('meldet mit Google an, legt das Konto an und nutzt PKCE', async () => {
  const { client, sent, state, nonce } = await start('google');
  claims = { sub: 'g1', nonce, email: 'Neu@gmail.com', email_verified: true };
  const done = await client.request('GET', `/v1/auth/oauth/google/callback?state=${state}&code=c`);
  expect(done.headers.location).toBe(`${ORIGIN}/ziel`);
  const challenge = createHash('sha256').update(tokenRequest.get('code_verifier')!).digest('base64url');
  expect(challenge).toBe(sent.get('code_challenge'));
  expect((await client.request('GET', '/v1/me')).json()).toMatchObject({ email: 'neu@gmail.com' });
});

it('erkennt das Konto an der Kennung, auch wenn die E-Mail wechselt', async () => {
  const first = h.browser();
  await google({ sub: 'g2', email: 'alt@gmail.com' }, first);
  const second = h.browser();
  await google({ sub: 'g2', email: 'anders@gmail.com' }, second);
  expect((await second.request('GET', '/v1/me')).json().id).toBe(
    (await first.request('GET', '/v1/me')).json().id,
  );
});

it('schickt einen Link, wenn der Anbieter das Postfach nicht selbst betreibt', async () => {
  const { user } = await h.signIn('person@firma.example');
  const client = h.browser();
  const response = await google({ sub: 'g3', email: 'person@firma.example' }, client);
  expect(response.headers.location).toBe(`${ORIGIN}/anmelden?gesendet=1`);
  expect(client.cookies.session).toBeUndefined();
  expect(h.emails.at(-1)).toMatchObject({ email: 'person@firma.example', redirect_path: '/ziel' });
  expect(await h.db.oauth_accounts.count({ where: { user_id: user.id } })).toBe(0);
});

it('verbindet Konten von Google Workspace mit dem bestehenden Konto', async () => {
  const { user } = await h.signIn('chef@betrieb.example');
  await google({ sub: 'g4', email: 'chef@betrieb.example', hd: 'betrieb.example' });
  expect(await h.db.oauth_accounts.count({ where: { user_id: user.id } })).toBe(1);
});

it.each([
  ['falsche nonce', { sub: 'x', nonce: 'falsch', email: 'x@gmail.com' }, 'anbieter'],
  ['fremde Zielgruppe', { sub: 'x', aud: 'andere-app', email: 'x@gmail.com' }, 'anbieter'],
  ['unbestätigte E-Mail', { sub: 'x', email: 'x@gmail.com', email_verified: false }, 'email_fehlt'],
])('weist ab: %s', async (_name, identity, reason) => {
  const client = h.browser();
  const response = await google(identity, client);
  expect(response.headers.location).toBe(`${ORIGIN}/anmelden?fehler=${reason}`);
  expect(client.cookies.session).toBeUndefined();
});

it('nimmt die Rückkehr nur im selben Browser und nur einmal an', async () => {
  const { client, state, nonce } = await start('google');
  claims = { sub: 'g5', nonce, email: 'g5@gmail.com', email_verified: true };
  const url = `/v1/auth/oauth/google/callback?state=${state}&code=c`;
  const expired = `${ORIGIN}/anmelden?fehler=abgelaufen`;
  expect((await h.browser().request('GET', url)).headers.location).toBe(expired);
  const cookies = { ...client.cookies };
  expect((await client.request('GET', url)).headers.location).toBe(`${ORIGIN}/ziel`);
  Object.assign(client.cookies, cookies);
  expect((await client.request('GET', url)).headers.location).toBe(expired);
});

it('nimmt das Formular von Apple an, obwohl es von aussen kommt', async () => {
  const { client, response, sent, state, nonce } = await start('apple');
  expect(sent.get('response_mode')).toBe('form_post');
  expect(response.cookies[0]).toMatchObject({ sameSite: 'None', secure: true, httpOnly: true });
  claims = { sub: 'a1', nonce, email: 'abc@privaterelay.appleid.com', email_verified: 'true' };
  const done = await client.request(
    'POST',
    '/v1/auth/oauth/apple/callback',
    new URLSearchParams({ state, code: 'c' }).toString(),
    { origin: 'https://appleid.apple.com', 'content-type': 'application/x-www-form-urlencoded' },
  );
  expect(done.headers.location).toBe(`${ORIGIN}/ziel`);
  expect(decodeJwt(tokenRequest.get('client_secret')!)).toMatchObject({
    iss: 'team',
    sub: 'apple-client',
    aud: 'https://appleid.apple.com',
  });
});

it('führt aus dem Popup auf die Seite, die es schliesst', async () => {
  const client = h.browser();
  const begin = async () => {
    const { headers } = await client.request('GET', '/v1/auth/oauth/apple/start?redirect_path=/ziel&popup=1');
    const sent = new URL(headers.location!).searchParams;
    return { state: sent.get('state')!, nonce: sent.get('nonce')! };
  };
  const callback = async (query: Record<string, string>) =>
    (await client.request('GET', `/v1/auth/oauth/apple/callback?${new URLSearchParams(query).toString()}`))
      .headers.location;
  const { state, nonce } = await begin();
  claims = { sub: 'a-popup', nonce, email: 'popup@icloud.com', email_verified: 'true' };
  expect(await callback({ state, code: 'c' })).toBe(`${ORIGIN}/anmelden/fertig?weiter=%2Fziel`);
  const failed = (code: string) =>
    `${ORIGIN}/anmelden/fertig?weiter=${encodeURIComponent(`/anmelden?fehler=${code}`)}`;
  expect(await callback({ state, code: 'c' })).toBe(failed('abgelaufen'));
  const cancelled = await begin();
  expect(await callback({ state: cancelled.state, error: 'user_cancelled_authorize' })).toBe(
    failed('abgebrochen'),
  );
});

async function apple(identity: Record<string, unknown>) {
  const { client, state, nonce } = await start('apple');
  claims = { nonce, email_verified: 'true', ...identity };
  const done = await client.request(
    'POST',
    '/v1/auth/oauth/apple/callback',
    new URLSearchParams({ state, code: 'c' }).toString(),
    { origin: 'https://appleid.apple.com', 'content-type': 'application/x-www-form-urlencoded' },
  );
  return { client, done };
}
const notify = async (events: unknown, aud = 'apple-client') =>
  h.browser().request('POST', '/v1/auth/oauth/apple/notifications', {
    payload: await new SignJWT({ events })
      .setProtectedHeader({ alg: 'RS256', kid: 'k' })
      .setIssuer(issuer)
      .setAudience(aud)
      .setIssuedAt()
      .sign(privateKey),
  });

it('behält nur das Token von Apple, und zwar verschlüsselt', async () => {
  await apple({ sub: 'a2', email: 'a2@icloud.com' });
  const row = await h.db.oauth_accounts.findFirstOrThrow({ where: { subject: 'a2' } });
  expect(Buffer.from(row.refresh_token_encrypted!).toString('latin1')).not.toContain('token-a2');
  await google({ sub: 'g7', email: 'g7@gmail.com' });
  expect(await h.db.oauth_accounts.findFirst({ where: { subject: 'g7' } })).toMatchObject({
    refresh_token_encrypted: null,
  });
});

it('gibt den Zugang bei Apple zurück, wenn daraus keine Verknüpfung wird', async () => {
  const { done } = await apple({ sub: 'a3', email: 'person@firma.example' });
  expect(done.headers.location).toBe(`${ORIGIN}/anmelden?gesendet=1`);
  expect(revoked).toEqual(['token-a3']);
});

it('meldet ab, wenn jemand die Verbindung bei Apple trennt', async () => {
  const { client } = await apple({ sub: 'a4', email: 'a4@icloud.com' });
  const status = async () => (await client.request('GET', '/v1/me')).statusCode;
  const event = { type: 'consent-revoked', sub: 'a4', event_time: 1 };
  expect((await notify(event, 'andere-app')).statusCode).toBe(401);
  expect((await notify({ ...event, type: 'email-disabled' })).statusCode).toBe(200);
  expect((await notify('kein JSON')).statusCode).toBe(401);
  expect(await status()).toBe(200);
  // Apple verschickt die Angaben auch als Text.
  expect((await notify(JSON.stringify(event))).statusCode).toBe(200);
  expect(await status()).toBe(401);
  expect(await h.db.oauth_accounts.count({ where: { subject: 'a4' } })).toBe(0);
  expect(await h.db.users.count({ where: { email: 'a4@icloud.com', status: 'active' } })).toBe(1);
  expect((await notify(event)).statusCode).toBe(200);
});

it('meldet einen Abbruch als Abbruch', async () => {
  const { client, state } = await start('google');
  const response = await client.request(
    'GET',
    `/v1/auth/oauth/google/callback?state=${state}&error=access_denied`,
  );
  expect(response.headers.location).toBe(`${ORIGIN}/anmelden?fehler=abgebrochen`);
});

it('führt bei eingerichtetem zweitem Faktor zur Bestätigung', async () => {
  const client = h.browser();
  await google({ sub: 'g6', email: 'g6@gmail.com' }, client);
  const { id } = (await client.request('GET', '/v1/me')).json();
  await h.db.mfa_factors.create({
    data: { user_id: id, kind: 'totp', secret_encrypted: new Uint8Array(1), confirmed_at: new Date() },
  });
  const response = await google({ sub: 'g6', email: 'g6@gmail.com' });
  expect(response.headers.location).toBe(`${ORIGIN}/anmelden/bestaetigen?weiter=%2Fziel`);
});

it('nennt die eingerichteten Anbieter', async () => {
  expect((await h.browser().request('GET', '/v1/auth/providers')).json()).toEqual({
    apple: true,
    google: true,
  });
});

it.each(['apple', 'google'] as const)(
  'iOS über %s bindet die Sitzung an die App und akzeptiert den Code genau einmal',
  async (provider) => {
    const browser = h.browser();
    const app = h.browser();
    const verifier = 'v'.repeat(43);
    const state = 's'.repeat(43);
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const first = await browser.request(
      'GET',
      '/v1/auth/oauth/' + provider + '/start?ios_challenge=' + challenge + '&ios_state=' + state,
    );
    const sent = new URL(first.headers.location!).searchParams;
    const email = 'ios-' + provider + (provider === 'apple' ? '@icloud.com' : '@gmail.com');
    claims = { sub: 'ios-' + provider, nonce: sent.get('nonce'), email_verified: true, email };
    const answer =
      provider === 'apple'
        ? await browser.request(
            'POST',
            '/v1/auth/oauth/apple/callback',
            new URLSearchParams({ code: 'ok', state: sent.get('state')! }).toString(),
            { 'content-type': 'application/x-www-form-urlencoded', origin: issuer },
          )
        : await browser.request(
            'GET',
            '/v1/auth/oauth/google/callback?state=' + sent.get('state') + '&code=ok',
          );
    const target = new URL(answer.headers.location!);
    expect(target.protocol).toBe('com.ovateo.members.auth:');
    expect(target.host).toBe('signin');
    expect(target.searchParams.get('state')).toBe(state);
    expect(browser.cookies.session).toBeUndefined();
    const code = target.searchParams.get('code');
    const exchange = (input: string) =>
      app.request('POST', '/v1/auth/ios/exchange', { code, verifier: input });
    expect((await exchange('z'.repeat(43))).statusCode).toBe(401);
    expect((await exchange(verifier)).statusCode).toBe(204);
    expect(app.cookies.csrf).toBeTruthy();
    expect((await app.request('GET', '/v1/me')).json().email).toBe(email);
    expect((await exchange(verifier)).statusCode).toBe(401);
  },
);

async function nativeAppleChallenge(client = h.browser()) {
  const response = await client.request('POST', '/v1/auth/ios/apple/challenge', {});
  expect(response.statusCode).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  return { client, nonce: response.json().nonce as string };
}

it('nutzt beim nativen Apple-Login dieselbe Identität ohne Weiterleitung oder Browser-Cookie', async () => {
  const email = 'native-member@icloud.com';
  const sub = 'native-member';
  const web = await apple({ sub, email });
  const webUser = (await web.client.request('GET', '/v1/me')).json();
  const { client, nonce } = await nativeAppleChallenge();
  claims = { nonce, sub };
  const body = { code: 'native-code', nonce };
  const res = await client.request('POST', '/v1/auth/ios/apple', body);
  expect(res.statusCode).toBe(204);
  expect(res.headers.location).toBeUndefined();
  expect(tokenRequest.has('redirect_uri')).toBe(false);
  expect(tokenRequest.get('client_id')).toBe('com.ovateo.members');
  expect(decodeJwt(tokenRequest.get('client_secret')!).sub).toBe('com.ovateo.members');
  expect(client.cookies.csrf).toBeTruthy();
  expect((await client.request('GET', '/v1/me')).json()).toMatchObject({ email, id: webUser.id });
  expect((await h.browser().request('POST', '/v1/auth/ios/apple', body)).statusCode).toBe(401);
});

it('weist beim nativen Apple-Login eine falsche App-ID, eine fremde Nonce und ungültige Codes ab', async () => {
  for (const extra of [{ aud: 'apple-client' }, { nonce: 'falsch' }]) {
    const { client, nonce } = await nativeAppleChallenge();
    claims = { nonce, sub: 'native-wrong', email: 'wrong@icloud.com', email_verified: true, ...extra };
    const res = await client.request('POST', '/v1/auth/ios/apple', { code: 'test', nonce });
    expect(res.statusCode).toBe(401);
    expect(client.cookies.session).toBeUndefined();
  }
  const { client, nonce } = await nativeAppleChallenge();
  expect((await client.request('POST', '/v1/auth/ios/apple', { code: '', nonce })).statusCode).toBe(422);
});

it('fordert für eine unbekannte externe Apple-Mailadresse erst die Bestätigung per E-Mail an', async () => {
  const { client, nonce } = await nativeAppleChallenge();
  claims = { nonce, sub: 'native-link', email: 'native@firma.example', email_verified: true };
  expect((await client.request('POST', '/v1/auth/ios/apple', { code: 'test', nonce })).statusCode).toBe(202);
  expect(client.cookies.session).toBeUndefined();
  expect(revoked.at(-1)).toBe('token-native-link');
});
