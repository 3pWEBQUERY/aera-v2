import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MAIL_DIR } from '../playwright.config';
import { expect, expectAccessible, openArea, openVisitor, publishPage, shot, test } from './helpers';

test('lässt Besucher einen Termin buchen und wieder absagen', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/studio/links');
  const dialog = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Baustein hinzufügen' }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await dialog.getByRole('button', { name: /^Terminbuchung/ }).click();
  await page.getByLabel('Ort oder Link (freiwillig)').fill('https://meet.example/mira');
  const saved = page.waitForResponse(
    (r) =>
      r.url().includes('/pages/links') && r.ok() && Boolean(r.request().postData()?.includes('"minutes":60')),
  );
  await page.getByLabel('Dauer').selectOption({ label: '60 Minuten' });
  await saved;
  await page.evaluate(() => scrollTo(0, 0));
  await expectAccessible(page);
  await shot(page, '101-termine-baustein', true);

  const visitor = await openVisitor(browser, baseURL);
  await visitor.goto(`http://kurz.test:${new URL(baseURL!).port}/${handle}`);
  const form = visitor.getByRole('dialog');
  await expect(async () => {
    await visitor.getByRole('button', { name: 'Termin buchen' }).click({ timeout: 1000 });
    await expect(form).toBeVisible({ timeout: 1000 });
  }).toPass();
  const times = form.getByRole('group', { name: 'Uhrzeit' }).getByRole('button');
  await form.getByRole('radio').nth(2).check({ force: true });
  await expect(times.first()).toBeVisible();
  await expectAccessible(visitor);
  await shot(visitor, '101-termine-zeit');
  const count = await times.count();
  await times.first().click();
  await form.getByRole('button', { name: 'Termin buchen' }).click();
  await expect(form.getByText('Gib deinen Namen ein.')).toBeVisible();
  await form.getByLabel('Dein Name').fill('Lea Meier');
  await expect(form.getByText('Gib deinen Namen ein.')).toBeHidden();
  const email = `lea-${handle}@example.com`;
  await form.getByLabel('E-Mail').fill(email);
  await expectAccessible(visitor);
  await shot(visitor, '101-termine-angaben');
  await form.getByRole('button', { name: 'Termin buchen' }).click();
  await expect(form.getByRole('heading', { name: 'Gebucht' })).toBeVisible();
  await form.getByRole('button', { name: 'Schliessen' }).click();
  await visitor.getByRole('button', { name: 'Termin buchen' }).click();
  await form.getByRole('radio').nth(2).check({ force: true });
  await expect(times).toHaveCount(count - 1);

  await page.goto('/studio/links?teil=anfragen');
  await expect(page.getByRole('heading', { name: 'Kommende Termine' })).toBeVisible();
  await expect(page.getByText('Termin buchen · Lea Meier')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '101-termine-studio');

  let link = '';
  await expect(async () => {
    const mails = await Promise.all(
      (await readdir(MAIL_DIR)).map(async (file) => JSON.parse(await readFile(join(MAIL_DIR, file), 'utf8'))),
    );
    link = mails.find((mail) => mail.to === email)?.text.match(/http\S+\/termin#\S+/)?.[0] ?? '';
    expect(link).toBeTruthy();
  }).toPass();
  await visitor.goto(link);
  await expect(visitor.getByRole('heading', { name: 'Termin mit Mira Vale' })).toBeVisible();
  await expectAccessible(visitor);
  await shot(visitor, '101-termin');
  await visitor.getByRole('button', { name: 'Termin absagen' }).click();
  await expect(visitor.getByRole('heading', { name: 'Dieser Termin ist abgesagt' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Kommende Termine' })).toHaveCount(0);
});
