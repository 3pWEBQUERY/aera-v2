import { templates, type Website } from '@aera/core/website';
import type { Page } from '@playwright/test';
import { presets } from '../components/website/presets';
import { expect, openArea, publishPage, send, test } from './helpers';

async function checkFooter(page: Page, selector: string) {
  const footer = page.locator(selector);
  await expect(footer).toBeVisible();
  const reference = (await page.locator('[data-block="text"] .ow-copy').boundingBox())!;
  const box = (await footer.boundingBox())!;
  expect(box.x, selector).toBeCloseTo(reference.x, 0);
  expect(box.width, selector).toBeCloseTo(reference.width, 0);
}

test('richtet beide Fusszeilen in Klassisch an den Seitenrändern der Abschnitte aus', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(80_000);
  const handle = await openArea(page);
  await publishPage(page);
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
    footerTitle: 'Kontakt',
    footerAlign: 'left',
  };
  const content = page.locator('[data-block="text"] .ow-copy');

  for (const inset of [undefined, 12]) {
    // Der zweite Durchlauf startet nach dem Wechsel zur Creator-Subdomain wieder im Studio.
    if (inset) await page.goto('/studio/website');
    site.style.inset = inset;
    const { revision, basis } = await (await page.request.get('/v1/creators/me/website')).json();
    await send(page, 'POST', '/creators/me/website/publish', { site, revision, basis });
    await page.goto('/studio/website');
    await checkFooter(page, '.we-viewport .ow-foot h2');

    await page.goto(`http://${handle}.localhost:3100`);
    for (const width of isMobile ? [350, 412] : [820, 1120, 1680]) {
      await page.setViewportSize({ width, height: 920 });
      await checkFooter(page, '.ow-foot h2');
      await checkFooter(page, '.cp-public > footer .cp-foot');
      if (width === 1680 && !inset) expect((await content.boundingBox())!.width).toBeCloseTo(1060, 0);
    }
  }
});

test('hält beide Fusszeilen in jeder Vorlage bündig und lässt dem runden Titelbild genug Platz', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(100_000);
  const handle = await openArea(page);
  await publishPage(page);
  const live = await page.context().newPage();
  await live.setViewportSize({ width: isMobile ? 390 : 2000, height: 960 });
  let { revision, basis } = await (await page.request.get('/v1/creators/me/website')).json();
  for (const type of templates) {
    if (type === 'empty') continue;
    const { name, arrange } = presets[type];
    await test.step(name, async () => {
      const site: Website = {
        format: 1,
        type,
        brand: name,
        style: { bg: '#ffffff', ink: '#172233', color: '#204060', font: 'sans', r: 10, gap: 32, inset: 7 },
        pages: [
          {
            id: 'home',
            slug: '',
            name: 'Start',
            blocks: [
              { id: 'bild', kind: 'hero', visible: true, title: name, arrange },
              { id: 'text', kind: 'text', visible: true, title: 'Atelier', text: 'Willkommen' },
            ],
          },
        ],
        nav: [],
        foot: [],
        footerTitle: 'Kontakt',
        footerAlign: 'left',
      };
      ({ revision, basis } = await send(page, 'POST', '/creators/me/website/publish', {
        site,
        revision,
        basis,
      }));
      await live.goto(`http://${handle}.localhost:3100`);
      await expect(live.locator('.website')).toHaveAttribute('data-template', type);
      await checkFooter(live, '.ow-foot h2');
      await checkFooter(live, '.cp-public > footer .cp-foot');
      if (arrange === 'record' || arrange === 'circle') {
        const header = (await live.locator('.ow-head').boundingBox())!;
        const image = (await live.locator('.hero-photo').boundingBox())!;
        const next = (await live.locator('[data-block="text"]').boundingBox())!;
        const rim = arrange === 'record' ? header.width * 0.014 : 0;
        expect(image.width).toBeCloseTo(image.height, 0);
        expect(image.y - rim).toBeGreaterThan(header.y + header.height);
        expect(image.y + image.height + rim).toBeLessThan(next.y);
      }
    });
  }
});
