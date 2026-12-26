import { LEGAL_VERSION } from '@aera/core/legal';
import { PAGE_LOCALES } from '@aera/core/translation';
import { LEGAL_PAGES } from '../legal/types';
import { expect, expectAccessible, shot, test } from './helpers';

const centerY = ({ y, height }: { y: number; height: number }) => y + height / 2;

test('zeigt Impressum, Datenschutz, Richtlinie und Bedingungen in beiden Sprachen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Impressum' }).click();
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('Impressum');
  // Name aus LEGAL_NAME, wie er auch in der Kasse steht.
  const main = page.getByRole('main');
  await expect(main.getByText('Ovateo', { exact: true })).toBeVisible();
  await expect(main.getByRole('link', { name: 'support@ovateo.com' }).first()).toHaveAttribute(
    'href',
    'mailto:support@ovateo.com',
  );
  await expect(main.locator('time')).toHaveAttribute('datetime', LEGAL_VERSION);
  await expect(main).not.toContainText(/Entwurf|vor dem Start ergänzt|Beispiel/);
  await expectAccessible(page);
  const other = page.getByRole('navigation', { name: 'Weitere Texte' });
  for (const [link, heading] of [
    ['Datenschutz', 'Datenschutzerklärung'],
    ['Inhaltsrichtlinie', 'Inhaltsrichtlinie'],
    ['Nutzungsbedingungen', 'Nutzungsbedingungen'],
  ] as const) {
    await other.getByRole('link', { name: link, exact: true }).click();
    await expect(title).toHaveText(heading);
    await expect(main.locator('time')).toHaveAttribute('datetime', LEGAL_VERSION);
    await expect(main).not.toContainText(/Entwurf|vor dem Start ergänzt|Beispiel/);
    const toc = main.locator('details');
    await toc.locator('summary').click();
    const entries = toc.getByRole('link');
    await expect(entries).toHaveCount(await main.locator('section').count());
    await entries.first().click();
    await expect(page).toHaveURL(/#s1$/);
    await expect(main.locator('#s1')).toBeInViewport();
    await toc.locator('summary').click();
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
  await expect(main).not.toContainText('This text is a draft');
  await expectAccessible(page);
});

for (const locale of PAGE_LOCALES) {
  test(`liefert alle Rechtstexte ohne Platzhalter auf ${locale}`, async ({ page, baseURL }) => {
    await page.context().addCookies([{ url: baseURL!, name: 'locale', value: locale }]);
    const main = page.getByRole('main');
    for (const path of LEGAL_PAGES) {
      const response = await page.goto('/' + path);
      expect(response?.status()).toBe(200);
      const header = page.getByRole('banner');
      const bar = await header.boundingBox();
      const language = await header.getByRole('button').boundingBox();
      expect(Math.abs(centerY(language!) - centerY(bar!))).toBeLessThanOrEqual(1);
      await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${locale}(-|$)`));
      await expect(main.locator('time')).toHaveAttribute('datetime', LEGAL_VERSION);
      await expect(main.getByRole('navigation').getByRole('link')).toHaveCount(3);
      await expect(main.locator('a[href="mailto:support@ovateo.com"]').first()).toBeVisible();
      // In den Speicherhinweisen ist von lokal gespeicherten Beitragsentwürfen die Rede.
      await expect(main).not.toContainText(
        /\]\(|undefined|\$\{|ist ein Entwurf|is a draft|est un avant-projet|es un borrador|é um rascunho|è un progetto|is een ontwerp/i,
      );
      if (path === 'datenschutz') {
        for (const service of ['netcup GmbH', 'Cloudflare', 'Project Arachnid', 'Resend', 'Stripe']) {
          await expect(main).toContainText(service);
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}
