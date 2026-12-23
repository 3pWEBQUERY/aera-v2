import { expect, expectAccessible, openArea, openVisitor, publishPage, shot, test } from './helpers';

test('führt mehrere Link-Seiten nebeneinander', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  const { port } = new URL(baseURL!);
  await page.goto('/studio/links');
  const pages = page.getByRole('navigation', { name: 'Deine Link-Seiten' });
  const dialog = page.getByRole('dialog');
  const saved = (slug: string) =>
    page.waitForResponse((r) => r.url().endsWith(`/pages/links?slug=${slug}`) && r.ok());
  await expect(async () => {
    await pages.getByRole('button', { name: 'Neue Link-Seite' }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await dialog.getByRole('button', { name: 'Anlegen' }).click();
  await expect(dialog.getByText('Gib einen Namen ein.')).toBeVisible();
  await dialog.getByLabel('Name', { exact: true }).fill('Tour Zürich');
  await expect(dialog.getByLabel('Adresse')).toHaveValue('tour-zuerich');
  await expectAccessible(page);
  await shot(page, '100-neue-seite');
  await dialog.getByRole('button', { name: 'Anlegen' }).click();
  await expect(pages.getByRole('link', { name: 'Tour Zürich' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.block').getByText('Angebote', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Baustein hinzufügen' }).click();
  await dialog.getByLabel('Adresse einfügen').fill('tickets.example/zuerich');
  const save = saved('tour-zuerich');
  await page.keyboard.press('Enter');
  await save;
  await page.evaluate(() => scrollTo(0, 0));
  await expectAccessible(page);
  await shot(page, '100-zwei-seiten');
  await page.getByRole('button', { name: 'Teilen', exact: true }).click();
  await expect(page.getByText(`kurz.test:${port}/${handle}/tour-zuerich`, { exact: true })).toBeVisible();

  const visitor = await openVisitor(browser, baseURL);
  const tickets = visitor.getByRole('link', { name: /tickets\.example/ });
  for (const address of [
    `http://kurz.test:${port}/${handle}/tour-zuerich`,
    `http://${handle}.localhost:${port}/links/tour-zuerich`,
  ]) {
    await visitor.goto(address);
    await expect(tickets).toBeVisible();
  }
  await visitor.goto(`http://kurz.test:${port}/${handle}`);
  await expect(visitor.getByRole('heading', { level: 1, name: 'Mira Vale' })).toBeVisible();
  await expect(tickets).toHaveCount(0);
  expect((await visitor.goto(`http://kurz.test:${port}/${handle}/fehlt`))!.status()).toBe(404);

  await pages.getByRole('button', { name: 'Tour Zürich einstellen' }).click();
  await dialog.getByLabel('Name', { exact: true }).fill('Tour');
  await dialog.getByLabel('Adresse').fill('tour');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(pages.getByRole('link', { name: 'Tour', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page).toHaveURL(/seite=tour$/);
  await pages.getByRole('button', { name: 'Tour einstellen' }).click();
  await dialog.getByRole('button', { name: 'Löschen' }).click();
  await dialog.getByRole('button', { name: 'Löschen' }).click();
  await expect(pages.getByRole('link', { name: 'Hauptseite' })).toHaveAttribute('aria-current', 'page');
  await expect(pages.getByRole('link', { name: 'Tour' })).toHaveCount(0);
});
