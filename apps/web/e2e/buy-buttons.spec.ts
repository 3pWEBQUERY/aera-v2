import { expect, expectAccessible, shot, test } from './helpers';
import { openShop, visitor } from './shop';

test('verkauft über einen Kauf-Button auf einer fremden Website', async ({ page }) => {
  test.setTimeout(45_000);
  const shop = await openShop(page);
  await page.goto('/studio/knoepfe');
  const code = page.getByLabel('HTML-Code');
  await expect(code).toHaveValue(/\/kaufen\/tier\.[0-9a-f-]{36}\?utm_source=kaufbutton"/);
  const label = page.getByLabel('Beschriftung');
  await expect(async () => {
    await label.fill('Backstage <b>dabei</b>');
    await expect(code).toHaveValue(/Backstage &lt;b&gt;dabei/, { timeout: 500 });
  }).toPass();
  await page.getByText('Rund', { exact: true }).click();
  await expect(code).toHaveValue(/border-radius:999px/);
  await expectAccessible(page);
  await shot(page, '120-kauf-buttons', true);
  const html = await code.inputValue();

  // Eine Website, die von uns nichts weiss.
  const fan = await visitor(page);
  const blog = 'https://blog.example/';
  await fan.page.route(blog, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><p>Mein Blog</p>${html}`,
    }),
  );
  await fan.page.goto(blog);
  const [checkout] = await Promise.all([
    fan.page.waitForEvent('popup'),
    fan.page.getByRole('link', { name: 'Backstage <b>dabei</b>' }).click(),
  ]);
  const dialog = checkout.getByRole('dialog');
  await expect(dialog).toContainText('CHF 8');
  expect(checkout.url()).toBe(`${shop.home}/?utm_source=kaufbutton`);

  // Gibt es das Angebot nicht mehr, erscheint die Seite ohne Kasse.
  await fan.page.goto(`${shop.home}/kaufen/product.0197b8d2-1c2f-7c3a-9d53-2f6d6a1c0e11`);
  await expect(fan.page).toHaveURL(`${shop.home}/`);
  await expect(fan.page.getByRole('main')).toBeVisible();
  await expect(fan.page.getByRole('dialog')).toHaveCount(0);

  await page.reload();
  await page.getByLabel('Angebot').selectOption('Trinkgeld');
  await expect(label).toHaveValue('Trinkgeld geben');
  await fan.page.goto(`${shop.home}/kaufen/tip`);
  await expect(fan.page.getByRole('dialog')).toContainText('Trinkgeld');
});
