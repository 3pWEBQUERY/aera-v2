import { expect, expectAccessible, shot, test } from './helpers';

test('zeigt Impressum, Datenschutz, Richtlinie und Bedingungen in beiden Sprachen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Impressum' }).click();
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('Impressum');
  // Name aus LEGAL_NAME, wie er auch in der Kasse steht.
  await expect(page.getByText('Ovateo', { exact: true }).last()).toBeVisible();
  const other = page.getByRole('navigation', { name: 'Weitere Texte' });
  for (const [link, heading] of [
    ['Datenschutz', 'Datenschutzerklärung'],
    ['Inhaltsrichtlinie', 'Inhaltsrichtlinie'],
    ['Nutzungsbedingungen', 'Nutzungsbedingungen'],
  ] as const) {
    await other.getByRole('link', { name: link, exact: true }).click();
    await expect(title).toHaveText(heading);
    await expect(page.getByText('Dieser Text ist ein Entwurf.')).toBeVisible();
    // Kein Link bleibt als roher Text stehen.
    await expect(page.getByText('](')).toHaveCount(0);
    await expectAccessible(page);
    await shot(page, `15-${link.toLowerCase()}`, true);
  }
  await page.getByRole('button', { name: /Deutsch/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^English/ })
    .click();
  await expect(title).toHaveText('Terms of use');
  await expectAccessible(page);
});
