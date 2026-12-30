import type { Website } from '@aera/core/website';
import { expect, expectAccessible, openArea, publishPage, send, shot, test } from './helpers';
import { openWebsitePanel } from './website';

test('bearbeitet unter Meine Seite die Studio-Website, ohne den Entwurf vorzeitig zu veröffentlichen', async ({
  page,
  browser,
}) => {
  test.setTimeout(95_000);
  const handle = await openArea(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(button('Website-Editor öffnen')).toBeVisible();
  await publishPage(page);
  const site: Website = {
    format: 1,
    type: 'classic',
    brand: 'Klangraum',
    style: { bg: '#faf6eb', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 24 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [
          {
            id: 'intro',
            kind: 'text',
            title: 'Im Tonstudio',
            text: 'Ein Blick hinter die Kulissen.',
            visible: true,
          },
          { id: 'posts', kind: 'posts', title: 'Studio-Tagebuch', visible: true },
        ],
      },
    ],
    nav: [{ id: 'start', label: 'Start', target: 'page:home' }],
    foot: [],
  };
  const path = '/creators/me/website';
  const { revision } = await (await page.request.get('/v1' + path)).json();
  await send(page, 'PATCH', path, { action: 'save', revision, site });
  await page.goto('/seite');
  const view = page.locator('.we-viewport');
  const title = view.getByRole('heading', { name: 'Im Tonstudio' });
  await expect(title).toBeVisible();
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
  await expectAccessible(page);
  await shot(page, 'owner-website');
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await page.reload();
  await title.click();
  const panel = await openWebsitePanel(page, 'Abschnittstext');
  await panel.getByLabel('Überschrift', { exact: true }).fill('Neues aus dem Tonstudio');
  await button('Inhalte').click();
  await page.locator('.we-owner-bar').getByRole('button', { name: 'Beiträge' }).click();
  await expect(page.getByRole('dialog')).toContainText('Hallo');
  await page.locator('.we-owner-content .post').first().click();
  await expect(page.locator('dialog.sheet').getByLabel('Titel')).toHaveValue('Hallo');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.sheet')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.we-status')).toHaveText('Ungesichert');
  await button('Entwurf sichern').click();
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
  await page.goto('/studio/website');
  const edited = view.getByRole('heading', { name: 'Neues aus dem Tonstudio' });
  await expect(edited).toBeVisible();
  const guest = await browser.newPage({ locale: 'de-CH' });
  await guest.goto('http://' + handle + '.localhost:3100');
  await expect(guest.getByRole('heading', { name: 'Im Tonstudio' })).toBeVisible();
  await guest.close();
  await page.goto('/seite');
  await expect(edited).toBeVisible();
  await button('Inhalte').click();
  await page.getByRole('link', { name: 'Profil & klassische Seite' }).click();
  await button('Zurück zur Website').click();
  await expect(edited).toBeVisible();
  await page.goto('/seite?aufgabe=publish_page');
  await expect(button('Jetzt veröffentlichen')).toBeVisible();
  await button('Abbrechen').click();
  await page.goto('/seite?aufgabe=new_post');
  await expect(page.getByRole('dialog').getByLabel('Titel')).toBeVisible();
});
