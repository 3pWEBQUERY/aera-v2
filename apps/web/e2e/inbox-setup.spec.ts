import type { Browser, Page } from '@playwright/test';
import { expect, isolateRequests, newEmail, openArea, publishPage, signIn, test } from './helpers';

test.setTimeout(90_000);

async function nextBrowser(browser: Browser, first: Page, email: string) {
  const baseURL = new URL(first.url()).origin;
  const context = await browser.newContext({ baseURL, viewport: first.viewportSize() });
  const page = await context.newPage();
  await isolateRequests(page.context(), baseURL);
  await signIn(page, email, 2);
  await expect(page).toHaveURL('/uebersicht');
  return page;
}

async function unused(page: Page) {
  const email = newEmail();
  const initial = page.waitForResponse(
    (r) => r.url().endsWith('/v1/inbox/key') && r.request().method() === 'PUT',
  );
  await signIn(page, email);
  await expect(page).toHaveURL('/uebersicht');
  expect((await initial).status()).toBe(204);
  const { key } = await (await page.request.get('/v1/inbox/key')).json();
  expect(key.kid).toBeTruthy();
  return { email, kid: key.kid };
}

function watchWrites(page: Page) {
  const writes: string[] = [];
  page.context().on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/v1/inbox/') && req.method() !== 'GET') writes.push(req.method() + ' ' + path);
  });
  return writes;
}

test('zwei Tabs öffnen ein unbenutztes Postfach automatisch und verwenden danach denselben Schlüssel', async ({
  page,
  browser,
}) => {
  const { email, kid } = await unused(page);
  const second = await nextBrowser(browser, page, email);
  const writes = watchWrites(second);
  const tab = await second.context().newPage();
  await Promise.all([second.goto('/postfach'), tab.goto('/postfach')]);
  for (const current of [second, tab]) {
    await expect(current.getByText('Dieser Browser ist verbunden')).toBeVisible();
    await expect(current.locator('.inbox-sync')).toHaveCount(0);
  }
  const { key } = await (await second.request.get('/v1/inbox/key')).json();
  expect(key.kid).not.toBe(kid);
  await tab.close();
  await second.reload();
  await expect(second.getByText('Dieser Browser ist verbunden')).toBeVisible();
  expect(writes).toEqual(['PUT /v1/inbox/setup']);
  // No second replacement by the previous device, even before the first message.
  const old = watchWrites(page);
  await page.goto('/postfach');
  await expect(page.locator('.inbox-sync code')).toBeVisible();
  expect(old).toEqual(['POST /v1/inbox/sync']);
  expect((await (await page.request.get('/v1/inbox/key')).json()).key).toEqual(key);
  await second.context().close();
});

test('der erste Direktkontakt übernimmt das automatisch vorbereitete Postfach ohne Neuladen', async ({
  page,
  browser,
}) => {
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/studio/postfach');
  await page.getByRole('button', { name: 'Einschalten' }).click();
  await expect(page.getByText('Dieser Browser ist verbunden')).toBeVisible();
  const baseURL = new URL(page.url()).origin;
  const first = await browser.newPage({ baseURL, viewport: page.viewportSize() });
  await isolateRequests(first.context(), baseURL);
  const { email } = await unused(first);
  const second = await nextBrowser(browser, first, email);
  const writes = watchWrites(second);
  await second.goto('/nachricht/' + handle);
  await second.getByLabel('Dein Name').fill('Test Mitglied');
  await second.getByLabel('Nachricht', { exact: true }).fill('Test mit automatischem Postfach');
  const send = second.getByRole('button', { name: 'Folgen und senden' });
  await expect(send).toBeEnabled();
  await expect(second.locator('.inbox-sync')).toHaveCount(0);
  expect(writes).toEqual(['PUT /v1/inbox/setup']);
  await send.click();
  await expect(second).toHaveURL(/\/postfach\/[0-9a-f-]{36}$/);
  await expect(second.getByRole('log')).toContainText('Test mit automatischem Postfach');
  await first.close();
  await second.context().close();
});

test('ein Konflikt während der Einrichtung löst keinen ungeschützten Schlüsselwechsel aus', async ({
  page,
  browser,
}) => {
  const { email, kid } = await unused(page);
  const second = await nextBrowser(browser, page, email);
  const writes = watchWrites(second);
  await second.route('**/v1/inbox/setup', (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ status: 409, json: { code: 'group_keys_changed' } })
      : route.fallback(),
  );
  await second.goto('/postfach');
  await expect(second.locator('.inbox-sync code')).toBeVisible();
  expect(writes).toEqual(['PUT /v1/inbox/setup', 'POST /v1/inbox/sync']);
  expect((await (await second.request.get('/v1/inbox/key')).json()).key.kid).toBe(kid);
  await second.context().close();
});
