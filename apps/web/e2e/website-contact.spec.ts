import { join } from 'node:path';
import type { Locator } from '@playwright/test';
import type { Website } from '@aera/core/website';
import { clickUntil, expect, openArea, publishPage, send, shot, test } from './helpers';
import { visitor } from './shop';
import { expectClosedPanels, openWebsitePanel } from './website';

async function checkAlignment(row: Locator, align: 'left' | 'center' | 'right') {
  await expect(row).toBeVisible();
  const gap = await row.evaluate((el, side) => {
    const rect = el.getBoundingClientRect();
    const first = el.firstElementChild!.getBoundingClientRect();
    const last = el.lastElementChild!.getBoundingClientRect();
    const left = first.left - rect.left;
    const right = rect.right - last.right;
    return Math.abs(side === 'center' ? left - right : side === 'left' ? left : right);
  }, align);
  expect(gap).toBeLessThan(2);
}

test('verwaltet Folgen und Nachricht im linken Titelbereich einer bestehenden Website', async ({
  page,
  baseURL,
  isMobile,
}) => {
  test.setTimeout(90_000);
  if (!isMobile) await page.setViewportSize({ width: 1800, height: 980 });
  const handle = await openArea(page);
  await publishPage(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });
  await send(page, 'PATCH', '/creators/me/theme', {
    social_links: [{ network: 'instagram', url: 'https://www.instagram.com/mira.vale' }],
  });

  // Bereits veröffentlichte Seiten haben noch keine Einstellungen für die Kontaktbuttons.
  const site: Website = {
    format: 1,
    type: 'split',
    brand: 'Mira Vale',
    style: { bg: '#131416', ink: '#fbf9f4', color: '#faf9f5', font: 'sans', r: 10, gap: 24 },
    pages: [
      {
        id: 'home',
        name: 'Startseite',
        slug: '',
        blocks: [
          {
            id: 'titel',
            kind: 'hero',
            title: 'Mira Vale',
            text: 'Songs und Geschichten aus dem Studio.',
            visible: true,
            arrange: 'split',
            button: 'Beiträge',
            target: 'hub:posts',
          },
          { id: 'journal', kind: 'posts', title: 'Neues aus dem Studio', visible: true },
        ],
      },
    ],
    nav: [],
    foot: [],
  };
  const { revision, basis } = await (await page.request.get('/v1/creators/me/website')).json();
  await send(page, 'POST', '/creators/me/website/publish', { site, revision, basis });
  const { page: fan, context } = await visitor(page);
  const hero = '.hero.split .hero-content';
  const contact = hero + ' > .hero-contact';
  const follow = fan.getByRole('link', { name: 'Kostenlos folgen', exact: true });
  const message = fan.getByRole('link', { name: 'Nachricht', exact: true });
  await fan.goto(`http://${handle}.localhost:3100`);
  await expect(fan.locator(hero + ' > .hero-actions + .hero-contact + .cp-channels')).toBeVisible();
  await expect(fan.locator(contact + ' a')).toHaveCount(2);
  await expect(follow).toHaveAttribute('href', `${baseURL}/folgen/${handle}`);
  await expect(message).toHaveAttribute('href', `${baseURL}/nachricht/${handle}`);
  await expect(fan.locator('.ow-areas .cp-act a')).toHaveCount(0);
  await expect(fan.locator('.ow-areas')).toBeHidden();

  await page.goto('/studio/website');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const toggleFollow = page.getByRole('checkbox', { name: 'Kostenlos folgen anzeigen' });
  const toggleMessage = page.getByRole('checkbox', { name: 'Nachricht anzeigen' });
  const position = page.getByLabel('Position der Kontaktbuttons');
  const alignment = page.getByLabel('Ausrichtung der Kontaktbuttons');
  const row = page.locator(contact);
  await page.locator(hero + ' h1').click();
  await expectClosedPanels(page);
  await openWebsitePanel(page, 'Bilder');
  await button('Bild auswählen').click();
  await page
    .getByLabel('Neues öffentliches Bild hochladen')
    .setInputFiles(join(import.meta.dirname, '../public/beispiele/mira-vale-hoch.jpg'));
  await expect(page.locator('.hero.split img.hero-photo')).toHaveCount(1);
  await openWebsitePanel(page, 'Kontaktbuttons');
  await toggleFollow.uncheck();
  await expect(row).toHaveText('Nachricht');
  await toggleMessage.uncheck();
  await expect(row).toHaveCount(0);
  await toggleFollow.check();
  await expect(row).toHaveText('Kostenlos folgen');
  await position.selectOption('title');
  await expect(page.locator(hero + ' > h1 + .hero-contact')).toHaveCount(1);
  await position.selectOption('text');
  await alignment.selectOption('center');
  await button('Entwurf sichern').click();
  await expect(page.locator('.we-status')).toHaveText('Entwurf gesichert');
  await page.reload();
  await expect(page.locator(hero + ' > p + .hero-contact')).toHaveText('Kostenlos folgen');
  await checkAlignment(row, 'center');

  await page.locator(hero + ' h1').click();
  await expectClosedPanels(page);
  await openWebsitePanel(page, 'Kontaktbuttons');
  await toggleMessage.check();
  await alignment.selectOption('right');
  if (isMobile) await button('Zur Seite').click();
  await checkAlignment(row, 'right');
  if (isMobile) await button('Werkzeuge').click();
  await alignment.selectOption('left');
  await position.selectOption('actions');
  await position.evaluate((el) => el.closest('details')?.scrollIntoView({ block: 'center' }));
  await shot(page, 'website-kontakt-editor');
  await button('Veröffentlichen').click();
  await button('Jetzt veröffentlichen').click();
  await expect(page.locator('.we-status')).toHaveText('Veröffentlicht');
  await fan.reload();
  await checkAlignment(fan.locator(contact), 'left');
  await expect(fan.locator(contact + ' a')).toHaveCount(2);
  await fan.locator('.hero.split img.hero-photo').evaluate((img: HTMLImageElement) => img.decode());
  await shot(fan, 'website-kontakt');
  const joinDialog = fan.getByRole('dialog', { name: 'Mira Vale' });
  await clickUntil(follow, () => expect(joinDialog).toBeVisible({ timeout: 1500 }));
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: false });
  await fan.reload();
  await expect(message).toHaveCount(0);
  await expect(follow).toBeVisible();
  await context.close();
});
