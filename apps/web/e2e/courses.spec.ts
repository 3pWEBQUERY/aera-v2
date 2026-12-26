import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import {
  clickUntil,
  expect,
  expectAccessible,
  expectCreatorLayout,
  expectFullScreen,
  film,
  newEmail,
  openCheckout,
  openFan,
  payingFan,
  PHOTO,
  send,
  shot,
  signIn,
  test,
} from './helpers';
import { openShop, visitor } from './shop';

const dialogOf = (page: Page) => page.getByRole('dialog');
const paragraph = (text: string) => [{ kind: 'paragraph', content: { text } }];

/** Kurs mit zwei Modulen über die API; das zweite öffnet erst nach einer Woche. */
async function addCourse(page: Page, handle: string, extra: object = {}) {
  const course = await send(page, 'POST', '/courses', {
    name: 'Songwriting in vier Schritten',
    description: 'Von der ersten Idee bis zum fertigen Lied.',
    certificate: true,
    prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 4900, billing_interval: 'once' }],
    ...extra,
  });
  const add = async (title: string, more: object = {}) =>
    (await send(page, 'POST', `/courses/${course.id}/modules`, { title, ...more })).modules.at(-1).id;
  const first = await add('Die Idee');
  const lesson = (module_id: string, body: object) =>
    send(page, 'POST', `/courses/${course.id}/lessons`, { module_id, ...body });
  await lesson(first, {
    kind: 'text',
    title: 'Woher Ideen kommen',
    blocks: paragraph('Schreib jeden Tag eine Zeile.'),
  });
  await lesson(first, {
    kind: 'quiz',
    title: 'Kurz geprüft',
    quiz: {
      pass_percent: 70,
      questions: [
        {
          question: 'Wie oft schreibst du?',
          answers: [
            { text: 'Jeden Tag', correct: true },
            { text: 'Nie', correct: false },
          ],
        },
        {
          question: 'Was hilft dabei?',
          answers: [
            { text: 'Ein Notizbuch', correct: true },
            { text: 'Ein Spaziergang', correct: true },
            { text: 'Abwarten', correct: false },
          ],
        },
      ],
    },
  });
  return { ...course, handle, add, lesson } as {
    id: string;
    slug: string;
    add: typeof add;
    lesson: typeof lesson;
  };
}

test('zeigt die Creator-Navigation bei Kursen, Beiträgen und Treffern und lässt die Link-Seite eigenständig', async ({
  page,
}) => {
  const shop = await openShop(page);
  const course = await addCourse(page, shop.handle);
  await send(page, 'PATCH', `/courses/${course.id}`, { status: 'published' });
  await send(page, 'PATCH', '/creators/me/theme', { layout: 'banner' });
  const { page: fan } = await visitor(page);
  await fan.goto(shop.home);
  const tabs = fan.getByRole('navigation', { name: 'Abschnitte' });
  await expectCreatorLayout(fan, '.cp-hero', '.cp-tabs', '.cp-main');
  const labels = await tabs.getByRole('link').allTextContents();
  expect(labels).toContain('Kurse');
  expect(labels).toContain('Beiträge');
  for (const [path, section] of [
    [`/kurs/${course.slug}`, 'courses'],
    [`/beitrag/${shop.slug}`, 'posts'],
    ['/?suche=Musik', 'posts'],
  ] as const) {
    await fan.goto(shop.home + path);
    const header = fan.getByRole('banner');
    await expect(header.getByRole('link', { name: 'Mira Vale' })).toHaveAttribute('href', shop.home);
    await expect(header.getByRole('button', { name: /Sprache/ })).toBeVisible();
    await expect(header.getByRole('link', { name: 'Registrieren' })).toBeVisible();
    const login = await header.getByRole('link', { name: 'Anmelden' }).getAttribute('href');
    expect(new URL(login!).searchParams.get('weiter')).toBe(`/c/${shop.handle}${path}`);
    await expect(fan.getByRole('main')).toHaveAttribute('id', 'inhalt');
    await expect(tabs.getByRole('link')).toHaveText(labels);
    await expectCreatorLayout(fan, '.cp-tabs', '.article');
    await expect(tabs.locator('[aria-current]')).toBeInViewport();
    await expect(tabs.locator('[aria-current]')).toHaveAttribute('href', shop.home + '#abschnitt-' + section);
    const bar = (await header.boundingBox())!;
    expect((await fan.getByRole('main').boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  }
  await tabs.getByRole('link', { name: 'Kurse' }).click();
  await expect(fan).toHaveURL(shop.home + '/#abschnitt-courses');
  await expect(fan.locator('#abschnitt-courses')).toBeInViewport();
  const nav = (await tabs.boundingBox())!;
  expect((await fan.locator('#abschnitt-courses').boundingBox())!.y).toBeGreaterThanOrEqual(
    nav.y + nav.height - 1,
  );
  await fan.goto(shop.home + '/links');
  await expect(fan.getByRole('banner')).toHaveCount(0);
  await expect(tabs).toHaveCount(0);
  await expect(fan.getByRole('main')).toHaveAttribute('id', 'inhalt');
  await expect(fan.getByRole('contentinfo').getByRole('button', { name: /Sprache/ })).toBeVisible();
  await fan.getByRole('link', { name: 'Zur ganzen Seite' }).click();
  await expect(tabs.getByRole('link')).toHaveText(labels);
});

test('legt einen Kurs mit Modulen, Video und Quiz an und verkauft ihn', async ({ page }) => {
  test.setTimeout(240_000);
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const shop = await openShop(page);
  const dialog = dialogOf(page);
  const toast = page.locator('.toast');

  await page.goto('/studio/kurse');
  await expectAccessible(page);
  await clickUntil(page.getByRole('button', { name: 'Kurs anlegen' }), () =>
    expect(dialog).toBeVisible({ timeout: 1000 }),
  );
  await expectFullScreen(dialog);
  await dialog.getByRole('button', { name: 'Weiter zu den Lektionen' }).click();
  await expect(dialog.getByText('Gib dem Kurs einen Namen.')).toBeVisible();
  await dialog.getByLabel('Name des Kurses').fill('Songwriting');
  await dialog.getByLabel('Beschreibung').fill('Von der Idee bis zum fertigen Lied.');
  await dialog.getByTestId('product-cover').setInputFiles(PHOTO);
  await expect(dialog.getByRole('button', { name: 'Bild ändern' })).toBeVisible({ timeout: 30_000 });
  await dialog.getByLabel('Zertifikat nach dem Abschluss').check();
  await expectAccessible(page);
  await shot(page, '130-kurs-angaben', true);
  await dialog.getByRole('button', { name: 'Weiter zu den Lektionen' }).click();
  await expect(page).toHaveURL(/\/studio\/kurse\/[\da-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Songwriting' })).toBeVisible();

  // Ohne Inhalt und Preis erscheint nichts.
  const publish = page.getByRole('button', { name: 'Veröffentlichen' });
  await clickUntil(publish, () =>
    expect(page.getByText('Es fehlt noch mindestens eine Lektion.')).toBeVisible({ timeout: 1000 }),
  );

  await page.getByRole('button', { name: 'Modul hinzufügen' }).click();
  await dialog.getByLabel('Name des Moduls').fill('Die Idee');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('heading', { name: 'Die Idee' })).toBeVisible();
  await page.getByRole('button', { name: 'Modul hinzufügen' }).click();
  await dialog.getByLabel('Name des Moduls').fill('Der Text');
  await dialog.getByLabel('Einige Tage nach dem Beginn').check();
  await dialog.getByLabel('Tage nach dem Beginn', { exact: true }).fill('0');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByText('Gib eine Zahl von 1 bis 365 ein.')).toBeVisible();
  await expectAccessible(page);
  await dialog.getByLabel('Tage nach dem Beginn', { exact: true }).fill('7');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('7 Tage nach dem Beginn')).toBeVisible();

  const add = (title: string) => page.getByRole('button', { name: `${title}: Lektion hinzufügen` });
  await add('Die Idee').click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByText('Lade ein Video hoch.')).toBeVisible();
  await dialog.getByTestId('lesson-file').setInputFiles(film('Willkommen.mp4', 3));
  await expect(dialog.getByText('Willkommen.mp4')).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByLabel('Titel der Lektion')).toHaveValue('Willkommen');
  await dialog.getByRole('textbox', { name: 'Text dazu, freiwillig' }).fill('Schön, dass du da bist.');
  await expectAccessible(page);
  await shot(page, '131-lektion-video', true);
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(toast).toContainText('Gespeichert.');

  await add('Die Idee').click();
  await dialog.getByLabel('Titel der Lektion').fill('Kurz geprüft');
  await dialog.getByLabel('Quiz', { exact: true }).check();
  await dialog.getByLabel('Frage 1', { exact: true }).fill('Wie oft schreibst du?');
  await dialog.getByLabel('Antwort 1', { exact: true }).fill('Jeden Tag');
  await dialog.getByLabel('Antwort 2', { exact: true }).fill('Nie');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByText('Jede Frage braucht einen Text')).toBeVisible();
  await dialog.getByLabel('Antwort 1 ist richtig').check();
  await expectAccessible(page);
  await shot(page, '132-lektion-quiz', true);
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('button', { name: /^Kurz geprüft Quiz/ })).toBeVisible();

  await add('Der Text').click();
  await dialog.getByLabel('Titel der Lektion').fill('Die erste Strophe');
  await dialog.getByLabel('Text', { exact: true }).first().check();
  await dialog.getByRole('textbox', { name: 'Text', exact: true }).fill('Beginne mit einem Bild.');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('button', { name: /^Die erste Strophe Text/ })).toBeVisible();

  // Am Rand wandert eine Lektion ins nächste Modul und zurück.
  const second = page.getByRole('region', { name: 'Der Text' });
  await page.getByRole('button', { name: 'Kurz geprüft nach unten' }).click();
  await expect(second.getByText('Kurz geprüft')).toBeVisible();
  await page.getByRole('button', { name: 'Kurz geprüft nach oben' }).click();
  await expect(second.getByText('Kurz geprüft')).toHaveCount(0);

  await publish.click();
  await expect(page.getByText('Lege einen Preis fest oder wähle eine Stufe.')).toBeVisible();
  await page.getByRole('button', { name: 'Angaben und Preis' }).click();
  await dialog.getByLabel('Betrag').fill('49');
  await dialog.getByLabel('Backstage').check();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Enthalten in Backstage')).toBeVisible();
  await publish.click();
  await expect(toast).toContainText('Dein Kurs ist auf deiner Seite.');
  // Die Meldung kommt vor dem neuen Stand der Seite; sonst wechselt der Knopf mitten in der Prüfung die Farbe.
  await expect(page.getByRole('button', { name: 'Zurücknehmen' })).toBeVisible();
  await expect(page.getByText('Ein Video wird noch umgewandelt.')).toHaveCount(0, { timeout: 90_000 });
  await expectAccessible(page);
  await shot(page, '133-kurs-studio', true);
  await page.goto('/studio/kurse');
  await expect(page.getByRole('link', { name: /Songwriting/ })).toContainText('3 Lektionen');
  await expectAccessible(page);

  const fan = await visitor(page);
  await fan.page.goto(shop.home);
  await expect(fan.page.getByRole('heading', { name: 'Kurse' })).toBeVisible();
  await expectAccessible(fan.page);
  await shot(fan.page, '134-seite-kurse', true);
  await fan.page.getByRole('link', { name: /Songwriting/ }).click();
  await expect(fan.page).toHaveURL(`${shop.home}/kurs/songwriting`);
  await expect(fan.page.getByText('Enthalten in «Backstage»')).toBeVisible();
  await expect(fan.page.getByText(/Öffnet 7 Tage nach dem Beginn/)).toBeVisible();
  await expectAccessible(fan.page);
  await shot(fan.page, '135-kursseite', true);
  await openCheckout(fan.page, 'Kaufen');
  const checkout = dialogOf(fan.page);
  await checkout.getByLabel('E-Mail').fill(newEmail());
  await checkout.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await checkout.getByLabel(/Ich möchte sofort Zugang/).check();
  await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await checkout.getByRole('button', { name: 'CHF 49 bezahlen' }).click();
  await expect(checkout.getByRole('heading', { name: 'Gekauft' })).toBeVisible({ timeout: 5000 });
  await expect(checkout.getByText('Der Kurs liegt jetzt in deiner Bibliothek.')).toBeVisible();
  await checkout.getByRole('button', { name: 'Schliessen' }).click();
  await expect(fan.page.getByRole('link', { name: 'Zum Kurs' })).toHaveAttribute(
    'href',
    /\/bibliothek\/kurs\/[\da-f-]{36}$/,
  );

  await page.goto('/studio');
  await expect(page.getByText('hat «Songwriting» gekauft')).toBeVisible();
  await page.goto('/studio/einnahmen');
  await expect(page.getByText('Songwriting').first()).toBeVisible();
  expect(problems).toEqual([]);
});

test('lernt mit Fortschritt und Quiz und bekommt ein Zertifikat', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const { handle } = await openShop(page);
  const tiers = (await (await page.request.get('/v1/tiers')).json()) as { items: { id: string }[] };
  const course = await addCourse(page, handle, { prices: [], tier_ids: [tiers.items[0]!.id] });
  const later = await course.add('Der Text', { release_days: 7 });
  await course.lesson(later, { kind: 'text', title: 'Die erste Strophe', blocks: paragraph('Ein Bild.') });
  await send(page, 'PATCH', `/courses/${course.id}`, { status: 'published' });

  const fan = await openFan(browser, page, '10.72.0.2');
  await signIn(fan, await payingFan(handle, 'Nora Frei', { months: 0 }));
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto('/bibliothek');
  const item = fan.getByRole('link', { name: /Songwriting in vier Schritten/ });
  await item.first().click();
  await expect(fan.getByRole('heading', { level: 1, name: 'Songwriting in vier Schritten' })).toBeVisible();
  await expect(fan.getByRole('heading', { name: 'Woher Ideen kommen' })).toBeVisible();
  await expect(fan.getByText('Schreib jeden Tag eine Zeile.')).toBeVisible();
  await expect(fan.getByText('0 von 3 Lektionen erledigt')).toBeVisible();
  const contents = fan.getByRole('navigation', { name: 'Inhalt des Kurses' });
  await expect(contents.getByText(/^Öffnet am /)).toBeVisible();
  await expect(contents.getByRole('link', { name: /Die erste Strophe/ })).toHaveCount(0);
  await expectAccessible(fan);
  await shot(fan, '136-lernansicht', true);

  await clickUntil(fan.getByRole('button', { name: 'Erledigt und weiter' }), () =>
    expect(fan.getByRole('heading', { level: 2, name: 'Kurz geprüft' })).toBeVisible({ timeout: 2000 }),
  );
  await expect(fan.getByText('1 von 3 Lektionen erledigt')).toBeVisible();
  const check = fan.getByRole('button', { name: 'Antworten prüfen' });
  await clickUntil(check, () =>
    expect(fan.getByText('Beantworte zuerst alle Fragen.')).toBeVisible({ timeout: 1000 }),
  );
  await fan.getByLabel('Jeden Tag').check();
  await fan.getByLabel('Ein Notizbuch').check();
  await check.click();
  await expect(fan.getByText('50 % richtig. Zum Bestehen brauchst du 70 %.')).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '137-quiz', true);
  await fan.getByRole('button', { name: 'Nochmals versuchen' }).click();
  await fan.getByLabel('Jeden Tag').check();
  await fan.getByLabel('Ein Notizbuch').check();
  await fan.getByLabel('Ein Spaziergang').check();
  await check.click();
  await expect(fan.getByText('Bestanden mit 100 %.')).toBeVisible();
  await expect(fan.getByText('2 von 3 Lektionen erledigt')).toBeVisible();

  // Die Bibliothek zeigt den Stand, und der Kurs geht dort weiter, wo man aufgehört hat.
  await fan.goto('/bibliothek');
  await expect(fan.getByText(/2 von 3 Lektionen/)).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '138-bibliothek', true);

  // Öffnet der Creator das zweite Modul, lässt sich der Kurs abschliessen.
  await send(page, 'PATCH', `/courses/${course.id}/modules/${later}`, { release_days: null });
  await fan.goto(`/bibliothek/kurs/${course.id}`);
  await expect(fan.getByRole('heading', { level: 2, name: 'Die erste Strophe' })).toBeVisible();
  const name = fan.getByLabel('Name auf dem Zertifikat');
  await clickUntil(fan.getByRole('button', { name: 'Als erledigt markieren' }), () =>
    expect(name).toBeVisible({ timeout: 2000 }),
  );
  await expect(name).toHaveValue('Nora Frei');
  await expectAccessible(fan);
  await fan.getByRole('button', { name: 'Zertifikat ausstellen' }).click();
  await expect(fan.getByText(/^Ausgestellt auf Nora Frei am /)).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '139-zertifikat', true);
  const [file] = await Promise.all([
    fan.waitForEvent('download'),
    fan.getByRole('link', { name: 'Zertifikat laden (PDF)' }).click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/^zertifikat-.+\.pdf$/);
  const pdf = await file.path();
  expect((await readFile(pdf)).subarray(0, 5).toString()).toBe('%PDF-');
  if (process.env.SHOTS) await file.saveAs(`${process.env.SHOTS}/zertifikat.pdf`);

  await page.goto('/studio/kurse');
  await expect(page.getByRole('link', { name: /Songwriting/ })).toContainText('1 Teilnehmer');
});

test('nimmt einen Kurs mit einem Produkt in ein Bundle auf', async ({ page }) => {
  test.setTimeout(120_000);
  const shop = await openShop(page);
  const course = await addCourse(page, shop.handle);
  await send(page, 'PATCH', `/courses/${course.id}`, { status: 'published' });
  const { id } = await send(page, 'POST', '/products', {
    kind: 'license_key',
    name: 'Notizbuch',
    prices: [{ currency: 'CHF', model: 'fixed', amount_minor: 1000, billing_interval: 'once' }],
  });
  await send(page, 'POST', `/products/${id}/license-keys`, { keys: ['BUCH-1'] });
  await send(page, 'PATCH', `/products/${id}`, { status: 'published' });

  await page.goto('/studio/angebote');
  const dialog = dialogOf(page);
  await clickUntil(page.getByRole('button', { name: 'Bundle anlegen' }), () =>
    expect(dialog).toBeVisible({ timeout: 1000 }),
  );
  await dialog.getByLabel('Name des Bundles').fill('Startpaket');
  await dialog.getByLabel('Notizbuch').check();
  await dialog.getByLabel(/Songwriting in vier Schritten/).check();
  await expect(dialog.getByText('Einzeln zusammen CHF 59')).toBeVisible();
  await dialog.getByLabel('Betrag').fill('50');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.locator('.offer-row').filter({ hasText: 'Startpaket' })).toContainText(
    '1 Produkt, 1 Kurs',
  );

  const fan = await visitor(page);
  await fan.page.goto(`${shop.home}/bundle/startpaket`);
  await expect(fan.page.getByRole('link', { name: 'Songwriting in vier Schritten' })).toHaveAttribute(
    'href',
    `${shop.home}/kurs/${course.slug}`,
  );
  await expectAccessible(fan.page);
});
