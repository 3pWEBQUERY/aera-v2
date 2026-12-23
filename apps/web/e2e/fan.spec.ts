import { expect, expectAccessible, newEmail, openArea, publishPage, shot, signIn, test } from './helpers';

test('lässt Fans reagieren, kommentieren und antworten', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const post = `/c/${handle}/beitrag/hallo`;

  const fan = await (
    await browser.newContext({
      locale: 'de-CH',
      baseURL: 'http://localhost:3100',
      viewport: page.viewportSize(),
    })
  ).newPage();
  await fan.goto(post);
  await expect(fan.getByRole('link', { name: 'Melde dich an,' })).toHaveAttribute('href', /anmelden/);
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/konto');
  await fan.goto(post);
  const like = fan
    .getByRole('group', { name: 'Reaktionen' })
    .first()
    .getByRole('button', { name: 'Gefällt mir' });
  await expect(async () => {
    if ((await like.getAttribute('aria-pressed')) === 'false') await like.click();
    await expect(like).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
  }).toPass();
  await expect(like).toContainText('1');

  await fan.getByLabel('Schreib einen Kommentar').fill('Der Einstieg gefällt mir.\nMehr davon!');
  await fan.getByRole('button', { name: 'Kommentieren' }).click();
  await expect(fan.getByText('Zum Kommentieren braucht es einen Namen.')).toBeVisible();
  await fan.getByLabel('Dein Name').fill('Lea Brunner');
  await fan.getByRole('button', { name: 'Kommentieren' }).click();
  await expect(fan.getByRole('heading', { name: 'Ein Kommentar' })).toBeVisible();
  await expect(fan.getByLabel('Dein Name')).toBeHidden();
  await fan.getByLabel('Schreib einen Kommentar').fill('Wann kommt der nächste?');
  await fan.getByRole('button', { name: 'Kommentieren' }).click();
  await expect(fan.getByRole('heading', { name: '2 Kommentare' })).toBeVisible();

  // Der Creator antwortet, pinnt an und verbirgt.
  await page.goto(post);
  await page.getByRole('button', { name: 'Lea Brunner antworten' }).last().click();
  await page.getByRole('textbox', { name: 'Lea Brunner antworten' }).fill('Danke dir, bald!');
  await page.getByRole('button', { name: 'Antworten', exact: true }).click();
  await expect(page.getByText('Danke dir, bald!')).toBeVisible();
  const more = page.getByRole('button', { name: 'Mehr zum Kommentar von Lea Brunner' });
  await more.first().click();
  await page.locator('.comments').getByRole('link', { name: 'Melden' }).first().click();
  await expect(page.getByText('Kommentar zu «', { exact: false })).toBeVisible();
  await page.goBack();
  await more.last().click();
  await page.getByRole('button', { name: 'Anpinnen' }).click();
  await expect(page.getByText('Angepinnt')).toBeVisible();
  await expectAccessible(page);
  await more.last().click();
  await page.getByRole('button', { name: 'Verbergen' }).click();
  await expect(page.getByText('Verborgen. Nur der Creator')).toBeVisible();
  await expect(page.getByRole('heading', { name: '2 Kommentare' })).toBeVisible();

  await fan.reload();
  await expect(fan.getByRole('listitem').first()).toContainText('Der Einstieg gefällt mir.');
  await expect(fan.getByText('Danke dir, bald!')).toBeVisible();
  await shot(fan, '90-kommentare', true);
  await fan.emulateMedia({ colorScheme: 'dark' });
  await expectAccessible(fan);
  await shot(fan, '91-kommentare-dunkel', true);

  await fan.getByRole('button', { name: 'Mehr zum Kommentar von Lea Brunner' }).first().click();
  await fan.getByRole('button', { name: 'Bearbeiten' }).click();
  await fan.getByLabel('Bearbeiten').fill('Der Schluss gefällt mir.');
  await fan.getByRole('button', { name: 'Speichern' }).click();
  await expect(fan.getByText('Der Schluss gefällt mir.')).toBeVisible();
  await expect(fan.getByText('bearbeitet')).toBeVisible();
  await fan.getByRole('button', { name: 'Mehr zum Kommentar von Lea Brunner' }).first().click();
  await fan.getByRole('button', { name: 'Löschen' }).click();
  await expect(fan.getByText('Der Schluss gefällt mir.')).toBeHidden();
  await expect(fan.getByRole('heading', { name: 'Kommentare', exact: true })).toBeFocused();
});
