import { Client } from 'pg';
import { env } from '../playwright.config';
import { expect, expectAccessible, newHandle, openArea, publishPage, shot, test } from './helpers';

/** Was sonst Stripe meldet, sobald die Auszahlung steht. */
async function enablePayouts(handle: string) {
  const db = new Client({ connectionString: env.DATABASE_URL });
  await db.connect();
  await db.query(
    `insert into payout_accounts (creator_id, stripe_account_id, account_type, country, payout_currency, payouts_enabled)
     select id, 'acct_' || handle, 'express', 'CH', 'CHF', true from creators where handle = $1`,
    [handle],
  );
  await db.end();
}

/** Was draussen das DNS und Let's Encrypt erledigen. */
async function activate(hostname: string) {
  const db = new Client({ connectionString: env.DATABASE_URL });
  await db.connect();
  await db.query(
    `update custom_domains set status = 'active', activated_at = now(), checked_at = now(), failure_reason = null,
       is_primary = not exists (select 1 from custom_domains c where c.creator_id = custom_domains.creator_id and c.is_primary)
     where hostname = $1`,
    [hostname],
  );
  await db.end();
}

test('verbindet eine eigene Domain und zeigt die Seite darunter', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await page.goto('/studio/domain');
  const hero = page.getByRole('region', { name: 'Deine Domain bei Namecheap' });
  const search = hero.getByRole('link', { name: 'Domain suchen' });
  await expect(search).toHaveAttribute('href', 'https://www.namecheap.com/domains/domain-name-search/');
  await expect(search).toHaveAttribute('target', '_blank');
  await expect(search).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(hero.getByText(/Provision/)).toHaveCount(0);
  await expect(hero.getByRole('link', { name: 'Anleitung zur Einrichtung' })).toHaveAttribute(
    'href',
    '/hilfe/artikel/eigene-domain',
  );
  await expect(page.getByText('Richte zuerst den zweiten Faktor ein.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'domain-empfehlung', true);
  await publishPage(page);

  const host = `${newHandle()}.test`;
  const { port } = new URL(baseURL!);
  await page.goto('/studio/domain');
  await expect(search).toBeVisible();
  await shot(page, 'domain-verbinden', true);
  const field = page.getByRole('textbox', { name: 'Deine Domain', exact: true });
  await field.fill('keine domain');
  await page.getByRole('button', { name: 'Verbinden' }).click();
  await expect(page.getByText('Das ist keine gültige Domain.')).toBeVisible();
  for (const name of [`www.${host}`, host]) {
    await field.fill(`https://${name}/`);
    await page.getByRole('button', { name: 'Verbinden' }).click();
    await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
  }
  const panel = page.getByRole('region', { name: host, exact: true });
  await expect(panel.getByText('Wartet auf DNS')).toBeVisible();
  await expect(panel.getByText(`_ovateo.${host}`)).toBeVisible();
  await panel.getByRole('checkbox', { name: /Namecheap/ }).check();
  await expect(panel.getByText('@', { exact: true })).toBeVisible();
  await expect(panel.getByText('_ovateo', { exact: true })).toBeVisible();
  await expect(panel.getByText(`_ovateo.${host}`)).toHaveCount(0);
  const www = page.getByRole('region', { name: `www.${host}`, exact: true });
  await www.getByRole('checkbox', { name: /Namecheap/ }).check();
  await expect(www.getByText('_ovateo.www', { exact: true })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '99-domain-dns', true);

  await activate(host);
  await activate(`www.${host}`);
  await page.reload();
  await expect(panel.getByText('Aktiv', { exact: true })).toBeVisible();
  await expect(search).toBeVisible();
  await expect(hero.getByText(/Wunschadresse/)).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, '99-domain-aktiv', true);

  const visitor = await (await browser.newContext()).newPage();
  const site = `http://${host}:${port}`;
  // Die Testplattform hat nur ein Host-Cookie. Produktiv teilen sich alle Ovateo-Subdomains das Cookie.
  const signed = process.env.COOKIE_DOMAIN ? `http://${handle}.localhost:${port}` : `${baseURL}/c/${handle}`;
  await page.goto(`${site}/beitrag/hallo?utm_source=probe#kommentare`);
  await expect(page).toHaveURL(`${signed}/beitrag/hallo?utm_source=probe#kommentare`);
  await expect(page.getByRole('link', { name: 'Dein Bereich' }).first()).toBeVisible();
  await page.goto(`http://www.${host}:${port}/`);
  await expect(page).toHaveURL(signed + (process.env.COOKIE_DOMAIN ? '/' : ''));
  expect((await page.context().cookies(site)).some((cookie) => cookie.name === 'session')).toBe(false);
  for (const [domain, pfad] of [
    [host, '//outside.test'],
    [host, '/studio/website'],
    ['outside.test', '/'],
  ]) {
    const invalid = await page.request.get('/profil/aufrufen', {
      params: { domain: domain!, pfad: pfad! },
      maxRedirects: 0,
    });
    expect(invalid.status()).toBe(404);
  }
  await page.goto('/studio/domain');
  await visitor.goto('/entdecken?suche=' + handle);
  await expect(visitor.locator('.creators a').first()).toHaveAttribute('href', site);
  // Die zweite Domain und alte Links führen auf die Hauptadresse.
  await visitor.goto(`http://www.${host}:${port}/beitrag/hallo?utm_source=x`);
  expect(visitor.url()).toBe(`${site}/beitrag/hallo?utm_source=x`);
  await expect(visitor.locator('link[rel=canonical]')).toHaveAttribute('href', `${site}/beitrag/hallo`);
  await visitor.getByRole('link', { name: 'Mira Vale' }).first().click();
  await expect(visitor.getByRole('heading', { level: 1, name: 'Mira Vale' })).toBeVisible();
  expect(new URL(visitor.url()).origin).toBe(site);
  await visitor.goto(`http://${handle}.localhost:${port}/`);
  await expect(visitor.locator('link[rel=canonical]')).toHaveAttribute('href', site);
  // Folgen und Anmelden bleiben auf der Hauptdomain.
  await visitor.goto(site);
  await expect(visitor.getByRole('link', { name: 'Kostenlos folgen' })).toHaveAttribute(
    'href',
    `${baseURL}/folgen/${handle}`,
  );
  // Auch von hier führt «Melden» zum Formular auf der Hauptdomain, das die eigene Domain kennt.
  const report = await visitor.getByRole('link', { name: 'Melden', exact: true }).getAttribute('href');
  expect(report).toContain(baseURL!);
  await visitor.goto(report!);
  await expect(visitor.getByRole('main').getByText('Mira Vale')).toBeVisible();
  // Die Kasse öffnet sich unter name.<Domain>, denn nur dort gilt der Zugang danach.
  await enablePayouts(handle);
  await visitor.goto(`${site}/?utm_source=x`);
  await visitor.getByRole('button', { name: 'Mitglied werden: Backstage' }).click();
  await expect(visitor.getByRole('dialog').getByText('CHF 8')).toBeVisible();
  expect(visitor.url()).toBe(`http://${handle}.localhost:${port}/?utm_source=x`);
  await visitor.context().close();

  await panel.getByRole('button', { name: 'Domain entfernen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Domain entfernen' }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByText('Das ist die Hauptadresse deiner Seite.')).toBeVisible();
});
