import { randomBytes, randomInt } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';
import { MAIL_DIR } from '../playwright.config';

/** Jeder Test hat eine eigene IP-Adresse, damit sich die Anfragegrenzen nicht gegenseitig stören. */
export const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright verlangt hier ein zerlegtes Objekt
  extraHTTPHeaders: async ({}, use) => {
    await use({ 'x-forwarded-for': `10.${randomInt(255)}.${randomInt(255)}.${randomInt(1, 255)}` });
  },
});
export { expect };

export const newEmail = () => `e2e-${randomBytes(6).toString('hex')}@example.com`;

/** Wartet auf die n-te Nachricht an diese Adresse und gibt ihren Link zurück. */
export async function linkFor(email: string, count = 1): Promise<string> {
  let links: string[] = [];
  await expect
    .poll(
      async () => {
        const files = (await readdir(MAIL_DIR).catch(() => [])).sort();
        const mails = await Promise.all(
          files.map(async (f) =>
            JSON.parse((await readFile(join(MAIL_DIR, f), 'utf8').catch(() => '{}')) || '{}'),
          ),
        );
        links = mails.filter((m) => m.to === email).map((m) => m.text.match(/http\S+/)[0]);
        return links.length;
      },
      { timeout: 10_000 },
    )
    .toBeGreaterThanOrEqual(count);
  return links.at(-1)!;
}

export async function requestLink(page: Page, email: string) {
  await page.getByLabel('E-Mail').fill(email);
  await page.getByRole('button', { name: 'Link schicken' }).click();
  await expect(page.getByRole('heading', { name: 'Schau in dein Postfach' })).toBeFocused();
}

export async function signIn(page: Page, email: string, count = 1) {
  await page.goto('/anmelden');
  await requestLink(page, email);
  await page.goto(await linkFor(email, count));
}

export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  // Nichts ragt seitlich hinaus.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

/** Geräteinterner Passkey-Speicher, wie ihn ein Telefon oder Laptop hat. */
export async function addAuthenticator(page: Page) {
  const client = await page.context().newCDPSession(page);
  await client.send('WebAuthn.enable');
  await client.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}
