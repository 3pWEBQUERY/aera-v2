import type { Page } from '@playwright/test';
import { expect, expectAccessible, newEmail, signIn, test } from './helpers';

const hero = (page: Page) => page.locator('section[aria-labelledby="hero-title"]');
const films = (page: Page) => page.getByRole('group', { name: 'Vier Beispielprofile' });
/** Wartet, bis die Skripte laufen; vorher ist der Knopf für die Filme gesperrt. */
const ready = (page: Page) => expect(hero(page).getByRole('button', { name: /^Filme/ })).toBeEnabled();
const scrollTo = (page: Page, top: number) =>
  page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top);

test('zeigt Fremden die Startseite und führt zur Registrierung', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto('/');
  await ready(page);
  await expect(page).toHaveTitle('Ovateo – Verdiene mit deiner Arbeit, unter deinem Namen');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Verdiene mit deiner Arbeit. Unter deinem Namen.',
  );
  await expect(page.locator('#fuer-creator h3')).toHaveCount(5);
  await expectAccessible(page);
  expect(problems).toEqual([]);

  await hero(page).getByRole('link', { name: 'Studio eröffnen' }).click();
  await expect(page).toHaveURL('/registrieren');
});

test('öffnet beim Scrollen die Filmwand und wischt das Milchglas ab', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const video = hero(page).locator('video').first();
  await expect(video).toHaveAttribute('src', /\.mp4$/);
  await expect(hero(page).getByText('Kunst, Bern')).toBeHidden();

  await scrollTo(
    page,
    await hero(page).evaluate((node) => node.getBoundingClientRect().height - innerHeight),
  );
  for (const caption of ['Kunst, Bern', 'Musik, Zürich', 'Fotografie, Basel', 'Podcasts, Hamburg'])
    await expect(hero(page).getByText(caption)).toBeVisible();

  const glass = page.locator('#mitgliedschaft');
  await scrollTo(page, await glass.evaluate((node) => node.getBoundingClientRect().top + scrollY));
  await expect(glass).toHaveAttribute('data-step', 'before');
  await scrollTo(page, await glass.evaluate((node) => node.getBoundingClientRect().bottom + scrollY - 800));
  await expect(glass).toHaveAttribute('data-step', 'after');
  await expectAccessible(page);
});

test('hält alle Filme auf Wunsch an', async ({ page }) => {
  await page.goto('/');
  await hero(page).getByRole('button', { name: 'Filme anhalten' }).click();
  await expect(hero(page).getByRole('button', { name: 'Filme abspielen' })).toBeVisible();
  for (const video of await page.locator('video').all())
    expect(await video.evaluate((node: HTMLVideoElement) => node.paused)).toBe(true);
});

test('öffnet ein Beispielprofil mit der Tastatur und gibt den Fokus zurück', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const bar = films(page).getByRole('button', { name: 'Mira Vale, Musik, Zürich, Beispiel. Profil öffnen' });
  await bar.press('Enter');
  const profile = page.getByRole('dialog', { name: 'Mira Vale' });
  await expect(profile.getByText('Beispiel', { exact: true })).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(profile).toBeHidden();
  await expect(bar).toBeFocused();
});

test('rechnet die Gebühr aus dem PRD vor', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const prices = page.locator('#preise');
  await expect(prices).toContainText('im Pro-Tarif für CHF 39 im Monat noch 2 %');
  await expect(prices).toContainText('Auf Trinkgeld verlangt Ovateo keine Plattformgebühr.');
  await expect(prices.getByRole('row')).toHaveCount(5);
  await expect(prices.getByRole('row', { name: /Business/ })).toContainText(/0\s*%/);
  await expect(page.locator('#studio')).toContainText('Patreon-Umzug');
  await expect(page.locator('#studio')).toContainText('Highlights');
  const result = prices.locator('[aria-live]');
  await expect(result).toContainText('CHF 900 mehr im Jahr als bei 10 % Plattformgebühr');
  // 10 Mitglieder zu CHF 6: 57.00 statt 54.00 im Monat.
  await page.getByLabel('Zahlende Mitglieder').press('Home');
  await expect(result).toContainText('CHF 36 mehr im Jahr');
  await expect(result).toContainText('CHF 57 im Monat');
});

test('ruht mit reduzierter Bewegung und lädt keinen Film von selbst', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.goto('/');
  await ready(page);
  await expect(page.locator('#mitgliedschaft')).toHaveAttribute('data-step', 'both');
  expect(await hero(page).evaluate((node) => node.getBoundingClientRect().height < innerHeight * 1.5)).toBe(
    true,
  );
  await expect(page.locator('video[src]')).toHaveCount(0);
  await expectAccessible(page);
});

test('legt die Szenen aus, bevor die Skripte laufen', async ({ page }) => {
  await page.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
  await page.goto('/');
  expect(await hero(page).evaluate((node) => node.getBoundingClientRect().height > innerHeight * 1.5)).toBe(
    true,
  );
});

test('wechselt die Sprache und zeigt Angemeldeten ihr Konto', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await page
    .getByRole('contentinfo')
    .getByRole('button', { name: /Deutsch/ })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^English/ })
    .click();
  await expect(page.locator('h1')).toContainText('Earn from your work.');
  await page
    .getByRole('contentinfo')
    .getByRole('button', { name: /English/ })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Deutsch/ })
    .click();
  await expect(page.locator('h1')).toContainText('Verdiene mit');

  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await page.goto('/');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Mein Bereich' }).click();
  await expect(page).toHaveURL('/uebersicht');
});
