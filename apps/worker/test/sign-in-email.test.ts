import { hashToken } from '@aera/core/tokens';
import { createDb, type Db } from '@aera/db';
import { createTestDatabase } from '@aera/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Mail } from '../src/mailer';
import { sendSignInEmail } from '../src/sign-in-email';

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: Db;
const sent: Mail[] = [];
const deps = () => ({
  db,
  webOrigin: 'https://aera.example',
  sendMail: async (mail: Mail) => `id-${sent.push(mail)}`,
});
beforeAll(async () => {
  database = await createTestDatabase();
  db = createDb(database.url);
}, 60_000);
afterAll(async () => {
  await db?.$disconnect();
  await database?.drop();
});

it('verschickt einen Link, dessen Token nur als Hash gespeichert ist', async () => {
  const job = { email: 'neu@example.com', redirect_path: '/konto?a=1&b=2', locale: 'de' };
  expect(await sendSignInEmail(deps(), job)).toBe('sent');

  const url = new URL(sent.at(-1)!.text.match(/https:\S+/)![0]);
  expect(url.origin + url.pathname).toBe('https://aera.example/anmelden/link');
  expect(sent.at(-1)!.html).toContain(`href="${url.href.replaceAll('&', '&#38;')}"`);
  expect(url.searchParams.get('weiter')).toBe('/konto?a=1&b=2');
  const link = await db.login_tokens.findFirstOrThrow({ where: { email: 'neu@example.com' } });
  expect(link.token_hash).toEqual(hashToken(url.hash.slice(1)));
  expect(link.expires_at.getTime()).toBeLessThanOrEqual(Date.now() + 15 * 60_000);
  expect(await db.email_messages.findFirstOrThrow({ where: { to_email: 'neu@example.com' } })).toMatchObject({
    status: 'sent',
    kind: 'sign_in',
  });
});

it('verschickt den Anmeldelink für neue Konten in der erkannten Sprache', async () => {
  for (const locale of ['fr', 'es', 'it', 'nl', 'pt']) {
    const job = { email: `new-${locale}@example.com`, redirect_path: null, locale };
    await sendSignInEmail(deps(), job);
    const mail = sent.at(-1)!;
    expect(mail.html).toContain(`<html lang="${locale}">`);
    expect(mail.text).toContain('15');
    expect(mail.text).toContain('https://aera.example/anmelden/link#');
    expect(mail.subject).not.toBe('Your sign-in link');
  }
});

it('nutzt die Sprache des Kontos', async () => {
  await db.users.create({ data: { email: 'en@example.com', locale: 'en' } });
  await sendSignInEmail(deps(), { email: 'en@example.com', redirect_path: null, locale: 'de' });
  expect(sent.at(-1)!.subject).toBe('Your sign-in link');
});

it('schreibt nicht an gesperrte Adressen', async () => {
  await db.email_suppressions.create({ data: { email: 'weg@example.com', reason: 'bounce' } });
  const before = sent.length;
  const job = { email: 'weg@example.com', redirect_path: null, locale: 'de' };
  expect(await sendSignInEmail(deps(), job)).toBe('suppressed');
  expect(sent).toHaveLength(before);
});

it('hält einen gescheiterten Versand fest und meldet ihn der Warteschlange', async () => {
  const failing = { ...deps(), sendMail: () => Promise.reject(new Error('SMTP')) };
  const job = { email: 'kaputt@example.com', redirect_path: null, locale: 'de' };
  await expect(sendSignInEmail(failing, job)).rejects.toThrow('SMTP');
  expect(
    await db.email_messages.findFirstOrThrow({ where: { to_email: 'kaputt@example.com' } }),
  ).toMatchObject({
    status: 'failed',
  });
});
