import type { Page } from '@playwright/test';
import { openArea, publishPage, send, setUpPayouts, withStripe } from './helpers';

/** Seite mit eingerichteter Auszahlung, Stufe zu CHF 8, Trinkgeld und einem Beitrag zu CHF 4.50, auf Wunsch mit Verkaufsregeln. */
export async function openShop(page: Page, sales_rules: object = {}) {
  const handle = await openArea(page);
  await publishPage(page);
  await setUpPayouts(page);
  await send(page, 'PATCH', '/creators/me/features/tips', { enabled: true });
  const post = await send(page, 'POST', '/posts', {
    type: 'text',
    title: 'Hinter den Kulissen',
    blocks: [{ kind: 'paragraph', content: { text: 'So ist das Lied entstanden.' } }],
    access: [{ kind: 'purchase' }],
    sales_rules,
    prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 450, billing_interval: 'once' }],
  });
  await send(page, 'POST', `/posts/${post.id}/publish`, {});
  return { handle, home: `http://${handle}.localhost:3100`, slug: post.slug as string };
}

export async function visitor(page: Page) {
  const context = await page.context().browser()!.newContext({
    locale: 'de-CH',
    viewport: page.viewportSize(),
  });
  const stripe = await withStripe(context);
  return { page: await context.newPage(), stripe, context };
}
