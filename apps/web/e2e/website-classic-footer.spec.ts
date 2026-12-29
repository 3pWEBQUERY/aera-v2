import type { Website } from '@aera/core/website';
import { expect, openArea, publishPage, send, test } from './helpers';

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
  const check = async (selector: string) => {
    const footer = page.locator(selector);
    await expect(footer).toBeVisible();
    const reference = (await content.boundingBox())!;
    const box = (await footer.boundingBox())!;
    expect(box.x, selector).toBeCloseTo(reference.x, 0);
    expect(box.width, selector).toBeCloseTo(reference.width, 0);
  };

  for (const inset of [undefined, 12]) {
    // Der zweite Durchlauf startet nach dem Wechsel zur Creator-Subdomain wieder im Studio.
    if (inset) await page.goto('/studio/website');
    site.style.inset = inset;
    const { revision, basis } = await (await page.request.get('/v1/creators/me/website')).json();
    await send(page, 'POST', '/creators/me/website/publish', { site, revision, basis });
    await page.goto('/studio/website');
    await check('.we-viewport .ow-foot h2');

    await page.goto(`http://${handle}.localhost:3100`);
    for (const width of isMobile ? [350, 412] : [820, 1120, 1680]) {
      await page.setViewportSize({ width, height: 920 });
      await check('.ow-foot h2');
      await check('.cp-public > footer .cp-foot');
      if (width === 1680 && !inset) expect((await content.boundingBox())!.width).toBeCloseTo(1060, 0);
    }
  }
});
