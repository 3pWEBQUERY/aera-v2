import { clickUntil, expect, expectAccessible, linkFor, newEmail, shot, test } from './helpers';
import { openShop, visitor } from './shop';

test.use({ actionTimeout: 15_000 });

test('begrüsst neue Mitglieder automatisch', async ({ page }) => {
  test.setTimeout(240_000);
  const { home } = await openShop(page);
  await page.goto('/studio/bindung');
  await clickUntil(page.getByRole('button', { name: 'Einschalten' }), () =>
    expect(page.getByRole('heading', { name: 'Willkommen' })).toBeVisible({ timeout: 2000 }),
  );
  const welcome = page.getByRole('region', { name: 'Willkommen' });
  await expect(welcome.getByRole('switch')).not.toBeChecked();
  await expect(welcome.getByLabel('1. Nachricht', { exact: true })).toHaveValue(/^Hallo \{name\}/);
  await welcome.getByRole('button', { name: 'Weitere Nachricht' }).click();
  await expect(welcome.getByLabel('Zeitpunkt der 2. Nachricht')).toHaveValue('24');
  await welcome.getByRole('button', { name: 'Willkommen speichern' }).click();
  await expect(welcome.getByRole('alert')).toHaveText(/noch leer/);
  await welcome.getByLabel('2. Nachricht', { exact: true }).fill('Hast du schon alles gefunden?');
  await welcome.getByRole('switch').check();
  await welcome.getByRole('button', { name: 'Willkommen speichern' }).click();
  await expect(page.getByText(/Neue Mitglieder bekommen ab jetzt/)).toBeVisible();
  await expectAccessible(page);
  await shot(page, '75-willkommen', true);
  await page.reload();
  await expect(welcome.getByRole('switch')).toBeChecked();
  await expect(welcome.getByLabel('2. Nachricht', { exact: true })).toHaveValue(
    'Hast du schon alles gefunden?',
  );

  const { page: fan } = await visitor(page);
  const email = newEmail();
  await fan.goto(home);
  const join = fan.getByRole('dialog');
  await clickUntil(fan.getByRole('button', { name: /Mitglied werden/ }).first(), () =>
    expect(join).toBeVisible({ timeout: 1000 }),
  );
  await join.getByLabel('E-Mail').fill(email);
  await join.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await join.getByLabel(/Ich möchte sofort Zugang/).check();
  await join.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await join.getByRole('button', { name: /bezahlen$/ }).click();
  await expect(join.getByRole('heading', { name: 'Willkommen!' })).toBeVisible({ timeout: 5000 });
  await fan.goto(await linkFor(email));
  await fan.getByRole('button', { name: 'Jetzt anmelden' }).click();
  await expect(fan).not.toHaveURL(/anmelden/);

  // Der Worker verschickt im Minutentakt. Ohne Namen fällt der Platzhalter weg.
  await expect(async () => {
    await fan.goto('http://localhost:3100/postfach');
    await fan
      .getByRole('link', { name: /Mira Vale/ })
      .first()
      .click({ timeout: 2000 });
    await expect(fan.getByText(/^Hallo, schön, bist du dabei!/).last()).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 90_000 });
  await expect(fan.getByText(/Automatisch/)).toBeHidden();
  await page.goto('/studio/postfach');
  await page.getByRole('link', { name: /Du: Hallo, schön/ }).click();
  await expect(page.getByText(/Automatisch/)).toBeVisible();
  await shot(page, '76-automatisch');
});
