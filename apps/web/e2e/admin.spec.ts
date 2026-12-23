import { execFileSync } from 'node:child_process';
import type { Page } from '@playwright/test';
import { DATABASE_URL } from '../playwright.config';
import {
  addAuthenticator,
  expect,
  expectAccessible,
  linkFor,
  newEmail,
  openArea,
  publishPage,
  shot,
  signIn,
  test,
} from './helpers';

const setRole = (role: string, email: string) =>
  execFileSync('node', ['dist/set-role.js', role, email], {
    cwd: '../api',
    env: { ...process.env, DATABASE_URL },
    encoding: 'utf8',
  });

/** Meldet einen Admin an. Der zweite Faktor kommt erst dazu, nachdem der Bereich ihn verlangt hat. */
async function openAdmin(page: Page) {
  const email = newEmail();
  await signIn(page, email);
  await expect(page).toHaveURL('/konto');
  expect((await page.goto('/admin'))!.status()).toBe(404);
  setRole('admin', email);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Zuerst ein zweiter Faktor' })).toBeVisible();
  await expectAccessible(page);
  await addAuthenticator(page);
  await page.getByRole('link', { name: 'Einrichten' }).click();
  const added = page.getByText('Dein Konto ist mit einem zweiten Faktor geschützt.');
  await expect(async () => {
    if (!(await added.isVisible())) await page.getByRole('button', { name: 'Passkey hinzufügen' }).click();
    await expect(added).toBeVisible({ timeout: 3000 });
  }).toPass();
  await page.getByRole('link', { name: 'Admin', exact: true }).click();
  await expect(page).toHaveURL('/admin/meldungen');
}

test('melden, sperren, aufheben und nachlesen', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const owner = await (await page.request.get('/v1/me')).json();

  // Ohne Konto, von der öffentlichen Seite aus.
  const visitor = await (await browser.newContext({ baseURL })).newPage();
  const address = `/c/${handle}/beitrag/hallo`;
  await visitor.goto(address);
  await visitor.getByRole('link', { name: 'Melden' }).click();
  await expect(visitor.getByText('Beitrag «Hallo»')).toBeVisible();
  await visitor.getByLabel('Verletzt mein Urheberrecht').check();
  await expectAccessible(visitor);
  await shot(visitor, '90-melden', true);
  await visitor.getByLabel('Wem gehört das Werk?').fill('Ada Vale');
  await visitor.getByLabel('Welches Werk ist es?').fill('Mein Gedicht «Hallo zusammen»');
  await visitor.getByLabel(/Ich bin sicher/).check();
  await visitor.getByLabel('Dein voller Name').fill('Ada Vale');
  await visitor.getByLabel('Deine E-Mail').fill('ada@example.com');
  await visitor.getByRole('button', { name: 'Meldung senden' }).click();
  await expect(visitor.getByRole('heading', { name: 'Danke für deine Meldung' })).toBeFocused();

  const staff = await (await browser.newContext({ baseURL })).newPage();
  await openAdmin(staff);
  // Andere Tests melden auch; diese Meldung findet sich über den Namen der Seite nicht eindeutig.
  const { items } = await (await staff.request.get('/v1/admin/reports?limit=100&category=copyright')).json();
  const report = items.find((item: { target: { url: string } }) => item.target?.url.includes(handle));
  await expectAccessible(staff);
  await shot(staff, '91-meldungen');
  await staff.goto(`/admin/meldungen/${report.id}`);
  await expect(staff.getByText('Hallo zusammen', { exact: true })).toBeVisible();
  await expect(staff.getByText('ada@example.com')).toBeVisible();
  await expect(async () => {
    await staff.getByRole('button', { name: 'Übernehmen' }).click();
    await expect(staff.getByText('Du hast die Meldung übernommen.')).toBeVisible({ timeout: 2000 });
  }).toPass();
  await staff.getByLabel('Beitrag sperren').check();
  await staff.getByRole('button', { name: 'Massnahme treffen' }).click();
  await expect(staff.getByText('Schreib eine Begründung.')).toBeVisible();
  await expectAccessible(staff);
  await staff.getByLabel('Begründung').fill('Der Text gehört Ada Vale.');
  await shot(staff, '92-meldung', true);
  await staff.getByRole('button', { name: 'Massnahme treffen' }).click();
  await expect(staff.getByText('Inhalt gesperrt')).toBeVisible();

  // Wirkt sofort, und der Creator erfährt den Grund.
  expect((await visitor.goto(address))!.status()).toBe(404);
  // Nach dem Link zur Anmeldung ist das die zweite Nachricht.
  await linkFor(owner.email, 2);
  await page.goto('/studio/beitraege');
  await expect(page.getByText('Gesperrt', { exact: true })).toBeVisible();

  await staff.getByRole('button', { name: /^Aufheben/ }).click();
  const dialog = staff.getByRole('dialog');
  await dialog.getByLabel('Begründung').fill('Ada hat zugestimmt.');
  await expectAccessible(staff);
  await dialog.getByRole('button', { name: 'Aufheben' }).click();
  await expect(dialog).toBeHidden();
  await expect(staff.getByText(/Ada hat zugestimmt/)).toBeVisible();
  expect((await visitor.goto(address))!.status()).toBe(200);

  await staff.goto('/admin/massnahmen');
  await expectAccessible(staff);
  await shot(staff, '93-massnahmen');
  await staff.goto('/admin/protokoll');
  await expect(staff.getByText('Der Text gehört Ada Vale.').first()).toBeVisible();
  await expectAccessible(staff);
  await shot(staff, '94-protokoll');
});

test('findet den Inhalt auch über eine eingegebene Adresse', async ({ page }) => {
  await page.goto('/melden');
  await expectAccessible(page);
  await page.getByLabel('Adresse der Seite oder des Beitrags').fill('https://example.com/irgendwo');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByText('Unter dieser Adresse gibt es bei aera nichts Öffentliches.')).toBeVisible();
});
