import type { Website } from '@aera/core/website';
import { season } from '../../../packages/core/test/fm-fixture';
import { expect, openArea, publishPage, send, test } from './helpers';
import { openWebsitePanel } from './website';

test('bearbeitet automatisch ergänzte Vereinshefte und Wünsche direkt im bestehenden Aufbau', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90_000);
  page.setDefaultTimeout(10_000);
  await openArea(page);
  await publishPage(page);
  // Diese Website wurde vor der Einführung der beiden Abschnitte veröffentlicht.
  const site: Website = {
    format: 1,
    type: 'split',
    brand: 'Heimspiel',
    style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 24 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [{ id: 'titel', kind: 'hero', title: 'Heimspiel', visible: true, arrange: 'split' }],
      },
    ],
    nav: [],
    foot: [],
  };
  const path = '/creators/me/website';
  const { revision, basis } = await (await page.request.get('/v1' + path)).json();
  await send(page, 'POST', path + '/publish', { revision, basis, site });
  await send(page, 'PUT', '/wishlist/settings', {
    enabled: true,
    suggestions: false,
    stream: false,
    thanks: '',
    birthday: null,
  });
  await send(page, 'POST', '/wishlist/items', {
    title: 'Trainingsball',
    description: '',
    url: null,
    media_id: null,
    target_minor: 5000,
    collective: true,
    birthday: false,
  });
  const fm = (body: object) => send(page, 'POST', '/fm/studio', body);
  await fm({ op: 'enable', enabled: true });
  const { id: book } = await fm({ op: 'book', input: { title: 'Unser FC', slug: 'unser-fc' } });
  const { id: stand } = await fm({ op: 'import', book, episode: 8, packet: season(), confirm: true });
  await fm({ op: 'edit', book, stand, episode: 8, input: { headline: 'Saisonstart' } });
  await fm({ op: 'release', book, stand });

  const preview = page.locator('.we-viewport');
  const block = (kind: string) => preview.locator(`.site-block[data-block]:has(.feature.${kind})`);
  const books = preview.locator('a[href*="/vereinsheft/unser-fc"]');
  const wishes = preview.locator('article[id^="wunsch-"]');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const returnToPreview = async () => {
    if (await button('Zur Seite').isVisible()) await button('Zur Seite').click();
  };
  const structure = async () => {
    if (await button('Werkzeuge').isVisible()) await button('Werkzeuge').click();
    await page.locator('.we-tabs').getByRole('button', { name: 'Aufbau' }).click();
  };
  const saveAndReload = async () => {
    await button('Entwurf sichern').click();
    await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
    await page.reload();
    await expect(preview.locator('.hero')).toBeVisible();
  };

  await page.goto('/studio/website');
  await expect(books).toHaveCount(1);
  await expect(wishes).toHaveCount(1);
  await structure();
  const rows = page.locator('.we-section');
  await expect(rows.filter({ hasText: 'Vereinsheft' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Wunschliste' })).toHaveCount(1);
  await returnToPreview();
  for (const [kind, title] of [
    ['football', 'Am Spielfeldrand'],
    ['wishlist', 'Unser Trainingsbedarf'],
  ] as const) {
    const area = block(kind);
    await expect(area).toHaveCount(1);
    const heading = area.locator('h2').first();
    if (isMobile) await heading.click();
    else {
      await heading.hover();
      await area.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    }
    await openWebsitePanel(page, 'Abschnittstext');
    await page.getByLabel('Überschrift', { exact: true }).fill(title);
    await returnToPreview();
    await expect(heading).toHaveText(title);
  }
  await saveAndReload();
  await expect(block('football')).toContainText('Am Spielfeldrand');
  await expect(block('wishlist')).toContainText('Unser Trainingsbedarf');
  await expect(books).toHaveCount(1);
  await expect(wishes).toHaveCount(1);
  await structure();
  await rows.filter({ hasText: 'Am Spielfeldrand' }).getByRole('button', { name: 'Entfernen' }).click();
  await rows.filter({ hasText: 'Unser Trainingsbedarf' }).getByRole('button', { name: 'Ausblenden' }).click();
  await returnToPreview();
  await saveAndReload();
  await expect(books).toHaveCount(0);
  await expect(wishes).toHaveCount(0);
  await structure();
  await expect(rows.filter({ hasText: 'Vereinsheft' })).toHaveCount(0);
  await expect(
    rows.filter({ hasText: 'Unser Trainingsbedarf' }).getByRole('button', { name: 'Einblenden' }),
  ).toBeVisible();
});
