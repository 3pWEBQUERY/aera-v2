import {
  clickUntil,
  expect,
  expectAccessible,
  newEmail,
  openArea,
  openCheckout,
  openFan,
  openVisitor,
  publishPage,
  send,
  setUpPayouts,
  shot,
  signIn,
  test,
  withStripe,
} from './helpers';

test.use({ actionTimeout: 15_000 });
const forum = (page: Parameters<typeof send>[0]) =>
  send(page, 'POST', '/forums', {
    name: 'Allgemein',
    access: ['read', 'thread', 'comment'].map((action) => ({ action, kind: 'public' })),
    auto: { links: 'allowed', seconds_between: 0 },
  });

test('Der Creator eröffnet eine Fragerunde, eine bezahlte Frage steht oben und wird beantwortet', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const handle = await openArea(page);
  await publishPage(page);
  await setUpPayouts(page);
  await forum(page);
  const board = `/c/${handle}/forum/allgemein`;

  await page.goto(`${board}/neu`);
  await expect(async () => {
    await page.getByRole('button', { name: 'Fragerunde' }).click();
    await expect(page.getByLabel('Ende', { exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByLabel('Titel').fill('Fragt mich alles zum neuen Album');
  await page.getByLabel('Erst später beginnen').check();
  await page.getByLabel('Beginn', { exact: true }).fill('2099-01-02');
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.getByText('Das Ende muss nach dem Beginn liegen.')).toBeVisible();
  await expect(page.getByLabel('Ende', { exact: true })).toBeFocused();
  await page.getByLabel('Erst später beginnen').uncheck();
  await page.getByLabel(/Bezahlte Fragen anbieten/).check();
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.getByLabel('Preis je Frage')).toBeFocused();
  await page.getByLabel('Preis je Frage').fill('15');
  await expectAccessible(page);
  await shot(page, 'fragerunde-neu', true);
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Fragt mich alles' })).toBeVisible();
  await expect(page.getByText('Antworte direkt unter einer Frage.')).toBeVisible();
  const thread = page.url();

  // Zuerst eine kostenlose Frage, dann eine bezahlte.
  const fan = await openFan(browser, page, '10.78.1.1');
  await withStripe(fan.context());
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(thread);
  const field = fan.getByRole('textbox', { name: 'Deine Frage' });
  await field.click();
  await field.pressSequentially('Wann kommt die Tour?');
  await fan.getByLabel('Dein Name').fill('Lea Brunner');
  await fan.getByRole('button', { name: 'Frage stellen' }).click();
  await expect(fan.getByRole('heading', { name: 'Eine Frage', exact: true })).toBeVisible();
  await field.click();
  await field.pressSequentially('Wovon handelt das dritte Lied?');
  await fan.getByLabel(/oben anzeigen lassen/).check();
  await expectAccessible(fan);
  await shot(fan, 'fragerunde-frage', true);
  const checkout = await openCheckout(fan, 'Weiter, CHF 15');
  await expect(checkout.getByText(/Beantwortet Mira Vale deine Frage nicht bis/)).toBeVisible();
  await checkout.getByLabel(/Die Frage soll sofort im Forum erscheinen/).check();
  await expectAccessible(fan);
  await shot(fan, 'fragerunde-kasse');
  await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await checkout.getByRole('button', { name: 'CHF 15 bezahlen' }).click();
  await expect(checkout.getByRole('heading', { name: 'Frage gestellt' })).toBeVisible();
  await checkout.getByRole('button', { name: 'Schliessen' }).click();
  await expect(fan.getByRole('heading', { name: '2 Fragen', exact: true })).toBeVisible();
  const first = fan.locator('.fcomment').first();
  await expect(first).toContainText('Wovon handelt das dritte Lied?');
  await expect(first).toContainText('Bezahlte Frage');
  await expect(first).toContainText('CHF 15, Antwort bis');
  // Der Entwurf ist erledigt.
  await expect(field).toHaveText('');
  await fan.reload();
  await expect(field).toHaveText('');

  // Von der Aufgabe im Studio zur Antwort.
  await page.goto('/studio');
  const side = page.getByRole('region', { name: 'Aktivität und Aufgaben' });
  await expect(side.getByText('hat eine bezahlte Frage gestellt')).toBeVisible();
  await clickUntil(side.getByRole('button', { name: /^Aufgaben/ }), () =>
    expect(side.getByRole('link', { name: /Eine bezahlte Frage/ })).toBeVisible({ timeout: 1000 }),
  );
  await page.getByRole('link', { name: /Eine bezahlte Frage beantworten/ }).click();
  await expect(page).toHaveURL(/fragen=offen/);
  await expect(page.getByText('Eine bezahlte Frage wartet auf Antwort')).toBeVisible();
  await expectAccessible(page);
  const paid = page.locator('.fcomment').first();
  await expect(async () => {
    await paid.getByRole('button', { name: 'Lea Brunner antworten' }).click();
    await expect(page.getByRole('textbox', { name: 'Lea Brunner antworten' })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole('textbox', { name: 'Lea Brunner antworten' }).fill('Von meiner Grossmutter.');
  await paid.locator('form').getByRole('button', { name: 'Antworten', exact: true }).click();
  await expect(paid).toContainText('CHF 15, beantwortet');
  await page.getByRole('link', { name: 'Beantwortet', exact: true }).click();
  await expect(page.getByText('Von meiner Grossmutter.')).toBeVisible();
  await expect(page.getByText('Wann kommt die Tour?')).toHaveCount(0);
  await fan.reload();
  await expect(first).toContainText('Beantwortet');
  await expectAccessible(fan);
  await shot(fan, 'fragerunde', true);
  await fan.goto(board);
  await expect(fan.getByText('Fragerunde: Läuft')).toBeVisible();
  await expectAccessible(fan);

  // Die Auswertung zählt mit.
  await page.goto('/studio/forum');
  await page.getByRole('link', { name: 'Auswertung', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Auswertung' })).toBeVisible();
  await expect(page.locator('.figures')).toContainText('50%');
  await page.getByRole('button', { name: 'Neue Themen', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Neue Themen pro Tag' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'forum-auswertung', true);
  await page.getByRole('link', { name: '1 Jahr' }).click();
  await expect(page).toHaveURL('/studio/forum/auswertung?tage=365');
  await expect(page.getByRole('button', { name: 'Aktive Mitglieder', exact: true })).toHaveCount(0);
});

test('Ein Forum bekommt eine Wiki-Seite mit früheren Fassungen', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  await forum(page);
  const board = `/c/${handle}/forum/allgemein`;
  const visitor = await openVisitor(browser, baseURL);
  await visitor.goto(board);
  await expect(visitor.getByRole('link', { name: 'Wiki', exact: true })).toHaveCount(0);
  expect((await visitor.goto(`${board}/wiki`))?.status()).toBe(404);

  await page.goto(board);
  await expect(page.getByRole('link', { name: 'Wiki schreiben' })).toBeVisible();
  await page.goto(`${board}/wiki`);
  await expect(page.getByText('Hier sammelst du')).toBeVisible();
  await expectAccessible(page);
  await page.goto(`${board}/wiki/bearbeiten`);
  const text = page.getByRole('textbox', { name: 'Text der Seite' });
  await text.click();
  for (const [title, words] of [
    ['Regeln', 'Seid nett zueinander.'],
    ['Häufige Fragen', 'Neue Lieder erscheinen am Freitag.'],
    ['Technik', 'Ich nehme zuhause auf.'],
  ]) {
    await text.pressSequentially(`## ${title}`);
    await text.press('Enter');
    await text.pressSequentially(words!);
    await text.press('Enter');
  }
  await expectAccessible(page);
  await shot(page, 'wiki-bearbeiten', true);
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.getByRole('navigation', { name: 'Inhalt' })).toBeVisible();
  await expect(page).toHaveURL(`${board}/wiki`);

  await visitor.goto(board);
  await expect(visitor.getByRole('link', { name: 'Wiki', exact: true })).toBeVisible();
  await visitor.goto(`${board}/wiki`);
  await visitor.getByRole('link', { name: 'Technik' }).click();
  await expect(visitor.getByRole('heading', { name: 'Technik' })).toBeInViewport();
  await expect(visitor.getByRole('link', { name: 'Bearbeiten' })).toHaveCount(0);
  await expectAccessible(visitor);
  await shot(visitor, 'wiki', true);

  // Zwei schreiben gleichzeitig: Die zweite Fassung überschreibt die erste nicht.
  await page.goto(`${board}/wiki/bearbeiten`);
  const forumId = (await listForums(page))[0]!.id;
  await send(page, 'PUT', `/forums/${forumId}/wiki`, {
    blocks: [{ kind: 'paragraph', content: { text: 'Alles weg.' } }],
    revision: 1,
  });
  await text.click();
  await text.pressSequentially('Noch etwas.');
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.getByText('Jemand anderes hat diese Seite inzwischen geändert.')).toBeVisible();
  await expect(text).toContainText('Noch etwas.');

  // Die erste Fassung lässt sich zurückholen.
  page.once('dialog', (dialog) => void dialog.accept());
  await page.goto(`${board}/wiki/verlauf`);
  await expect(page.getByRole('listitem').filter({ hasText: 'Fassung 2' })).toContainText('Aktuell');
  await expectAccessible(page);
  await page.goto(`${board}/wiki/verlauf?fassung=1`);
  await expect(page.getByText('Seid nett zueinander.')).toBeVisible();
  await page.goto(`${board}/wiki/bearbeiten?fassung=1`);
  await expect(page.getByText('Du bearbeitest Fassung 1.')).toBeVisible();
  await expect(text).toContainText('Seid nett zueinander.');
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.getByRole('navigation', { name: 'Inhalt' })).toBeVisible();
});

const listForums = (page: Parameters<typeof send>[0]) =>
  page.evaluate(async () => {
    const response = await fetch('/v1/forums');
    return ((await response.json()) as { items: { id: string }[] }).items;
  });
