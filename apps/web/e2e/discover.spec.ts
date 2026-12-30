import {
  clickUntil,
  expect,
  expectAccessible,
  linkFor,
  newEmail,
  openArea,
  openVisitor,
  publishPage,
  shot,
  signIn,
  test,
} from './helpers';

test('registriert auf der Seite eines Creators und öffnet den Mitgliederbereich', async ({ page, browser }, {
  project,
}) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);

  const visitor = await browser.newContext({ ...project.use, locale: 'de-CH' });
  const fan = await visitor.newPage();
  const problems: string[] = [];
  fan.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  fan.on('pageerror', (e) => problems.push(e.message));

  // Unter dem eigenen Namen des Creators steht die Registrierung ebenso, ohne die Seite zu verlassen.
  await fan.goto(`http://${handle}.localhost:3100`);
  const dialog = fan.getByRole('dialog', { name: 'Folge Mira Vale' });
  const header = fan.getByRole('banner');
  const register = header.getByRole('link', { name: 'Registrieren' });
  await expectAccessible(fan);
  await shot(fan, '80-creator-seite');
  await clickUntil(register, () => expect(dialog).toBeVisible({ timeout: 2000 }));
  await expect(dialog.getByLabel('E-Mail', { exact: true })).toBeFocused();
  await expectAccessible(fan);
  await shot(fan, '81-registrieren');

  // Ohne COOKIE_DOMAIN gilt die Anmeldung nur auf der Hauptdomain, darum geht es hier dort weiter.
  await fan.goto(`/c/${handle}`);
  await clickUntil(register, () => expect(dialog).toBeVisible({ timeout: 2000 }));
  await dialog.getByLabel('E-Mail', { exact: true }).fill('kein-at');
  await dialog.getByRole('button', { name: 'Link schicken' }).click();
  await expect(dialog.getByText('Gib eine gültige E-Mail-Adresse ein.')).toBeVisible();
  const email = newEmail();
  await dialog.getByLabel('E-Mail', { exact: true }).fill(email);
  await expect(dialog.getByRole('checkbox')).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Link schicken' }).click();
  await expect(fan.getByRole('dialog').getByText(`an ${email} geschickt`)).toBeVisible();
  await expectAccessible(fan);

  // Der Link führt zurück auf die Seite, und das Konto folgt schon.
  await fan.goto(await linkFor(email));
  await fan.getByRole('button', { name: 'Jetzt anmelden' }).click();
  await expect(fan).toHaveURL(`/c/${handle}`);
  await expect(fan.getByText('Du folgst', { exact: false }).first()).toBeVisible();
  await expect(register).toHaveCount(0);
  await shot(fan, '82-angemeldet');

  await header.getByRole('link', { name: 'Dein Bereich' }).click();
  await expect(fan).toHaveURL('/uebersicht');
  await expect(fan.getByRole('heading', { level: 1, name: 'Willkommen' })).toBeVisible();
  await expect(fan.getByRole('heading', { level: 3, name: 'Hallo' })).toBeVisible();
  await expectAccessible(fan);
  await expect(fan.getByRole('region', { name: 'Beiträge entdecken' })).toHaveCount(0);
  await shot(fan, '83-mitgliederbereich', true);

  await fan
    .getByRole('navigation', { name: 'Dein Bereich' })
    .getByRole('link', { name: 'Entdecken' })
    .click();
  await expect(fan.getByRole('heading', { level: 1, name: 'Creator entdecken' })).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '84-entdecken');
  const search = fan.getByRole('searchbox');
  await search.fill(handle);
  await search.press('Enter');
  await expect(fan).toHaveURL(`/entdecken?suche=${handle}`);
  const card = fan.getByRole('listitem').filter({ has: fan.getByRole('heading', { name: 'Mira Vale' }) });
  await expect(card).toHaveCount(1);
  await expect(card.getByText('Du folgst')).toBeVisible();
  await expect(card.getByRole('link')).toHaveAttribute('href', `http://${handle}.localhost:3100`);
  await expectAccessible(fan);
  expect(problems.filter((p) => !p.includes('422'))).toEqual([]);
  await visitor.close();
});

test('zeigt Creator auch ohne Konto und registriert ein Mitglied', async ({ page }) => {
  await page.goto('/entdecken?suche=gibt-es-ganz-sicher-nicht');
  await expect(page.getByText('Dazu gibt es keine Creator.', { exact: false })).toBeVisible();
  await expectAccessible(page);
  await page.goto('/entdecken');
  await expectAccessible(page);
  await shot(page, '85-entdecken-gast');
  await page.getByRole('link', { name: 'Registrieren' }).click();
  await expect(page).toHaveURL('/registrieren?als=mitglied');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ein Konto für alle deine Creator');
  await expectAccessible(page);
  await shot(page, '86-registrieren-mitglied');
});

test('begrüsst neue Mitglieder ohne Creator mit Vorschlägen', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  for (let i = 0; i < 2; i++) {
    const creator = await openVisitor(browser, baseURL);
    try {
      await openArea(creator);
      await publishPage(creator);
    } finally {
      await creator.context().close();
    }
  }
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await expect(page.getByText('Folge Creatorn, die dir gefallen')).toBeVisible();
  const discover = page.getByRole('region', { name: 'Beiträge entdecken' });
  await expect(discover.getByRole('heading', { level: 3 }).nth(1)).toBeVisible();
  const authors = await discover
    .locator('.feed-by a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  expect(new Set(authors).size).toBe(authors.length);
  await expect(discover.getByRole('heading', { level: 3 }).first().getByRole('link')).toHaveAttribute(
    'href',
    /\/beitrag\//,
  );
  await expectAccessible(page);
  await shot(page, '87-leer', true);
  await page.goto('/bibliothek');
  await expectAccessible(page);
  await shot(page, '88-bibliothek');
});
