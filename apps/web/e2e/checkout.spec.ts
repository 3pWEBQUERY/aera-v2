import type { BrowserContext, Page } from '@playwright/test';
import { STRIPE } from '../playwright.config';
import {
  clickUntil,
  expect,
  expectAccessible,
  linkFor,
  mailsTo,
  newEmail,
  openArea,
  publishPage,
  shot,
  signIn,
  test,
} from './helpers';

/** Zahlungsfelder und Bestätigung von Stripe.js; bezahlt wird bei der Nachbildung aus fake-stripe.mjs. */
const STRIPE_JS = `
window.Stripe = () => ({
  _registerWrapper() {},
  elements({ clientSecret }) {
    const on = {};
    return {
      clientSecret,
      create: () => ({
        on: (event, handler) => { on[event] = handler; },
        mount(place) {
          place.append('Zahlungsfelder von Stripe');
          setTimeout(() => { on.ready(); on.change({ complete: true }); }, 50);
        },
        destroy() {},
      }),
    };
  },
  confirmSetup: ({ elements }) => window.payAtStripe(elements.clientSecret),
  initCheckoutElementsSdk({ clientSecret }) {
    let changed = () => {};
    return {
      on: (_event, handler) => { changed = handler; },
      loadActions: async () => ({ type: 'success', actions: { confirm: () => window.payAtStripe(clientSecret) } }),
      createPaymentElement: () => ({
        mount(place) {
          const fields = document.createElement('p');
          fields.textContent = 'Zahlungsfelder von Stripe';
          place.append(fields);
          setTimeout(() => changed({ canConfirm: true }), 50);
        },
        destroy() {},
      }),
    };
  },
});`;

/** Stripe in diesem Browser. `type` ist die Zahlungsart, `decline` lehnt die Zahlung ab. */
async function withStripe(context: BrowserContext) {
  const stripe = { type: 'card', decline: false, secrets: [] as string[] };
  await context.route('https://js.stripe.com/**', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: STRIPE_JS }),
  );
  await context.exposeFunction('payAtStripe', async (secret: string) => {
    stripe.secrets.push(secret);
    if (stripe.decline) return { type: 'error', error: { message: 'Deine Karte wurde abgelehnt.' } };
    const paid = await fetch(`${STRIPE}/test/${secret.startsWith('seti') ? 'setup' : 'pay'}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret, type: stripe.type }),
    });
    expect(paid.ok, await paid.text()).toBe(true);
    return { type: 'success' };
  });
  return stripe;
}

/** Anfrage an die API aus der offenen Seite. */
const send = (page: Page, method: string, path: string, body: object) =>
  page.evaluate(
    async ([method, path, body]) => {
      const csrf = document.cookie.match(/csrf=([^;]+)/)?.[1] ?? '';
      const response = await fetch(`/v1${path}`, {
        method,
        headers: { 'content-type': 'application/json', 'x-csrf-token': decodeURIComponent(csrf) },
        body: JSON.stringify(body),
      });
      const text = await response.text();
      if (!response.ok) throw new Error(`${path}: ${response.status} ${text}`);
      return text ? JSON.parse(text) : null;
    },
    [method, path, body] as const,
  );

/** Seite mit eingerichteter Auszahlung, Stufe zu CHF 8, Trinkgeld und einem Beitrag zu CHF 4.50. */
async function openShop(page: Page) {
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/seite?aufgabe=payout_account');
  await page.getByRole('button', { name: 'Weiter zu Stripe' }).click();
  await expect(page).toHaveURL(/auszahlung=zurueck|\/seite$/);
  await expect(page.getByText('Deine Auszahlung ist bestätigt')).toBeVisible();
  await send(page, 'PATCH', '/creators/me/features/tips', { enabled: true });
  const post = await send(page, 'POST', '/posts', {
    type: 'text',
    title: 'Hinter den Kulissen',
    blocks: [{ kind: 'paragraph', content: { text: 'So ist das Lied entstanden.' } }],
    access: [{ kind: 'purchase' }],
    prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 450, billing_interval: 'once' }],
  });
  await send(page, 'POST', `/posts/${post.id}/publish`, {});
  return { handle, home: `http://${handle}.localhost:3100`, slug: post.slug as string };
}

async function visitor(page: Page) {
  const context = await page.context().browser()!.newContext({
    locale: 'de-CH',
    viewport: page.viewportSize(),
  });
  const stripe = await withStripe(context);
  return { page: await context.newPage(), stripe, context };
}

/** Öffnet die Kasse. Ein Klick vor dem Laden der Skripte geht verloren, darum notfalls nochmals. */
async function openCheckout(page: Page, button: string | RegExp) {
  await expect(async () => {
    await page.getByRole('button', { name: button }).click({ timeout: 1000 });
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 1000 });
  }).toPass();
  return page.getByRole('dialog');
}

test('schaltet einen Beitrag als Gast frei, ohne die Seite neu zu laden', async ({ page }) => {
  const shop = await openShop(page);
  const fan = await visitor(page);
  const email = newEmail();
  await fan.page.goto(`${shop.home}/beitrag/${shop.slug}`);
  await expect(fan.page.getByText('So ist das Lied entstanden.')).toBeHidden();
  await fan.page.evaluate(() => Object.assign(window, { stays: true }));

  const dialog = await openCheckout(fan.page, 'Freischalten');
  await expect(dialog.getByRole('heading', { name: 'Hinter den Kulissen' })).toBeVisible();
  await expect(dialog.getByText('CHF 4.50')).toBeVisible();
  await expectAccessible(fan.page);
  await shot(fan.page, '60-kasse-angaben');
  await dialog.getByLabel('E-Mail').fill(email);
  await dialog.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await dialog.getByLabel(/Ich möchte sofort Zugang/).check();
  await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();

  await expect(dialog.getByText('Schritt 2 von 3: Zahlung')).toBeFocused();
  await expect(dialog.getByText('Zahlungsfelder von Stripe')).toBeVisible();
  fan.stripe.decline = true;
  await dialog.getByRole('button', { name: 'CHF 4.50 bezahlen' }).click();
  await expect(dialog.getByText('Deine Karte wurde abgelehnt.')).toBeVisible();
  await expectAccessible(fan.page);
  await shot(fan.page, '61-kasse-zahlung');
  fan.stripe.decline = false;
  await dialog.getByRole('button', { name: 'CHF 4.50 bezahlen' }).click();
  // Zugang innert fünf Sekunden (PRD, Abnahme).
  await expect(dialog.getByRole('heading', { name: 'Freigeschaltet' })).toBeVisible({ timeout: 5000 });
  await expectAccessible(fan.page);
  await shot(fan.page, '62-kasse-fertig');
  await dialog.getByRole('button', { name: 'Beitrag ansehen' }).click();
  await expect(fan.page.getByText('So ist das Lied entstanden.')).toBeVisible();
  expect(await fan.page.evaluate(() => 'stays' in window)).toBe(true);

  // Auf einem anderen Gerät führt der Link aus der E-Mail zum Beitrag.
  const other = await visitor(page);
  await other.page.goto(await linkFor(email));
  await other.page.getByRole('button', { name: 'Jetzt anmelden' }).click();
  await expect(other.page.getByText('So ist das Lied entstanden.')).toBeVisible();
  await expect(other.page).toHaveURL(new RegExp(`${shop.handle}.*/beitrag/${shop.slug}$`));
  expect((await mailsTo(email))[0]!.subject).toBe('Freigeschaltet: Hinter den Kulissen');
});

test('verkauft ein Produkt an einen Gast und gibt ihm gleich die Datei', async ({ page }) => {
  const shop = await openShop(page);
  await send(page, 'PATCH', '/creators/me/features/shop', { enabled: true });
  await page.goto('/studio/angebote');
  const editor = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Produkt anlegen' }).click({ timeout: 1000 });
    await expect(editor).toBeVisible({ timeout: 1000 });
  }).toPass();
  await editor.getByLabel('Name des Produkts').fill('Zeichenheft');
  await editor
    .getByTestId('product-files')
    .setInputFiles({ name: 'heft.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 Heft') });
  await expect(editor.getByText('heft.pdf', { exact: true })).toBeVisible();
  await editor.getByLabel('Betrag').fill('12');
  await editor.getByLabel('Preis in EUR').fill('13');
  await editor.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(editor).toBeHidden();

  const fan = await visitor(page);
  const email = newEmail();
  // Auf localhost teilen sich Subdomain und Hauptdomain keine Anmeldung, darum hier die Adresse der Hauptdomain.
  await fan.page.goto(`/c/${shop.handle}/produkt/zeichenheft`);
  await fan.page.getByRole('link', { name: 'Melden' }).click();
  await expect(fan.page.getByText(/^Produkt «/)).toBeVisible();
  await fan.page.goto(`/c/${shop.handle}/produkt/zeichenheft`);
  await expect(fan.page.getByText('CHF 12')).toBeVisible();
  await expect(fan.page.getByText('Erstellt mit aera')).toBeVisible();
  const data = await fan.page.locator('script[type="application/ld+json"]').textContent();
  expect(JSON.parse(data!)).toMatchObject({
    '@type': 'Product',
    offers: [
      { price: 12, priceCurrency: 'CHF' },
      { price: 13, priceCurrency: 'EUR' },
    ],
  });
  // Auch eine kurze Seite füllt den Bildschirm mit ihrem Hintergrund.
  const { height } = (await fan.page.locator('.cpage').boundingBox())!;
  expect(height).toBeGreaterThanOrEqual(fan.page.viewportSize()!.height);
  await shot(fan.page, '64-produkt');
  const dialog = await openCheckout(fan.page, 'Kaufen');
  await dialog.getByLabel('E-Mail').fill(email);
  await dialog.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await dialog.getByLabel(/Ich möchte sofort Zugang/).check();
  await shot(fan.page, '65-kasse-produkt');
  await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await dialog.getByRole('button', { name: 'CHF 12 bezahlen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Gekauft' })).toBeVisible({ timeout: 5000 });
  await dialog.getByRole('button', { name: 'Schliessen' }).click();

  // Auch ohne Konto führt der Weg gleich zur Datei.
  await fan.page.getByRole('link', { name: 'Zu deinem Kauf' }).click();
  await expect(fan.page).toHaveURL(/\/bibliothek\/produkt\//);
  const saved = fan.page.waitForEvent('download');
  await clickUntil(fan.page.getByRole('button', { name: /heft\.pdf/ }), async () => {
    await Promise.race([
      saved,
      fan.page.waitForTimeout(1500).then(() => Promise.reject(new Error('wartet'))),
    ]);
  });
  expect((await saved).suggestedFilename()).toBe('heft.pdf');

  // Der Link aus der E-Mail führt zurück zum Produkt.
  const other = await visitor(page);
  await other.page.goto(await linkFor(email));
  await other.page.getByRole('button', { name: 'Jetzt anmelden' }).click();
  await expect(other.page).toHaveURL(new RegExp(`${shop.handle}.*/produkt/zeichenheft$`));
  await expect(other.page.getByRole('link', { name: 'Zu deinem Kauf' })).toBeVisible();
});

test('verkauft Lizenzschlüssel, bis keiner mehr da ist', async ({ page }) => {
  const shop = await openShop(page);
  await send(page, 'PATCH', '/creators/me/features/shop', { enabled: true });
  const product = await send(page, 'POST', '/products', {
    kind: 'license_key',
    name: 'Plugin',
    prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 2900, billing_interval: 'once' }],
  });
  await send(page, 'POST', `/products/${product.id}/license-keys`, { keys: ['AAA-111'] });
  await send(page, 'PATCH', `/products/${product.id}`, { status: 'published' });

  const [fan, late] = [await visitor(page), await visitor(page)];
  const address = `/c/${shop.handle}/produkt/plugin`;
  await late.page.goto(address);
  await fan.page.goto(address);
  const dialog = await openCheckout(fan.page, 'Kaufen');
  await dialog.getByLabel('E-Mail').fill(newEmail());
  await dialog.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await dialog.getByLabel(/Ich möchte sofort Zugang/).check();
  await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await dialog.getByRole('button', { name: 'CHF 29 bezahlen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Gekauft' })).toBeVisible({ timeout: 5000 });
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  await fan.page.getByRole('link', { name: 'Zu deinem Kauf' }).click();
  await expect(fan.page.getByRole('code')).toHaveText('AAA-111');
  await expectAccessible(fan.page);
  await shot(fan.page, '66-lizenzschluessel');

  // Wer die Seite noch von vorher offen hat, erfährt es vor der Zahlung.
  await openCheckout(late.page, 'Kaufen');
  await expect(
    late.page.getByText('Das ist inzwischen ausverkauft. Dir wurde nichts belastet.'),
  ).toBeVisible();
  await late.page.reload();
  await expect(late.page.getByText('Ausverkauft')).toBeVisible();
  await expect(late.page.getByRole('button', { name: 'Kaufen' })).toHaveCount(0);
});

test('nimmt Mitglieder auf und Trinkgeld an, in beiden Ansichten der Seite', async ({ page }) => {
  const shop = await openShop(page);
  const fan = await visitor(page);
  await fan.page.goto(shop.home);
  const join = await openCheckout(fan.page, 'Mitglied werden');
  await expect(join.getByText('Verlängert sich jeden Monat, bis du kündigst.')).toBeVisible();
  await expectAccessible(fan.page);
  await shot(fan.page, '63-kasse-stufe');
  await join.getByLabel('E-Mail').fill(newEmail());
  await join.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await join.getByLabel(/Ich möchte sofort Zugang/).check();
  await join.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  fan.stripe.type = 'twint';
  await join.getByRole('button', { name: 'CHF 8 bezahlen' }).click();
  await expect(join.getByRole('heading', { name: 'Willkommen!' })).toBeVisible({ timeout: 5000 });
  await join.getByRole('button', { name: 'Schliessen' }).click();
  await expect(fan.page.getByText('Deine Stufe')).toBeVisible();

  await send(page, 'PATCH', '/creators/me/theme', { layout: 'banner' });
  await fan.page.reload();
  await expect(fan.page.locator('.layout-banner')).toBeVisible();
  const tip = await openCheckout(fan.page, 'Trinkgeld geben');
  // Das Gastkonto dieses Browsers ist bekannt, seine Zahlungsart gilt aber nur für Mitgliedschaften.
  await expect(tip.getByText(/Du kaufst mit/)).toBeVisible();
  await tip.getByRole('button', { name: 'CHF 10', exact: true }).click();
  await tip.getByLabel('Nachricht (freiwillig)').fill('Weiter so!');
  await expectAccessible(fan.page);
  await shot(fan.page, '64-kasse-trinkgeld');
  await tip.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await tip.getByRole('button', { name: 'CHF 10 bezahlen' }).click();
  await expect(tip.getByRole('heading', { name: 'Danke!' })).toBeVisible({ timeout: 5000 });
});

test('führt nach der Rückkehr aus TWINT weiter und nennt einen Abbruch', async ({ page }) => {
  const shop = await openShop(page);
  const fan = await visitor(page);
  const address = `${shop.home}/beitrag/${shop.slug}`;
  await fan.page.goto(address);
  const dialog = await openCheckout(fan.page, 'Freischalten');
  await dialog.getByLabel('E-Mail').fill(newEmail());
  await dialog.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await dialog.getByLabel(/Ich möchte sofort Zugang/).check();
  const started = fan.page.waitForResponse((r) => r.url().endsWith('/v1/checkout') && r.status() === 201);
  await dialog.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  const { checkout_token, client_secret } = await (await started).json();

  await fan.page.goto(`${address}?kasse=${checkout_token}`);
  await expect(dialog.getByRole('heading', { name: 'Die Zahlung ging nicht durch' })).toBeVisible();
  await expect(fan.page).toHaveURL(address);

  await fetch(`${STRIPE}/test/pay`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret: client_secret, type: 'twint' }),
  });
  await fan.page.goto(`${address}?kasse=${checkout_token}`);
  await dialog.getByRole('button', { name: 'Beitrag ansehen' }).click();
  await expect(fan.page.getByText('So ist das Lied entstanden.')).toBeVisible();
});

test('hinterlegt im Konto eine neue Zahlungsart für alle Mitgliedschaften', async ({ page }) => {
  const shop = await openShop(page);
  const fan = await visitor(page);
  await signIn(fan.page, newEmail());
  await expect(fan.page).toHaveURL('/konto');
  // Auf der Hauptdomain, denn ohne COOKIE_DOMAIN gilt die Anmeldung nur dort.
  await fan.page.goto(`/c/${shop.handle}`);
  const join = await openCheckout(fan.page, 'Mitglied werden');
  await join.getByLabel(/Ich möchte sofort Zugang/).check();
  await join.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await join.getByRole('button', { name: 'CHF 8 bezahlen' }).click();
  await expect(join.getByRole('heading', { name: 'Willkommen!' })).toBeVisible({ timeout: 5000 });

  await fan.page.goto('/konto/zahlungsarten?waehrung=CHF');
  const dialog = fan.page.getByRole('dialog');
  await expect(dialog.getByLabel('Währung')).toHaveValue('CHF');
  await expect(dialog.getByLabel('TWINT')).toBeVisible();
  await expectAccessible(fan.page);
  await dialog.getByRole('button', { name: 'Weiter' }).click();
  await expect(dialog.getByText('Zahlungsfelder von Stripe')).toBeVisible();
  fan.stripe.decline = true;
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByText('Deine Karte wurde abgelehnt.')).toBeVisible();
  await expectAccessible(fan.page);
  fan.stripe.decline = false;
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog).toBeHidden();
  const rows = fan.page.getByRole('region', { name: 'Zahlungsarten' }).getByRole('listitem');
  await expect(rows).toHaveCount(2, { timeout: 10_000 });
  await expect(rows.first()).toContainText('Mastercard •••• 4444 Standard');
  await expect(rows.last()).toContainText('Visa •••• 4242');
  await expectAccessible(fan.page);
  await shot(fan.page, '64-zahlungsarten');

  await fan.page.getByRole('button', { name: 'Mastercard •••• 4444 entfernen' }).click();
  await dialog.getByRole('button', { name: 'Entfernen' }).click();
  await expect(dialog.getByText(/Eine Mitgliedschaft braucht sie noch/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await fan.page.getByRole('button', { name: 'Visa •••• 4242 als Standard verwenden' }).click();
  await expect(rows.first()).toContainText('Visa •••• 4242 Standard');
  await fan.page.getByRole('button', { name: 'Mastercard •••• 4444 entfernen' }).click();
  await dialog.getByRole('button', { name: 'Entfernen' }).click();
  await expect(rows).toHaveCount(1);
});
