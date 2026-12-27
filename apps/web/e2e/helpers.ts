import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { randomBytes, randomInt } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test as base,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { Client } from 'pg';
import { DATABASE_URL, MAIL_DIR, STRIPE } from '../playwright.config';

/** Jeder Test hat eine eigene IP-Adresse, damit sich die Anfragegrenzen nicht gegenseitig stören. */
export async function isolateRequests(context: BrowserContext, baseURL: string | undefined) {
  const ip = `10.${randomInt(255)}.${randomInt(255)}.${randomInt(1, 255)}`;
  // Nur für die eigene Seite: Der Bucket lehnt Uploads mit fremden Kopffeldern ab.
  await context.route(`${baseURL}/**`, (route) =>
    // Setzt der Test selbst eine Adresse, gilt seine.
    route.continue({ headers: { 'x-forwarded-for': ip, ...route.request().headers() } }),
  );
}

export const test = base.extend({
  context: async ({ context, baseURL }, use) => {
    await isolateRequests(context, baseURL);
    await use(context);
  },
});
export { expect };

/** Vergibt eine Rolle auf dem Weg, den auch der Server nimmt. */
export const setRole = (role: string, email: string) =>
  execFileSync('node', ['dist/set-role.js', role, email], {
    cwd: '../api',
    env: { ...process.env, DATABASE_URL },
    encoding: 'utf8',
  });

export const newEmail = () => `e2e-${randomBytes(6).toString('hex')}@example.com`;

/** Wartet auf die n-te Nachricht an diese Adresse und gibt ihren Link zurück. */
export async function linkFor(email: string, count = 1): Promise<string> {
  let links: string[] = [];
  await expect
    .poll(
      async () => {
        links = (await mailsTo(email)).map((m) => m.text.match(/http\S+/)![0]);
        return links.length;
      },
      { timeout: 10_000 },
    )
    .toBeGreaterThanOrEqual(count);
  return links.at(-1)!;
}

interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}
/** Nachrichten an diese Adresse, die älteste zuerst. */
export async function mailsTo(email: string): Promise<Mail[]> {
  const files = (await readdir(MAIL_DIR).catch(() => [])).sort();
  const mails = await Promise.all(
    files.map(async (f) => JSON.parse((await readFile(join(MAIL_DIR, f), 'utf8').catch(() => '{}')) || '{}')),
  );
  return mails.filter((m) => m.to === email);
}

export async function requestLink(page: Page, email: string) {
  await page.getByLabel('E-Mail').fill(email);
  await page.getByRole('button', { name: 'Link schicken' }).click();
  await expect(page.getByRole('heading', { name: 'Schau in dein Postfach' })).toBeFocused();
}

export async function signIn(page: Page, email: string, count = 1) {
  await page.goto('/anmelden');
  await requestLink(page, email);
  await page.goto(await linkFor(email, count));
}

/** Wählt im Konto einen Bereich aus der Liste. */
export async function openSection(page: Page, name: string) {
  const list = page.getByRole('navigation', { name: 'Dein Konto' });
  // Erst wenn die Anmeldung durch ist; sonst bräche der Wechsel ins Konto sie ab.
  await page.waitForURL(({ pathname }) => !pathname.startsWith('/anmelden'));
  if (!new URL(page.url()).pathname.startsWith('/konto')) await page.goto('/konto');
  // Auf dem Handy ersetzt der offene Bereich die Liste.
  const { pathname } = new URL(page.url());
  if (page.viewportSize()!.width <= 820 && pathname.startsWith('/konto/'))
    await page.getByRole('link', { name: 'Dein Konto', exact: true }).click();
  await list.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
}

export async function expectAccessible(page: Page) {
  // Nach einem Wechsel der Seite reicht Next den Titel kurz nach dem Inhalt nach.
  await expect(page).toHaveTitle(/./);
  // Sonst misst axe Farben mitten im Einblenden eines Dialogs oder in einem Farbwechsel.
  // Nach dem Seitenwechsel kann in Chromium ein altes Animation.finished offen bleiben,
  // obwohl der Übergang schon beendet ist. Pro Bild nur die aktuell laufenden Übergänge prüfen.
  await page.waitForFunction(
    () =>
      !document
        .getAnimations()
        .some(
          (a) =>
            a.playState === 'running' &&
            a.timeline === document.timeline &&
            (a instanceof CSSTransition || a.effect?.getComputedTiming().iterations !== Infinity),
        ),
    undefined,
    { timeout: 5000 },
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  // Nichts ragt seitlich hinaus.
  // Verglichen wird mit dem Gerät: Auf dem Handy wächst innerWidth mit einem zu breiten Inhalt mit.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
}

/** Gemeinsame Aussenkanten und ein Seitenfuss, der auch bei wenig Inhalt bis unten reicht. */
export async function expectCreatorLayout(page: Page, ...parts: string[]) {
  const brand = (await page.locator('.cp-header .cp-brand').boundingBox())!;
  const member = (await page.locator('.cp-header .cp-member').boundingBox())!;
  for (const part of [...parts, '.cp-foot']) {
    const box = (await page.locator(part).boundingBox())!;
    expect(box.x, part).toBeCloseTo(brand.x, 0);
    expect(box.x + box.width, part).toBeCloseTo(member.x + member.width, 0);
  }
  await expectPageFooter(page);
}

export async function expectPageFooter(page: Page) {
  const footer = page.getByRole('contentinfo');
  await expect(footer.locator('.cp-foot')).toHaveCount(1);
  const { gap, overlap } = await footer.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      gap: document.documentElement.scrollHeight - scrollY - rect.bottom,
      overlap: document.querySelector('main')!.getBoundingClientRect().bottom - rect.top,
    };
  });
  expect(Math.abs(gap)).toBeLessThan(1);
  expect(overlap).toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
}

/** Editoren im Studio füllen das ganze Fenster. */
export async function expectFullScreen(editor: Locator) {
  const { width, height } = editor.page().viewportSize()!;
  await expect.poll(() => editor.boundingBox()).toEqual({ x: 0, y: 0, width, height });
  const title = editor.locator('.dialog-title').first();
  await expect(title.locator('.brand[aria-hidden="true"] .bars')).toBeVisible();
  await expect(title.locator('.brand + h2')).toBeVisible();
  await expect(title.locator('.brand > span:last-child')).toBeVisible({ visible: width > 640 });
}

/** Bilder für die Sichtprüfung: SHOTS=ordner pnpm test:e2e */
export async function shot(page: Page, name: string, fullPage = false) {
  const dir = process.env.SHOTS;
  if (dir) await page.screenshot({ path: join(dir, `${base.info().project.name}-${name}.png`), fullPage });
}

export const PHOTO = join(import.meta.dirname, '../public/mira.jpg');
/** Bild im Hochformat, aus der offenen Seite geschnitten. */
export const portrait = async (page: Page) => ({
  name: 'hoch.png',
  mimeType: 'image/png',
  buffer: await page.screenshot({ clip: { x: 0, y: 100, width: 200, height: 400 } }),
});
/** Profilbilder der Ansicht: gleich breit wie hoch und genau so gross wie ihr Rahmen. */
export async function expectRound(page: Page, count: number) {
  const pictures = page.locator(':is(.cp-ava, .face, .avatar .picture) img');
  await expect(pictures).toHaveCount(count);
  for (const picture of await pictures.all()) {
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    const [width, height, frame] = await picture.evaluate((img: HTMLElement) => [
      img.offsetWidth,
      img.offsetHeight,
      img.parentElement!.clientHeight,
    ]);
    expect([width, height]).toEqual([frame, frame]);
  }
}
export const newHandle = () => `e2e-${randomBytes(5).toString('hex')}`;

/** Erster Schritt des Onboardings. */
export async function fillAddress(page: Page, handle: string, birth = ['14', '03', '1996']) {
  // Erst wenn die Seite auf Eingaben reagiert, schlägt sie zum Namen eine Adresse vor.
  await expect(async () => {
    await page.getByLabel('Name der Seite').fill('');
    await page.getByLabel('Name der Seite').fill('Mira Vale');
    await expect(page.getByLabel('Adresse', { exact: true })).not.toHaveValue('', { timeout: 500 });
  }).toPass();
  await page.getByLabel('Adresse', { exact: true }).fill(handle);
  await page.getByLabel('Tag', { exact: true }).fill(birth[0]!);
  await page.getByLabel('Monat', { exact: true }).fill(birth[1]!);
  await page.getByLabel('Jahr', { exact: true }).fill(birth[2]!);
}

/** Geräteinterner Passkey-Speicher, wie ihn ein Telefon oder Laptop hat. */
export async function addAuthenticator(page: Page) {
  const client = await page.context().newCDPSession(page);
  await client.send('WebAuthn.enable');
  await client.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

/** Neuer Creator mit einer Stufe «Backstage» als Entwurf, direkt in «Mein Bereich». */
export async function openArea(page: Page) {
  const handle = newHandle();
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await page.goto('/start');
  await fillAddress(page, handle);
  for (const heading of [
    'Was machst du?',
    'Was soll deine Seite können?',
    'Wie soll sie aussehen?',
    'Womit startest du?',
  ]) {
    await page.getByRole('button', { name: 'Weiter', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeFocused();
  }
  await page.getByRole('button', { name: /Mitgliedschaft/ }).click();
  await page.getByLabel('Name der Stufe').fill('Backstage');
  await page.getByLabel('Preis im Monat').fill('8');
  await page.getByRole('button', { name: 'Fertig' }).click();
  await expect(page).toHaveURL('/seite');
  return handle;
}

/** Datei direkt über die API; die Oberfläche zum Hochladen prüft area.spec.ts. */
export async function uploadFile(page: Page, file: string, kind: 'image' | 'video' = 'image') {
  const data = await readFile(resolve(import.meta.dirname, '..', file));
  const { media_id, upload_url, headers } = await send(page, 'POST', '/media', {
    kind,
    purpose: 'content',
    file_name: basename(file),
    mime_type: kind === 'image' ? 'image/jpeg' : 'video/mp4',
    size_bytes: data.length,
  });
  await page.request.put(upload_url, { headers, data });
  await send(page, 'POST', `/media/${media_id}/complete`, {});
  await expect
    .poll(async () => (await (await page.request.get(`/v1/media/${media_id}`)).json()).status, {
      timeout: 90_000,
    })
    .toBe('ready');
  return media_id as string;
}

/** Leises Audio als WAV, ohne eine Datei im Repository. */
export function sound(name: string, seconds: number) {
  const rate = 8000;
  const data = Buffer.alloc(rate * seconds, 128);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return { name, mimeType: 'audio/wav', buffer: Buffer.concat([head, data]) };
}

/** Bringt die Seite online: Stufe fertigstellen, ersten Beitrag schreiben, zweiten Faktor einrichten. */
export async function publishPage(page: Page) {
  await addAuthenticator(page);
  const dialog = page.getByRole('dialog');
  await page.goto('/seite?aufgabe=tiers_ready');
  await dialog.getByLabel('Vorteil 1', { exact: true }).fill('Alle Beiträge');
  await dialog.getByRole('button', { name: 'Fertigstellen' }).click();
  await expect(dialog).toBeHidden();
  await page.goto('/seite?aufgabe=first_post');
  await dialog.getByLabel('Titel').fill('Hallo');
  await dialog.getByLabel('Text', { exact: true }).fill('Hallo zusammen');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();
  await page.goto('/konto/sicherheit');
  await addPasskey(page);
  await page.goto('/seite?aufgabe=publish_page');
  await dialog.getByRole('button', { name: 'Seite veröffentlichen' }).click();
  await expect(page.getByText('Deine Seite ist online.')).toBeVisible();
}

/** Richtet die Auszahlung bei der Nachbildung von Stripe ein. */
export async function setUpPayouts(page: Page) {
  await page.goto('/seite?aufgabe=payout_account');
  await page.getByRole('button', { name: 'Weiter zu Stripe' }).click();
  await expect(page).toHaveURL(/auszahlung=zurueck|\/seite$/);
  await expect(page.getByText('Deine Auszahlung ist bestätigt')).toBeVisible();
}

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
export async function withStripe(context: BrowserContext) {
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
export const send = (page: Page, method: string, path: string, body: object) =>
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

/** Vor dem Laden der Skripte kann der Klick verloren gehen. Öffnet sich der Dialog verspätet, ist kein weiterer Klick nötig. */
export async function openDialog(page: Page, button: string | RegExp, dialog = page.getByRole('dialog')) {
  let clicked = false;
  await expect(async () => {
    if (clicked && (await dialog.isVisible())) return;
    await page.getByRole('button', { name: button }).click({ timeout: 2000 });
    clicked = true;
    await expect(dialog).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  return dialog;
}

export const openCheckout = (page: Page, button: string | RegExp) => openDialog(page, button);

/** Weitere Person in einem eigenen Browser, mit eigener IP-Adresse. */
export async function openVisitor(browser: Browser, baseURL: string | undefined) {
  const ip = `10.${randomInt(255)}.${randomInt(255)}.${randomInt(1, 255)}`;
  const context = await browser.newContext({ baseURL, extraHTTPHeaders: { 'x-forwarded-for': ip } });
  return context.newPage();
}

/** Zweites Konto in einem eigenen Browser, mit eigener IP-Adresse. */
export async function openFan(browser: Browser, like: Page, ip: string) {
  const context = await browser.newContext({
    baseURL: new URL(like.url()).origin,
    viewport: like.viewportSize(),
    extraHTTPHeaders: { 'x-forwarded-for': ip },
  });
  return context.newPage();
}

/**
 * Klickt nochmals, wenn der Klick kam, bevor die Seite auf Eingaben reagiert. Wirkt er nur verspätet, ist der
 * Knopf beim nächsten Versuch weg; dann zählt allein das Ergebnis.
 */
export async function clickUntil(button: Locator, done: () => Promise<void>) {
  await expect(async () => {
    if (await button.isVisible()) await button.click({ timeout: 500 }).catch(() => {});
    await done();
  }).toPass({ timeout: 15_000 });
}

/** Öffnet auf der Startseite des Studios den Reiter mit den offenen Aufgaben. */
export async function openTasks(page: Page) {
  const tab = page.getByRole('button', { name: /^Aufgaben/ });
  await clickUntil(tab, () => expect(tab).toHaveAttribute('aria-pressed', 'true', { timeout: 1000 }));
}

/** Richtet auf der Seite des zweiten Faktors einen Passkey ein. */
export const addPasskey = (page: Page) =>
  clickUntil(page.getByRole('button', { name: 'Passkey hinzufügen' }), () =>
    expect(page.getByText('Dein Konto ist mit einem zweiten Faktor geschützt.')).toBeVisible({
      timeout: 2000,
    }),
  );

/**
 * Zahlendes Mitglied der Stufe «Backstage», direkt in der Datenbank: Ein echter Kauf bräuchte Stripe.
 * Ergibt die E-Mail-Adresse.
 */
export async function payingFan(
  handle: string,
  name: string,
  { months, status = 'active' }: { months: number; status?: string },
) {
  const email = newEmail();
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    const { rows } = await db.query(
      `with fan as (insert into users (email, display_name) values ($2, $3) returning id),
        offer as (
          select t.creator_id, t.id as tier_id, p.id as price_id, p.amount_minor
          from tiers t join creators c on c.id = t.creator_id
          join prices p on p.tier_id = t.id and p.billing_interval = 'month' and p.currency = 'CHF' and p.valid_until is null
          where c.handle = $1 limit 1),
        sub as (
          insert into subscriptions (creator_id, user_id, tier_id, price_id, currency, status, stripe_subscription_id, created_at)
          select creator_id, fan.id, tier_id, price_id, 'CHF', $5, 'sub_' || gen_random_uuid(),
            now() - make_interval(months => $4::int, hours => 1)
          from offer, fan returning *),
        follow as (
          insert into follows (creator_id, user_id, source, created_at)
          select creator_id, user_id, 'checkout', created_at from sub),
        access as (
          insert into entitlements (creator_id, user_id, resource_type, resource_id, source_type, source_id, starts_at)
          select creator_id, user_id, 'tier', tier_id, 'subscription', id, created_at from sub where status = 'active'),
        event as (
          insert into subscription_events (creator_id, subscription_id, type, mrr_delta_minor, occurred_at)
          select sub.creator_id, sub.id, 'started', offer.amount_minor, sub.created_at from sub, offer)
      select id from sub`,
      [handle, email, name, months, status],
    );
    // Einzeln, damit die Zahlungen wie im Betrieb nacheinander entstehen.
    for (let month = 0; month <= months; month++)
      await db.query(
        `with paid as (
          insert into payments (creator_id, user_id, subscription_id, status, method, currency, gross_minor,
            processing_fee_minor, platform_fee_bps, platform_fee_minor, creator_net_minor, paid_at,
            stripe_charge_id)
          select s.creator_id, s.user_id, s.id, 'succeeded', 'card', 'CHF', p.amount_minor,
            53, 500, 40, p.amount_minor - 93, s.created_at + make_interval(months => $2),
            'ch_' || gen_random_uuid()
          from subscriptions s join prices p on p.id = s.price_id where s.id = $1 returning *)
        insert into transfers (creator_id, payment_id, kind, currency, amount_minor, status, release_at)
        select creator_id, id, 'sale', currency, creator_net_minor,
          case when paid_at < now() - interval '7 days' then 'sent' else 'scheduled' end, paid_at + interval '7 days'
        from paid`,
        [rows[0].id, month],
      );
  } finally {
    await db.end();
  }
  return email;
}

/** Abrechnung für Januar 2026, wie der Cron sie nach dem Monat anlegt. */
export async function addStatement(handle: string) {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      `insert into creator_statements (creator_id, period_start, currency, totals)
      select id, '2026-01-01', 'CHF', $2 from creators where handle = $1`,
      [
        handle,
        {
          sales: [{ kind: 'subscription', count: 2, gross_minor: 1600 }],
          gross_minor: 1600,
          processing_fee_minor: 106,
          platform_fee_minor: 80,
          tax_minor: 0,
          net_minor: 1414,
          returned_gross_minor: 0,
          returned_net_minor: 0,
          referral_minor: 0,
          transferred_minor: 707,
        },
      ],
    );
  } finally {
    await db.end();
  }
}

/** Bezahltes Trinkgeld mit einer Nachricht, die auf die Freigabe wartet. Ein echter Kauf bräuchte Stripe. */
export async function addPaidMessage(handle: string, name: string, message: string) {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      `with creator as (select id from creators where handle = $1),
        fan as (insert into users (email, display_name) values ($2, $3) returning id),
        bought as (
          insert into orders (creator_id, user_id, currency, total_minor)
          select creator.id, fan.id, 'CHF', 1000 from creator, fan returning *),
        item as (
          insert into order_items (creator_id, order_id, kind, amount_minor, tip_message)
          select creator_id, id, 'tip', 1000, $4 from bought),
        paid as (
          insert into payments (creator_id, user_id, order_id, status, method, currency, gross_minor, paid_at)
          select creator_id, user_id, id, 'succeeded', 'card', 'CHF', 1000, now() from bought returning *),
        alert as (
          insert into alert_events (creator_id, event, payment_id, display_name, amount_minor, currency, message, released_at)
          select creator_id, 'tip', id, $3, 1000, 'CHF', $4, null from paid returning *)
      insert into stream_messages (creator_id, alert_event_id, status, read_aloud)
      select creator_id, id, 'pending', true from alert`,
      [handle, newEmail(), name, message],
    );
  } finally {
    await db.end();
  }
}

/** Verknüpfter Kanal, der gerade sendet. Verknüpfen ginge nur mit einem echten Konto bei der Plattform. */
export async function addLiveChannel(handle: string, platform: string, title: string) {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      `insert into integration_accounts (creator_id, platform, external_id, login, title, scopes, chat_command,
        chat_text, live_started_at, live_title, live_video_id, live_checked_at, synced_at)
      select id, $2, $3, 'mira', $4, '{}', '!support', 'Hier kannst du mich unterstützen:', now(), $5, 'video', now(), now()
      from creators where handle = $1`,
      [handle, platform, randomBytes(8).toString('hex'), title, `${title} spielt`],
    );
  } finally {
    await db.end();
  }
}

/** Beendet die laufenden Streams eines Creators. */
export async function endStreams(handle: string) {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      `update integration_accounts set live_started_at = null, live_checked_at = now()
      where creator_id = (select id from creators where handle = $1)`,
      [handle],
    );
  } finally {
    await db.end();
  }
}

/** Besuche von heute, wie das Zählen auf den Creator-Seiten sie als Tageswerte ablegt; einer davon beim Beitrag «Hallo». */
export async function countedVisits(handle: string, source: string, count: number) {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  // Gezählt wird nach Schweizer Tagen (STATS_ZONE). Kurz nach Mitternacht ist das nicht der Tag der Datenbank.
  const today = "(now() at time zone 'Europe/Zurich')::date";
  try {
    await db.query(
      `insert into analytics_daily (creator_id, day, metric, dimension, value)
      select id, ${today}, 'visits', $2, $3 from creators where handle = $1`,
      [handle, source, count],
    );
    await db.query(
      `insert into post_stats_daily (creator_id, post_id, day, source, views)
      select c.id, p.id, ${today}, $2, 1 from creators c join posts p on p.creator_id = c.id and p.title = 'Hallo'
      where c.handle = $1`,
      [handle, source],
    );
  } finally {
    await db.end();
  }
}

/** Stripe lehnt die offenen Erstattungen eines Creators ab. */
export async function rejectRefund(handle: string) {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      `update refunds set status = 'failed' where status = 'pending' and payment_id in (
        select p.id from payments p join creators c on c.id = p.creator_id where c.handle = $1)`,
      [handle],
    );
  } finally {
    await db.end();
  }
}

/** Bank bucht die neuste Zahlung eines Fans zurück und will bis dahin eine Antwort. */
export async function chargeback(email: string) {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      `with paid as (
        update payments set status = 'disputed', risk_level = 'highest', stripe_charge_id = 'ch_' || gen_random_uuid()
        where id = (select p.id from payments p join users u on u.id = p.user_id where u.email = $1
          order by p.paid_at desc limit 1)
        returning *)
      insert into disputes (creator_id, payment_id, stripe_dispute_id, amount_minor, reason, status, evidence_due_at)
      select creator_id, id, 'dp_' || gen_random_uuid(), gross_minor, 'fraudulent', 'needs_response', now() + interval '9 days'
      from paid`,
      [email],
    );
  } finally {
    await db.end();
  }
}

/** Testbild mit Ton, gross genug für zwei Fassungen. */
export function film(name: string, seconds: number) {
  const file = join(mkdtempSync(join(tmpdir(), 'aera-film-')), name);
  execFileSync('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=1280x720:r=25:d=${seconds}`],
    ...['-f', 'lavfi', '-i', `sine=330:d=${seconds}`, '-c:v', 'libx264', '-preset', 'ultrafast'],
    ...['-pix_fmt', 'yuv420p', '-c:a', 'aac', file],
  ]);
  return file;
}

/** Bezahlter Tarif, direkt in der Datenbank. Den Kauf prüft plan.spec.ts. */
export async function givePlan(handle: string, plan: 'pro' | 'premium' | 'business') {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      `insert into creator_plans (creator_id, plan_code, status, stripe_subscription_id, current_period_start, current_period_end)
      select id, $2, 'active', 'sub_' || gen_random_uuid(), now() - interval '10 days', now() + interval '20 days' from creators where handle = $1`,
      [handle, plan],
    );
  } finally {
    await db.end();
  }
}

/** Bezahlte Rechnung für einen Tarif, so wie der Worker sie bucht. */
export async function payPlan(handle: string, plan: 'pro' | 'premium' | 'business') {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    await db.query(
      `with booked as (
        insert into ledger_transactions (kind, source_key) values ('payment', 'plan/py_' || gen_random_uuid()) returning id
      ), entries as (
        insert into ledger_entries (transaction_id, account, currency, amount_minor)
        select b.id, e.account, p.currency, e.sign * p.monthly_price_minor
        from booked b, plans p, (values ('gross', 1), ('platform_fee', -1)) e (account, sign) where p.code = $2
      )
      insert into plan_payments (id, creator_id, plan_code, paid_at)
      select b.id, c.id, $2, now() from booked b, creators c where c.handle = $1`,
      [handle, plan],
    );
  } finally {
    await db.end();
  }
}
