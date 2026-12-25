import {
  clickUntil,
  isolateRequests,
  openArea,
  publishPage,
  setUpPayouts,
  signIn,
  withStripe,
  expect,
  expectAccessible,
  linkFor,
  newEmail,
  openCheckout,
  send,
  shot,
  test,
} from './helpers';
import { openShop, visitor } from './shop';

test('wechselt, pausiert und kündigt eine Mitgliedschaft und zeigt die Belege', async ({ page }) => {
  test.setTimeout(120_000);
  const shop = await openShop(page);
  const price = (amount_minor: number) => ({
    currency: 'CHF',
    model: 'fixed',
    amount_minor,
    billing_interval: 'month',
  });
  await send(page, 'POST', '/tiers', {
    name: 'Kleine Runde',
    benefits: ['Alle Beiträge'],
    status: 'published',
    prices: [price(400)],
  });
  await send(page, 'POST', '/tiers', {
    name: 'Grosse Runde',
    benefits: ['Alle Beiträge'],
    status: 'published',
    prices: [price(1500)],
  });

  // Im Studio den Rabatt festlegen, den Mitglieder beim Kündigen sehen.
  await page.goto('/studio/angebote');
  const discount = page.getByRole('region', { name: 'Rabatt beim Kündigen' });
  await discount.getByLabel('Rabatt', { exact: true }).selectOption('20');
  await expect(async () => {
    await discount.getByRole('button', { name: 'Rabatt speichern' }).click({ timeout: 1000 });
    await expect(page.getByText('Rabatt gespeichert')).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expectAccessible(page);
  await discount.scrollIntoViewIfNeeded();
  await shot(page, '69-rabatt-beim-kuendigen');

  const { page: fan } = await visitor(page);
  const email = newEmail();
  await fan.goto(shop.home);
  await expect(async () => {
    await fan
      .getByRole('button', { name: /Mitglied werden/ })
      .first()
      .click({ timeout: 1000 });
    await expect(fan.getByRole('dialog')).toBeVisible({ timeout: 1000 });
  }).toPass();
  const join = fan.getByRole('dialog');
  await join.getByLabel('E-Mail').fill(email);
  await join.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await join.getByLabel(/Ich möchte sofort Zugang/).check();
  await join.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await join.getByRole('button', { name: /bezahlen$/ }).click();
  await expect(join.getByRole('heading', { name: 'Willkommen!' })).toBeVisible({ timeout: 5000 });
  await fan.goto(await linkFor(email));
  await fan.getByRole('button', { name: 'Jetzt anmelden' }).click();
  await expect(fan).not.toHaveURL(/anmelden/);

  await fan.goto('http://localhost:3100/mitgliedschaften');
  await expect(fan.getByText('Kostenlos', { exact: true })).toHaveCount(0);
  const card = fan.getByRole('article');
  await expect(card.getByText(/^Nächste Abbuchung am/)).toBeVisible();
  await expect(card.getByRole('link', { name: /^Zahlungsart ändern/ })).toHaveAttribute(
    'href',
    '/konto/zahlungsarten?waehrung=CHF',
  );
  await expectAccessible(fan);
  await shot(fan, '70-mitgliedschaften');
  const dialog = fan.getByRole('dialog');

  // Nach oben gleich, der Unterschied steht vorher da.
  await openCheckout(fan, /^Wechseln/);
  await dialog.getByRole('radio', { name: /Grosse Runde/ }).check();
  await expect(dialog.getByText(/^Heute zahlst du/)).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '71-stufe-wechseln');
  await dialog.getByRole('button', { name: /^Für CHF .* wechseln$/ }).click();
  await expect(fan.getByText('Stufe gewechselt')).toBeVisible();
  await expect(card.getByText(/^Grosse Runde/)).toBeVisible();

  // Nach unten erst zur nächsten Abbuchung, und das lässt sich zurücknehmen.
  await card.getByRole('button', { name: /^Wechseln/ }).click();
  await dialog.getByRole('radio', { name: /Kleine Runde/ }).check();
  await dialog.getByRole('button', { name: 'Wechsel vormerken' }).click();
  await expect(card.getByText(/^Ab .*Kleine Runde/)).toBeVisible();
  await card.getByRole('button', { name: /^Wechsel zurücknehmen/ }).click();
  await expect(card.getByRole('button', { name: /^Wechseln/ })).toBeVisible();

  await card.getByRole('button', { name: /^Pausieren/ }).click();
  await dialog.getByRole('radio', { name: '2 Monate' }).check();
  await expectAccessible(fan);
  await shot(fan, '72-pausieren');
  await dialog.getByRole('button', { name: 'Pausieren' }).click();
  await expect(card.getByText(/^Pausiert, ab/)).toBeVisible();
  await card.getByRole('button', { name: /^Jetzt fortsetzen/ }).click();
  await expect(card.getByText(/^Nächste Abbuchung am/)).toBeVisible();

  // Mit Grund kommt einmal ein Angebot; ohne Grund sind es zwei Klicks.
  await card.getByRole('button', { name: /^Kündigen/ }).click();
  await dialog.getByRole('radio', { name: 'Zu teuer' }).check();
  await expectAccessible(fan);
  await shot(fan, '73-kuendigen');
  // Ohne Bewegung, sonst misst die Prüfung den Kontrast mitten im Farbübergang.
  await fan.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await expectAccessible(fan);
  await shot(fan, '73-kuendigen-dunkel');
  await fan.emulateMedia({ colorScheme: 'light', reducedMotion: null });
  await dialog.getByRole('button', { name: 'Kündigen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Lieber günstiger bleiben?' })).toBeVisible();
  await expect(dialog.getByText(/20 % Rabatt auf die nächsten 3 Zahlungen.*zahlst du CHF.12/)).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '74-angebot');
  await dialog.getByRole('button', { name: 'Rabatt annehmen' }).click();
  await expect(card.getByText(/^20 % Rabatt bis/)).toBeVisible();
  await shot(fan, '74-rabatt-laeuft');

  // Den Rabatt gibt es nur einmal, danach kommt die tiefere Stufe samt Preis.
  await card.getByRole('button', { name: /^Kündigen/ }).click();
  await dialog.getByRole('radio', { name: 'Zu teuer' }).check();
  await dialog.getByRole('button', { name: 'Kündigen' }).click();
  await expect(dialog.getByRole('heading', { name: 'Lieber eine tiefere Stufe?' })).toBeVisible();
  await expect(dialog.getByText(/Danach zahlst du CHF.8/)).toBeVisible();
  await shot(fan, '74-tiefere-stufe');
  await dialog.getByRole('button', { name: 'Trotzdem kündigen' }).click();
  await expect(card.getByText(/^Gekündigt, dein Zugang bleibt bis/)).toBeVisible();
  await card.getByRole('button', { name: /^Kündigung zurücknehmen/ }).click();
  await card.getByRole('button', { name: /^Kündigen/ }).click();
  await dialog.getByRole('button', { name: 'Kündigen' }).click();
  await expect(card.getByText(/^Gekündigt, dein Zugang bleibt bis/)).toBeVisible();

  await fan.goto('http://localhost:3100/kaeufe');
  const receipt = fan.getByRole('link', { name: /^Beleg für/ }).first();
  await expect(receipt).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '75-kaeufe');
  const file = await fan.request.get((await receipt.getAttribute('href'))!);
  expect(file.headers()['content-type']).toContain('application/pdf');
});

test('zeigt drei Mitgliedschaften nebeneinander und blättert ab der vierten Stufe', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(120_000);
  const shop = await openShop(page);
  const { page: fan } = await visitor(page);
  const add = (name: string, amount_minor: number) =>
    send(page, 'POST', '/tiers', {
      name,
      benefits: ['Alle Beiträge', 'Exklusive Einblicke in die Produktion'],
      giftable: true,
      status: 'published',
      prices: [{ currency: 'CHF', model: 'fixed', amount_minor, billing_interval: 'month' }],
    });
  await add('Premiere', 1000);
  await add('Gästeliste', 1500);
  const views = [
    [page, '/seite'],
    [fan, shop.home],
  ] as const;
  for (const [view, url] of views) {
    await view.goto(url);
    const track = view.locator('.tier-track');
    await expect(track.locator('h3')).toHaveText(['Backstage', 'Premiere', 'Gästeliste']);
    await expect(view.locator('.tier-controls')).toHaveCount(0);
    // Das zusätzliche Trinkgeld zählt nicht als Stufe.
    await expect(view.locator('.offers > .offer .tip-head')).toHaveCount(1);
    if (!isMobile) {
      const rects = await track
        .locator('.offer')
        .evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().toJSON()));
      expect(new Set(rects.map((rect) => rect.top)).size).toBe(1);
      expect(new Set(rects.map((rect) => rect.height)).size).toBe(1);
      expect(rects[0].right).toBeLessThan(rects[1].left);
      expect(rects[1].right).toBeLessThan(rects[2].left);
    }
    await track.scrollIntoViewIfNeeded();
    await shot(view, view === page ? 'stufen-editor' : 'stufen-oeffentlich');
  }

  const fourth = 'Nach der Show mit persönlichem Gruss';
  await add(fourth, 2000);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Nächste Mitgliedschaft' })).toBeVisible();
  await add('Alles inklusive', 2500);
  for (const [view, url] of views) {
    await view.goto(url);
    const track = view.getByRole('group', { name: 'Mitgliedschaften', exact: true });
    const next = view.getByRole('button', { name: 'Nächste Mitgliedschaft' });
    const prev = view.getByRole('button', { name: 'Vorherige Mitgliedschaft' });
    const visible = () =>
      track.evaluate((list) => {
        const box = list.getBoundingClientRect();
        return Array.from(list.children)
          .filter((card) => {
            const rect = card.getBoundingClientRect();
            return rect.left >= box.left - 1 && rect.right <= box.right + 1;
          })
          .map((card) => card.querySelector('h3')!.innerText);
      });
    await expect(prev).toBeDisabled();
    await expect(view.locator('.tier-controls span')).toHaveText(isMobile ? '1 von 5' : '1–3 von 5');
    await expect.poll(visible).toEqual(isMobile ? ['Backstage'] : ['Backstage', 'Premiere', 'Gästeliste']);
    await next.click();
    await expect.poll(visible).toEqual(isMobile ? ['Premiere'] : ['Premiere', 'Gästeliste', fourth]);
    await expectAccessible(view);
    await track.evaluate((list) => list.scrollIntoView({ block: 'center' }));
    await shot(view, view === page ? 'stufen-slider-editor' : 'stufen-slider-oeffentlich');
    await track.press('End');
    await expect
      .poll(visible)
      .toEqual(isMobile ? ['Alles inklusive'] : ['Gästeliste', fourth, 'Alles inklusive']);
    await expect(next).toBeDisabled();
    await prev.click();
    await expect.poll(visible).toEqual(isMobile ? [fourth] : ['Premiere', 'Gästeliste', fourth]);
    await track.press('Home');
    await expect.poll(visible).toContain('Backstage');
  }
  if (isMobile) {
    const track = page.locator('.tier-track');
    await track.evaluate((list) => list.scrollIntoView({ block: 'center' }));
    const box = (await track.boundingBox())!;
    const point = (fraction: number) => ({ x: box.x + box.width * fraction, y: box.y + box.height / 2 });
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(0.9)] });
    for (const x of [0.7, 0.5, 0.3, 0.1])
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(x)] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
    await expect(page.getByRole('button', { name: 'Vorherige Mitgliedschaft' })).toBeEnabled();
  } else {
    await fan.setViewportSize({ width: 1024, height: 768 });
    await expect(fan.locator('.tier-controls span')).toHaveText('1–3 von 5');
    expect(
      await fan
        .locator('.tier-track .offer')
        .evaluateAll((cards) => cards.every((card) => card.scrollWidth <= card.clientWidth)),
    ).toBe(true);
    await shot(fan, 'stufen-schmal');
    await fan.setViewportSize({ width: 375, height: 740 });
    await expect(fan.locator('.tier-controls span')).toHaveText('1 von 5');
    await fan.setViewportSize({ width: 1280, height: 800 });
    await expect(fan.locator('.tier-controls span')).toHaveText('1–3 von 5');
  }
  await send(page, 'PATCH', '/creators/me/theme', { layout: 'banner' });
  await page.reload();
  await expect(page.locator('.layout-banner .tier-track .offer')).toHaveCount(5);
  await page.locator('.tier-track').press('End');
  await page.getByRole('button', { name: 'Alles inklusive: Stufe bearbeiten' }).click();
  await expect(page.getByRole('dialog').getByLabel('Name der Stufe')).toHaveValue('Alles inklusive');
  await fan.locator('.tier-track').press('End');
  await openCheckout(fan, 'Mitglied werden: Alles inklusive');
  await expect(fan.getByRole('dialog')).toContainText('Alles inklusive');
});

test('zeigt kostenlose Mitgliedschaften mit den freigegebenen Plänen des Creators', async ({
  page: fan,
  browser,
  baseURL,
}) => {
  const creator = await browser.newPage({ baseURL, locale: 'de-CH' });
  try {
    await isolateRequests(creator.context(), baseURL);
    const handle = await openArea(creator);
    await publishPage(creator);
    await withStripe(fan.context());
    await signIn(fan, newEmail());
    await expect(fan).toHaveURL(/\/uebersicht$/);
    await fan.goto(`/folgen/${handle}`);
    await clickUntil(fan.getByRole('button', { name: 'Kostenlos folgen' }), () =>
      expect(fan.getByRole('button', { name: 'Nicht mehr folgen' })).toBeVisible({ timeout: 1000 }),
    );
    await fan.goto('/mitgliedschaften');
    const free = fan.getByRole('article', { name: 'Mira Vale' });
    await expect(free.getByText('Kostenlos', { exact: true })).toBeVisible();
    await expect(fan.getByText('Du bist noch nirgends Mitglied')).toHaveCount(0);
    // Vor der Freigabe der Auszahlung sind die bezahlten Pläne noch nicht öffentlich.
    await expect(free.getByText('Backstage')).toHaveCount(0);
    await setUpPayouts(creator);
    await fan.reload();
    await expect(free.getByRole('heading', { name: 'Backstage' })).toBeVisible();
    await expect(free.getByText(/CHF.8/)).toBeVisible();
    await expect(free.getByText('Alle Beiträge')).toBeVisible();
    await expectAccessible(fan);
    await shot(fan, 'fan-free', true);
    await free.getByRole('link', { name: /Backstage/ }).click();
    await expect(fan.getByRole('dialog')).toBeVisible();
    await expect(
      fan
        .getByRole('dialog')
        .getByText(/Backstage/)
        .first(),
    ).toBeVisible();
  } finally {
    await creator.close();
  }
});
