import { expect, expectAccessible, openArea, publishPage, shot, test } from './helpers';

test('Profil-Links bearbeiten, auf der öffentlichen Seite anzeigen und wieder entfernen', async ({
  page,
  baseURL,
  browser,
}) => {
  test.setTimeout(90000);
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/studio/design#netzwerke');
  const panel = page.getByRole('region', { name: 'Links zu sozialen Netzwerken' });
  await panel.getByRole('button', { name: /Hinzufügen.*Instagram/ }).click();
  const input = panel.getByLabel(/Benutzername oder Profiladresse/);
  await input.fill('https://x.com/miravale');
  await panel.getByText('Link speichern').click();
  await expect(panel.getByRole('alert')).toContainText('gültigen Profillink');
  await input.fill('@mira.vale');
  await panel.getByText('Link speichern').click();
  await expect(panel.getByRole('link', { name: /instagram.com/ })).toHaveAttribute(
    'href',
    'https://www.instagram.com/mira.vale',
  );
  await page.reload();
  await panel.getByRole('button', { name: /Hinzufügen.*Twitter/ }).click();
  await input.fill('https://twitter.com/miravale');
  await panel.getByText('Link speichern').click();
  await expect(panel.getByRole('link', { name: /x.com/ })).toBeVisible();
  await panel.scrollIntoViewIfNeeded();
  await shot(page, 'social-links');
  await expectAccessible(page);
  const visitor = await browser.newPage();
  await visitor.goto(baseURL!.replace('://', '://' + handle + '.'));
  const profiles = visitor.locator('.cp-channels');
  const profile = JSON.parse((await visitor.locator('script[type="application/ld+json"]').textContent())!);
  expect(profile.mainEntity.sameAs).toEqual(
    expect.arrayContaining(['https://www.instagram.com/mira.vale', 'https://x.com/miravale']),
  );
  await expect(profiles.getByRole('link', { name: 'Instagram' })).toHaveAttribute(
    'href',
    'https://www.instagram.com/mira.vale',
  );
  await expect(profiles.getByRole('link', { name: 'X', exact: true })).toHaveAttribute(
    'href',
    'https://x.com/miravale',
  );
  await expect(profiles.locator('rect')).toHaveCount(0);
  await expect(profiles).toHaveText('');
  await expect(profiles.locator('a > svg')).toHaveCount(2);
  await panel.getByRole('button', { name: /Bearbeiten.*Instagram/ }).click();
  await panel.getByText('Entfernen', { exact: true }).click();
  await expect(panel.getByRole('link', { name: /instagram.com/ })).toHaveCount(0);
  await visitor.reload();
  await expect(profiles.getByRole('link', { name: 'Instagram' })).toHaveCount(0);
  await expect(profiles.getByRole('link', { name: 'X', exact: true })).toBeVisible();
  await visitor.close();
  const more = page.getByRole('button', { name: 'Mehr', exact: true });
  if (await more.isVisible()) await more.click();
  await page.getByRole('link', { name: 'Hilfecenter', exact: true }).click();
  await expect(page).toHaveURL(baseURL!.replace('://', '://help.') + '/');
});
