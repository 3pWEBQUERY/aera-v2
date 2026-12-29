import { randomInt } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { creatorUrl } from '@aera/core/page';
import type { Page } from '@playwright/test';
import { expect, expectAccessible, newEmail, openArea, publishPage, setRole, signIn, test } from './helpers';

/*
 * Abnahme 16: Jede Seite besteht die automatische Prüfung der Barrierefreiheit. Dieser Test öffnet alle, die ohne
 * weitere Vorbereitung etwas zeigen. Wer eine neue Seite baut, trägt sie hier ein, sonst scheitert er.
 */
const VISITOR = [
  '/sponsoring',
  '/',
  '/abmelden',
  '/anmelden',
  '/datenschutz',
  '/entdecken',
  '/impressum',
  '/inhaltsrichtlinie',
  '/melden',
  '/nutzungsbedingungen',
  '/registrieren',
  '/roadmap',
  '/warteliste',
];
const FAN = [
  '/kooperationen',
  '/fan-pass',
  '/anfragen',
  '/bestellungen',
  '/calls',
  '/bibliothek',
  '/leseliste',
  '/bibliothek/podcasts',
  '/beteiligungen',
  '/empfehlen',
  '/kaeufe',
  '/konto/profil',
  '/mitgliedschaften',
  '/mitteilungen',
  '/postfach',
  '/start',
  '/team',
  '/uebersicht',
];
const CREATOR = [
  '/konto/benachrichtigungen',
  '/konto/datenschutz',
  '/konto/sicherheit',
  '/seite',
  '/seite/ansicht',
  '/studio',
  ...[
    'aktivitaet',
    'anfragen',
    'anfragen/angebote',
    'anfragen/angebote/neu',
    'calls',
    'calls/angebote',
    'calls/angebote/neu',
    'calls/zeiten',
    'calls/gruppen',
    'calls/gruppen/neu',
    'aktionsseiten',
    'angebote',
    'automationen',
    'avatare',
    'auswertungen',
    'beitraege',
    'beitragsansicht',
    'bestellungen',
    'bindung',
    'design',
    'discord',
    'domain',
    'einnahmen',
    'einstellungen',
    'empfehlungen',
    'exporte',
    'forum',
    'highlights',
    'forum/neu',
    'forum/auswertung',
    'chat',
    'chat/neu',
    'kalender',
    'kanaele',
    'knoepfe',
    'kooperationen',
    'kommentare',
    'kurse',
    'kurzlinks',
    'links',
    'mitglieder',
    'postfach',
    'rundnachrichten',
    'rundnachrichten/neu',
    'rabatte',
    'sammlungen',
    'serien',
    'erweiterungen',
    'stream-alerts',
    'sprachen',
    'suche',
    'tarif',
    'team',
    'umzug',
    'versand',
    'werben',
    'wunschliste',
    'ziel',
  ].map((page) => `/studio/${page}`),
];
const ADMIN = [
  'creator',
  'kennzahlen',
  'konten',
  'massnahmen',
  'meldungen',
  'plattform',
  'plattform/gebuehren',
  'plattform/hinweise',
  'protokoll',
  'server',
  'support',
  'uploads',
  'zahlungen',
].map((page) => `/admin/${page}`);
/** Diese Seiten brauchen einen Kauf, einen Link aus einer E-Mail oder einen bestimmten Fall. */
const ELSEWHERE: Record<string, string> = {
  '/admin': 'admin.spec.ts',
  '/admin/creator/[id]': 'admin.spec.ts',
  '/admin/ki': 'admin-ai.spec.ts',
  '/admin/konten/[id]': 'admin.spec.ts',
  '/admin/meldungen/[id]': 'admin.spec.ts',
  '/admin/pilot': 'admin.spec.ts',
  '/admin/support/[id]': 'admin.spec.ts',
  '/admin/zugang': 'admin.spec.ts',
  '/anfragen/[id]': 'requests.spec.ts',
  '/anfragen/neu/[handle]/[typeId]': 'requests.spec.ts',
  '/calls/[id]': 'calls.spec.ts',
  '/calls/[id]/raum': 'calls.spec.ts',
  '/calls/neu/[handle]/[typeId]': 'calls.spec.ts',
  '/calls/gruppe/[id]': 'group-sessions.spec.ts',
  '/calls/gruppe/[id]/raum': 'group-sessions.spec.ts',
  '/anmelden/bestaetigen': 'sign-in.spec.ts',
  '/anmelden/fertig': 'sign-in.spec.ts',
  '/anmelden/link': 'sign-in.spec.ts',
  '/bibliothek/kurs/[courseId]': 'courses.spec.ts',
  '/bibliothek/produkt/[productId]': 'products.spec.ts',
  '/c/[handle]/[slug]': 'website.spec.ts',
  '/c/[handle]/bundle/[slug]': 'packs.spec.ts',
  '/c/[handle]/chat': 'chat.spec.ts',
  '/c/[handle]/chat/[slug]': 'chat.spec.ts',
  '/c/[handle]/forum': 'forum.spec.ts',
  '/c/[handle]/forum/[slug]': 'forum.spec.ts',
  '/c/[handle]/forum/[slug]/[thread]': 'forum.spec.ts',
  '/c/[handle]/forum/[slug]/neu': 'forum.spec.ts',
  '/c/[handle]/forum/[slug]/wiki': 'forum-rounds.spec.ts',
  '/c/[handle]/forum/[slug]/wiki/bearbeiten': 'forum-rounds.spec.ts',
  '/c/[handle]/forum/[slug]/wiki/verlauf': 'forum-rounds.spec.ts',
  '/c/[handle]/forum/moderation': 'forum.spec.ts',
  '/c/[handle]/aktion/[slug]': 'campaigns.spec.ts',
  '/c/[handle]/aktion/test/[id]': 'growth-assistant.spec.ts',
  '/c/[handle]/kurs/[slug]': 'courses.spec.ts',
  '/c/[handle]/links/[slug]': 'links-pages.spec.ts',
  '/c/[handle]/produkt/[slug]': 'products.spec.ts',
  '/c/[handle]/serie/[id]': 'episodes.spec.ts',
  '/einladung': 'import.spec.ts',
  '/einwilligung': 'onboarding.spec.ts',
  '/einwilligung/ausweis': 'guardian-payout.spec.ts',
  '/einwilligung/auszahlung': 'guardian-payout.spec.ts',
  '/folgen/[handle]': 'fan.spec.ts',
  '/geschenk/[code]': 'gifts.spec.ts',
  '/fm': 'football.spec.ts',
  '/mein-heft': 'football.spec.ts',
  '/c/[handle]/vereinsheft/[slug]': 'football.spec.ts',
  '/studio/vereinsheft': 'football.spec.ts',
  '/fm-obs': 'football.spec.ts',
  '/hilfe/[[...path]]': 'help.spec.ts',
  '/nachricht/[handle]': 'inbox.spec.ts',
  '/stream-alerts': 'alerts.spec.ts',
  '/stream-freigabe': 'stream.spec.ts',
  '/stream-overlay': 'stream.spec.ts',
  '/stream-shop/[handle]': 'episodes.spec.ts',
  '/studio/auswertungen/[postId]': 'income.spec.ts',
  '/studio/angebote/tests': 'growth-assistant.spec.ts',
  '/studio/assistent': 'growth-assistant.spec.ts',
  '/studio/chat/[id]': 'chat.spec.ts',
  '/studio/forum/[id]': 'forum.spec.ts',
  '/studio/forum/meldungen': 'forum.spec.ts',
  '/studio/highlights/[id]': 'highlights.spec.ts',
  '/studio/kurse/[courseId]': 'courses.spec.ts',
  '/studio/mitglieder/[userId]': 'members.spec.ts',
  '/studio/pilot': 'admin.spec.ts',
  // Eigene Arbeitsfläche mit Werkzeugleiste und eingebetteter Desktop- oder Mobilvorschau.
  '/studio/website': 'website.spec.ts',
  '/termin': 'links-booking.spec.ts',
};

/** Eigene IP-Adresse je Seite, sonst zählen alle Aufrufe gegen dieselbe Anfragegrenze. */
let count = 0;
const freshAddress = (page: Page) =>
  page.setExtraHTTPHeaders({ 'x-forwarded-for': `10.250.${randomInt(255)}.${(count++ % 254) + 1}` });

test('kennt jede Seite', () => {
  const app = join(import.meta.dirname, '../app');
  const routes = readdirSync(app, { recursive: true, encoding: 'utf8' })
    .filter((file) => /(^|\/)page\.tsx$/.test(file))
    .map((file) => `/${file.replace(/\/?page\.tsx$/, '')}`);
  const visited = [...VISITOR, ...FAN, ...CREATOR, ...ADMIN];
  const missing = routes.filter((route) => {
    // [[...bereich]] steht für die Seite selbst und alles darunter.
    const base = route.replace(/\/\[\[\.\.\.\w+\]\]$/, '');
    const found = visited.some((path) => path === route || (base !== route && path.startsWith(base)));
    return (
      !found &&
      !ELSEWHERE[route] &&
      !['/c/[handle]', '/c/[handle]/beitrag/[slug]', '/c/[handle]/links'].includes(route)
    );
  });
  expect(missing).toEqual([]);
});

// Separate accounts and time budgets keep the full audit reproducible on small CI runners.
async function audit(visitor: Page, paths: string[]) {
  const wrong: string[] = [];
  for (const path of paths) {
    await test.step(path, async () => {
      await freshAddress(visitor);
      const response = await visitor.goto(path);
      if (response!.status() !== 200) wrong.push(`${path} antwortet mit ${response!.status()}`);
      await expect(visitor.getByRole('heading', { level: 1 }).first()).toBeAttached();
      await expectAccessible(visitor).catch((error: Error) => wrong.push(`${path}: ${error.message}`));
    });
  }
  expect(wrong).toEqual([]);
}

test('Barrierefreiheit für Fans', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await audit(page, FAN);
});

test('Barrierefreiheit für Gäste', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const site = creatorUrl(baseURL!, handle);
  const guests = await browser.newContext({ baseURL });
  const visitor = await guests.newPage();
  try {
    await audit(visitor, [...VISITOR, site, `${site}/beitrag/hallo`, `${site}/links`]);
  } finally {
    await guests.close();
  }
});

for (const [group, pages] of [
  ['Studio', CREATOR],
  ['Administration', ADMIN],
] as const) {
  for (let i = 0; i < pages.length; i += 18) {
    test(`Barrierefreiheit im Bereich ${group} ab ${pages[i]}`, async ({ page }) => {
      test.setTimeout(120_000);
      await openArea(page);
      await publishPage(page);
      const me = (await (await page.request.get('/v1/me')).json()) as { email: string };
      setRole('admin', me.email);
      await audit(page, pages.slice(i, i + 18));
    });
  }
}

test('zeigt alle Seiten im Studio gleich breit wie das Postfach', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Auf dem Handy füllt jede Seite den Bildschirm.');
  test.setTimeout(120_000);
  await openArea(page);
  await page.setViewportSize({ width: 1920, height: 1000 });
  const widths: Record<string, number> = {};
  for (const path of CREATOR.filter((entry) => entry.startsWith('/studio'))) {
    await freshAddress(page);
    await page.goto(path);
    // Die Bestellliste ersetzt beim Laden den Platzhalter, der dann keine Breite mehr hat.
    if (path === '/studio/bestellungen') {
      await expect(page.getByRole('combobox', { name: 'Status' })).toBeVisible();
    }
    // Auch beim Versand wird der Platzhalter durch ein nachgeladenes Formular ersetzt.
    if (path === '/studio/versand') {
      await expect(page.locator('main form.shipping-setup')).toBeVisible();
    }
    // Alles unter der Überschrift; einzelne Reiter und Hinweise dürfen schmaler sein.
    const content = page.locator('main > :not(.heading)');
    await expect(content.first()).toBeAttached();
    widths[path] = await content.evaluateAll((all) =>
      Math.max(...all.map((element) => Math.round(element.getBoundingClientRect().width))),
    );
  }
  const width = widths['/studio/postfach']!;
  expect(width).toBeGreaterThan(1300);
  // Mit eingeklappter Seitenleiste wächst jede Seite um denselben Platz.
  await page.getByRole('button', { name: 'Seitenleiste einklappen' }).click();
  for (const path of ['/studio/postfach', '/studio/design']) {
    await page.goto(path);
    const box = page.locator('main > :not(.heading)').last();
    await expect.poll(async () => Math.round((await box.boundingBox())!.width)).toBe(width + 172);
  }
  expect(Object.entries(widths).filter(([, other]) => other !== width)).toEqual([]);
});
