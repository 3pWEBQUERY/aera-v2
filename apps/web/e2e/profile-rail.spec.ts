import type { Website } from '@aera/core/website';
import { expect, expectAccessible, openArea, publishPage, send, test } from './helpers';

test('zeigt die kompakte Fan-Navigation nur angemeldet auf dem öffentlichen Creator-Profil', async ({
  page,
  isMobile,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  const profile = '/c/' + handle;
  const rail = page.getByRole('complementary', { name: 'Mitgliederbereich' });
  const sheet = page.getByRole('dialog', { name: 'Mitgliederbereich' });
  const expand = page.getByRole('button', { name: 'Seitenleiste ausklappen' });

  await page.goto(profile);
  await expect(page.locator('.cp-header')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Dein Bereich' })).toHaveAttribute(
    'href',
    baseURL + '/uebersicht',
  );
  await expect(expand).toBeVisible();
  if (isMobile) {
    await expect(rail).toBeHidden();
    await expand.click();
    await expect(sheet.getByRole('link', { name: 'Mitgliedschaften' })).toHaveAttribute(
      'href',
      baseURL + '/mitgliedschaften',
    );
    await sheet.getByRole('button', { name: 'Schliessen' }).click();
    await expect(sheet).toBeHidden();
  } else {
    await expect(rail).toHaveCSS('width', '68px');
    const tip = rail.locator('.side-tip');
    const start = rail.getByRole('link', { name: 'Start', exact: true });
    await expect(async () => {
      await page.mouse.move(500, 400);
      await start.hover({ timeout: 1000 });
      await expect(tip).toHaveText('Start', { timeout: 1000 });
    }).toPass();
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
    await start.focus();
    await page.keyboard.press('Tab');
    await expect(tip).toHaveText('Entdecken');
    await rail.getByRole('button', { name: 'Mit Creatorn' }).click();
    await expect(rail.getByRole('link', { name: 'Video-Calls' })).toHaveAttribute('href', baseURL + '/calls');
    await page.keyboard.press('Escape');
    await rail.getByRole('button', { name: 'Konto & Sprache' }).click();
    await expect(rail.getByRole('link', { name: 'Konto', exact: true })).toBeInViewport();
    await page.keyboard.press('Escape');
    await expand.click();
    await expect(rail).toHaveCSS('width', '240px');
    await expect(rail.getByRole('link', { name: 'Deine Seite' })).toHaveAttribute('href', baseURL + '/seite');
    await rail.getByRole('button', { name: 'Seitenleiste einklappen' }).click();
    await expect(rail).toHaveCSS('width', '68px');
  }
  await expectAccessible(page);

  await page.goto('/studio/website');
  await expect(rail).toHaveCount(0);
  const site: Website = {
    format: 1,
    type: 'classic',
    brand: 'Atelier',
    style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 32 },
    pages: [
      {
        id: 'home',
        slug: '',
        name: 'Start',
        blocks: [{ id: 'text', kind: 'text', visible: true, title: 'Atelier', text: 'Willkommen' }],
      },
    ],
    nav: [],
    foot: [],
  };
  const { revision, basis } = await (await page.request.get('/v1/creators/me/website')).json();
  await send(page, 'POST', '/creators/me/website/publish', { site, revision, basis });
  await page.goto(profile);
  await expect(page.locator('.ow-head')).toBeVisible();
  await expect(expand).toBeVisible();
  if (isMobile) await expand.click();
  const nav = isMobile ? sheet : rail;
  await expect(nav.getByRole('link', { name: 'Postfach' })).toHaveAttribute('href', baseURL + '/postfach');
  await nav.getByRole('link', { name: 'Abmelden' }).click();
  await expect(page).toHaveURL('/konto#abmelden');
  await page.locator('#abmelden').click();
  await expect(page).toHaveURL('/anmelden');
  await page.goto(profile);
  await expect(page.locator('.ow-head')).toBeVisible();
  await expect(rail).toHaveCount(0);
  await expect(expand).toHaveCount(0);
});
