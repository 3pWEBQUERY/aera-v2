import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  newIdentity,
  pairingCode,
  receiveIdentity,
  registration,
  sendIdentity,
  verifyRegistration,
} from '@aera/core/group-seal';
import { createHarness, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());
const path = '/v1/inbox/sync';

it('bindet jede Freigabe an die Sitzung, das Konto, den Schlüssel und die einmalige Anfrage', async () => {
  const web = await h.signIn('sync@example.test');
  const phone = await h.signIn('sync@example.test');
  const stranger = await h.signIn('other@example.test');
  const owner = web.user.id;
  const original = await newIdentity();
  const device = await newIdentity();
  const body = { owner, kid: original.public.kid, target: device.public };
  expect(
    (await web.request('PUT', '/v1/inbox/key', await registration(original, owner, null))).statusCode,
  ).toBe(204);
  expect((await stranger.request('POST', path, body)).statusCode).toBe(404);
  const fake = { ...device.public, enc: original.public.enc };
  await expect(pairingCode(fake)).rejects.toThrow();
  expect((await phone.request('POST', path, { ...body, target: fake })).statusCode).toBe(422);
  const response = await phone.request('POST', path, body);
  expect(response.statusCode).toBe(200);
  const pending = response.json().pending;
  expect(pending).toEqual({ ...body, id: expect.any(String), mine: true, transfer: null });
  expect(await pairingCode(pending.target)).toMatch(/^[0-9A-F]{4}( [0-9A-F]{4}){3}$/);
  expect((await web.request('GET', path)).json().pending).toEqual({ ...pending, mine: false });
  expect((await stranger.request('GET', path)).json().pending).toBeNull();
  expect((await phone.request('POST', path, body)).statusCode).toBe(409);
  const url = path + '/' + pending.id;
  const transfer = await sendIdentity(original, pending);
  expect((await stranger.request('PUT', url, { transfer })).statusCode).toBe(404);
  expect((await phone.request('PUT', url, { transfer })).statusCode).toBe(409);
  expect((await web.request('PUT', url, { transfer: await sendIdentity(device, pending) })).statusCode).toBe(
    422,
  );
  expect(
    (
      await web.request('PUT', url, {
        transfer: await sendIdentity(original, { ...pending, id: crypto.randomUUID() }),
      })
    ).statusCode,
  ).toBe(422);
  expect((await web.request('PUT', url, { transfer })).statusCode).toBe(204);
  expect((await web.request('PUT', url, { transfer })).statusCode).toBe(409);
  expect((await web.request('GET', path)).json().pending).toBeNull();
  const wire = (await phone.request('GET', path)).json().pending.transfer;
  expect(wire).toBe(transfer);
  await expect(
    receiveIdentity(device, original.public, crypto.randomUUID(), pending.id, wire),
  ).rejects.toThrow();
  await expect(
    receiveIdentity(await newIdentity(), original.public, owner, pending.id, wire),
  ).rejects.toThrow();
  const restored = await receiveIdentity(device, original.public, owner, pending.id, wire);
  expect(restored.public).toEqual(original.public);
  await verifyRegistration(await registration(restored, owner, null));
  expect((await phone.request('DELETE', url)).statusCode).toBe(204);
  expect((await phone.request('GET', path)).json().pending).toBeNull();
  const next = (await phone.request('POST', path, body)).json().pending;
  expect((await web.request('PUT', path + '/' + next.id, { transfer })).statusCode).toBe(422);
  expect((await web.request('DELETE', path + '/' + next.id)).statusCode).toBe(204);
  expect((await phone.request('GET', path)).json().pending).toBeNull();
});
