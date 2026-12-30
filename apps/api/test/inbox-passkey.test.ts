import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { newIdentity, registration } from '@aera/core/group-seal';
import { rememberPasskey } from '../src/routes/inbox-passkey';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());

it('bindet die verschlüsselte Kopie an die aktuelle Sitzung, den Passkey, das Konto und den aktiven Schlüssel', async () => {
  const user = await h.signIn('inbox-passkey@example.test');
  const other = await h.signIn('inbox-passkey-other@example.test');
  const owner = user.user.id;
  const session = await h.db.sessions.findFirstOrThrow({ where: { user_id: owner } });
  const otherSession = await h.db.sessions.findFirstOrThrow({ where: { user_id: other.user.id } });
  const identity = await newIdentity();
  const path = '/v1/inbox/passkey';
  const register = '/v1/inbox/key';
  expect((await user.request('PUT', register, await registration(identity, owner, null))).statusCode).toBe(
    204,
  );
  const credential = randomBytes(24);
  const passkey = await h.db.passkeys.create({
    data: { user_id: owner, credential_id: credential, public_key: randomBytes(32) },
  });
  const body = {
    owner,
    credential: credential.toString('base64url'),
    kid: identity.public.kid,
    envelope: randomBytes(512).toString('base64url'),
  };
  expect((await user.request('GET', path)).statusCode).not.toBe(200);
  await rememberPasskey(h.app, session.id, passkey.id);
  await rememberPasskey(h.app, otherSession.id, passkey.id);
  expect((await other.request('GET', path)).statusCode).toBe(404);
  expect((await other.request('PUT', path, body)).statusCode).toBe(404);
  expect((await user.request('GET', path)).json().envelope).toBeNull();
  expect((await user.request('PUT', path, { ...body, credential: 'other' })).statusCode).toBe(404);
  expect((await user.request('PUT', path, { ...body, kid: 'x'.repeat(43) })).statusCode).toBe(409);
  expect((await user.request('PUT', path, body)).statusCode).toBe(204);
  await user.request('PUT', path, { ...body, envelope: 'a'.repeat(240) });
  const copy = await user.request('GET', path);
  expect(copy.headers['cache-control']).toBe('no-store');
  expect(copy.json().envelope).toBe(body.envelope);
  const next = await newIdentity();
  expect((await user.request('PUT', register, await registration(next, owner, body.kid))).statusCode).toBe(
    204,
  );
  expect((await user.request('GET', path)).json().envelope).toBeNull();
  expect((await user.request('PUT', path, body)).statusCode).toBe(409);
  await h.db.passkeys.delete({ where: { id: passkey.id } });
  expect(await h.db.inbox_passkey_copies.count({ where: { passkey_id: passkey.id } })).toBe(0);
  expect((await user.request('GET', path)).statusCode).toBe(404);
});
