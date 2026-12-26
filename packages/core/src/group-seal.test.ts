import { expect, it } from 'vitest';
import {
  backupIdentity,
  importIdentity,
  newIdentity,
  openSeal,
  registration,
  seal,
  verifyRegistration,
  verifySeal,
  type Binding,
} from './group-seal';

const context: Binding = {
  group: crypto.randomUUID(),
  post: crypto.randomUUID(),
  action: 'post',
  creator: true,
  reply: null,
  revision: 0,
};
const content = { body: 'Grüsse aus Zürich 🏔️', files: [] };

it('bindet die Registrierung an Konto und vorherige Schlüsselgeneration', async () => {
  const key = await newIdentity();
  const req = await registration(key, crypto.randomUUID(), null);
  await verifyRegistration(req);
  await expect(verifyRegistration({ ...req, owner: crypto.randomUUID() })).rejects.toThrow();
  await expect(verifyRegistration({ ...req, previous: key.public.kid })).rejects.toThrow();
});

it('öffnet Einzel- und Gruppennachrichten ausschliesslich mit Empfängerschlüssel und passendem Kontext', async () => {
  const [creator, fan, other] = await Promise.all([newIdentity(), newIdentity(), newIdentity()]);
  for (const members of [[creator], [creator, fan]]) {
    const message = await seal(
      creator,
      members.map((k) => k.public),
      context,
      content,
    );
    expect((await verifySeal(message, creator.public)).recipients).toEqual(members.map((k) => k.public.kid));
    for (const recipient of members)
      expect(await openSeal(recipient, creator.public, context, message)).toMatchObject(content);
    await expect(openSeal(other, creator.public, context, message)).rejects.toThrow();
    await expect(openSeal(creator, other.public, context, message)).rejects.toThrow();
    for (const change of [
      { group: crypto.randomUUID() },
      { post: crypto.randomUUID() },
      { creator: false },
      { reply: 1 },
      { revision: 1 },
      { action: 'reaction' as const },
    ]) {
      await expect(openSeal(creator, creator.public, { ...context, ...change }, message)).rejects.toThrow();
    }
  }
});

it('importiert nur die passende verschlüsselte Sicherung und kann damit lesen und signieren', async () => {
  const [from, to] = await Promise.all([newIdentity(), newIdentity()]);
  const password = 'Ein langes Testpasswort';
  const value = await seal(from, [from.public, to.public], context, content);
  const backup = await backupIdentity(to, password);
  await expect(importIdentity(backup, 'Ein falsches Passwort', to.public)).rejects.toThrow();
  await expect(importIdentity(backup, password, from.public)).rejects.toThrow();
  const restored = await importIdentity(backup, password, to.public);
  expect(await openSeal(restored, from.public, context, value)).toMatchObject(content);
  const answer = { ...context, post: crypto.randomUUID(), creator: false, reply: 1 };
  expect(
    await openSeal(from, to.public, answer, await seal(restored, [from.public, to.public], answer, content)),
  ).toMatchObject(content);
});
