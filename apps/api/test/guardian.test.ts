import { createToken, hashToken } from '@aera/core/tokens';
import Stripe from 'stripe';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { IdentityCheck } from '../src/lib/identity';
import { code, createHarness, WEBHOOK_SECRET, type Harness } from './harness';

let h: Harness;
const checks: Parameters<IdentityCheck['start']>[0][] = [];
beforeAll(async () => {
  h = await createHarness({
    identity: {
      async start(input) {
        checks.push(input);
        return { reference: 'vs_1', url: 'https://verify.stripe.com/start/1' };
      },
    },
  });
});
afterAll(() => h?.close());

const birthYear = (age: number) => `${new Date().getUTCFullYear() - age}-01-01`;
async function minor(handle: string) {
  const client = await h.signIn(`${handle}@example.com`);
  const input = { name: 'Lea', handle, birth_date: birthYear(17) };
  const response = await client.request('PUT', '/v1/onboarding/steps/1', input);
  expect(response.json()).toMatchObject({ step: 2, guardian_consent_status: 'required' });
  return { ...client, input };
}
const ask = (client: Awaited<ReturnType<typeof minor>>, guardian_email = 'eltern@example.com') =>
  client.request('POST', '/v1/creators/me/guardian-consent', {
    guardian_name: 'Andrea Vale',
    guardian_email,
  });

/** Was sonst der Worker beim Versand tut. */
async function linkFor(consentId: string) {
  const token = createToken();
  await h.db.login_tokens.create({
    data: {
      email: 'eltern@example.com',
      token_hash: hashToken(token),
      purpose: 'guardian_consent',
      guardian_consent_id: consentId,
      expires_at: new Date(Date.now() + 60_000),
    },
  });
  return token;
}
const status = async (client: Awaited<ReturnType<typeof minor>>) =>
  (await client.request('GET', '/v1/onboarding')).json().guardian_consent_status;

it('hält Minderjährige an, bis die Anfrage verschickt ist', async () => {
  const client = await minor('lea-eins');
  const step2 = () => client.request('PUT', '/v1/onboarding/steps/2', { creator_types: [] });
  expect(code(await step2())).toEqual([409, 'guardian_consent_required']);
  expect(code(await client.request('GET', '/v1/creators/me/guardian-consent'))).toEqual([404, 'not_found']);

  const own = await ask(client, 'Lea-Eins@example.com');
  expect([own.statusCode, own.json().errors[0].code]).toEqual([422, 'own_email']);
  const sent = await ask(client);
  expect(sent.statusCode).toBe(201);
  expect(h.jobs.at(-1)).toEqual(['guardian', sent.json().id]);
  expect((await step2()).statusCode).toBe(200);
  expect(await status(client)).toBe('requested');

  // Gleiche Adresse: erneut senden. Andere Adresse: neue Anfrage, der alte Link gilt nicht mehr.
  expect((await ask(client)).json().id).toBe(sent.json().id);
  const old = await linkFor(sent.json().id);
  const other = await ask(client, 'andere@example.com');
  expect(other.json().id).not.toBe(sent.json().id);
  const view = await h.browser().request('POST', '/v1/guardian-consents/view', { token: old });
  expect(code(view)).toEqual([422, 'link_invalid']);

  // Mit korrigiertem Geburtsdatum entfällt die Anfrage.
  await client.request('PUT', '/v1/onboarding/steps/1', { ...client.input, birth_date: birthYear(30) });
  expect(await status(client)).toBe('not_required');
  expect(code(await ask(client))).toEqual([409, 'guardian_not_required']);
});

it('führt bei Zustimmung zur Ausweisprüfung und erteilt noch nichts', async () => {
  const client = await minor('lea-zwei');
  const { id } = (await ask(client)).json();
  const token = await linkFor(id);
  const guardian = h.browser();
  expect((await guardian.request('POST', '/v1/guardian-consents/view', { token })).json()).toEqual({
    creator_name: 'Lea',
    handle: 'lea-zwei',
    terms_url: 'https://aera.example/nutzungsbedingungen',
    status: 'requested',
  });
  const grant = () => guardian.request('POST', '/v1/guardian-consents/decide', { token, decision: 'grant' });
  expect((await grant()).json()).toEqual({
    status: 'identity_check_required',
    identity_check_url: 'https://verify.stripe.com/start/1',
  });
  expect(await status(client)).toBe('requested');
  // Wer die Prüfung abbricht, kann mit demselben Link weitermachen.
  expect((await grant()).statusCode).toBe(200);
  expect(checks.at(-1)).toMatchObject({ consentId: id, reference: 'vs_1' });
});

it('hält eine Ablehnung fest und lässt danach neu fragen', async () => {
  const client = await minor('lea-drei');
  const token = await linkFor((await ask(client)).json().id);
  const decide = (decision: string) =>
    h.browser().request('POST', '/v1/guardian-consents/decide', { token, decision });
  expect((await decide('decline')).json()).toEqual({ status: 'declined', identity_check_url: null });
  expect(await status(client)).toBe('declined');
  expect(code(await decide('grant'))).toEqual([422, 'link_invalid']);
  expect((await ask(client)).statusCode).toBe(201);
  expect(await status(client)).toBe('requested');
});

it('meldet mit dem Link der Vertretung niemanden an', async () => {
  const client = await minor('lea-vier');
  const token = await linkFor((await ask(client)).json().id);
  const response = await h.browser().request('POST', '/v1/auth/email-link/verify', { token });
  expect(code(response)).toEqual([422, 'link_invalid']);
});

it('nimmt Ereignisse von Stripe nur mit gültiger Signatur und nur einmal an', async () => {
  const payload = JSON.stringify({ id: 'evt_1', type: 'identity.verification_session.verified', data: {} });
  const send = (signature: string) =>
    h.browser().request('POST', '/webhooks/stripe', payload, {
      'content-type': 'application/json',
      'stripe-signature': signature,
      origin: undefined,
    });
  const signed = Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  expect((await send('t=1,v1=falsch')).statusCode).toBe(401);
  expect((await send(signed)).statusCode).toBe(200);
  expect((await send(signed)).statusCode).toBe(200);
  const rows = await h.db.webhook_events.findMany();
  expect(rows).toMatchObject([{ event_id: 'evt_1', status: 'received' }]);
  await h.db.webhook_events.updateMany({ data: { status: 'processed' } });
  const before = h.jobs.length;
  expect((await send(signed)).statusCode).toBe(200);
  expect(h.jobs).toHaveLength(before);
});
