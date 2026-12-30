import { clickUntil, expect, expectAccessible, newEmail, send, signIn, test } from './helpers';
import { openShop, visitor } from './shop';

test.use({ actionTimeout: 15_000 });

test('erstellt einen KI-Entwurf nur mit Freigabe und übernimmt ihn als ausgeschaltete Automation', async ({
  page,
}) => {
  await openShop(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });
  await page.goto('/studio/assistent?format=message');
  await expect(page.getByRole('heading', { name: 'Umsatzprognose' })).toBeVisible();
  await expect(page.getByText(/Für eine Schätzung brauchen wir/)).toBeVisible();
  const ai = page.getByRole('button', { name: 'Entwurf erstellen', exact: true });
  await page.getByLabel('Worum geht es und für wen?').fill('Kursbeginn');
  await expect(ai).toBeDisabled();
  await page.getByLabel(/Meine Stichworte/).check();
  await ai.click();
  await expect(page.locator('#result')).toHaveValue('Hallo {name}, hier ist dein Entwurf für Kursbeginn');
  await expect(ai).toBeDisabled();
  await page.locator('#result').fill('Hallo {name}, wir beginnen am Freitag.');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Im Automationseditor öffnen' }).click();
  const editor = page.getByRole('dialog');
  await expect(editor.getByLabel('Nachricht im 1. Schritt')).toHaveValue(
    'Hallo {name}, wir beginnen am Freitag.',
  );
  await expect(editor.getByRole('switch', { name: /Eingeschaltet/ })).not.toBeChecked();
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(editor).toBeHidden();
  await page.goto('/studio/automationen?anlass=purchased#vorlagen');
  await expect(page.getByRole('switch', { name: 'Neues Mitglied einschalten' })).not.toBeChecked();
  await clickUntil(page.getByRole('button', { name: '«Nach dem Kauf begleiten» verwenden' }), () =>
    expect(editor).toBeVisible({ timeout: 1000 }),
  );
  await expect(editor.getByLabel('Nachricht im 2. Schritt')).toHaveValue(/wie läuft es bisher/);
  await expect(editor.getByRole('switch', { name: /Eingeschaltet/ })).not.toBeChecked();
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('switch', { name: 'Nach dem Kauf begleiten einschalten' })).not.toBeChecked();
  await expectAccessible(page);
});

test('öffnet einen lokalen Text im Beitragseditor und lässt die Veröffentlichung beim Creator', async ({
  page,
}) => {
  await openShop(page);
  await page.goto('/studio/assistent');
  await page.locator('#brief').fill('Zeichnen mit Kohle');
  await page.getByRole('button', { name: 'Vorlage ausfüllen' }).click();
  await page.getByRole('button', { name: 'Öffnen · Beitrag' }).click();
  await expect(page.getByRole('dialog').getByLabel('Text', { exact: true })).toContainText(
    'Zeichnen mit Kohle',
  );
});

test('behält nach freiwilliger Testteilnahme die Variante bei und akzeptiert Widerruf', async ({ page }) => {
  await openShop(page);
  await page.goto('/studio/angebote/tests');
  await page.getByLabel('Interner Testname').fill('Zwei Titel');
  await page.locator('#a-title').fill('Variante A im Test');
  await page.locator('#b-title').fill('Variante B im Test');
  await page.getByRole('button', { name: 'Test starten' }).click();
  const url = await page.locator('a[href*="/aktion/test/"]').getAttribute('href');
  await expectAccessible(page);
  const guest = await visitor(page);
  try {
    await guest.page.goto(url!);
    await guest.page.getByRole('button', { name: 'Teilnehmen', exact: true }).click();
    const text = guest.page.getByText(/^Variante [AB] im Test$/).first();
    await expect(text).toBeVisible();
    const title = await text.innerText();
    await guest.page.reload();
    await expect(text).toHaveText(title);
    await guest.page.getByRole('button', { name: /Teilnahme widerrufen/ }).click();
    await expect(guest.page.getByRole('button', { name: /Teilnahme widerrufen/ })).toBeHidden();
    await expect(guest.page.getByText('Variante A im Test').first()).toBeVisible();
  } finally {
    await guest.context.close();
  }
});

test('zeigt die persönliche Fan-Zentrale und speichert ein privates Sponsoring-Budget', async ({ page }) => {
  await signIn(page, newEmail());
  await expect(page.getByRole('heading', { name: 'Deine Fan-Zentrale' })).toBeVisible();
  await expectAccessible(page);
  await page.goto('/kooperationen?planung=1');
  const input = page.getByRole('textbox', { name: 'Gesamtbudget · CHF' });
  await input.fill('250');
  await page.getByRole('button', { name: 'Im Konto speichern' }).click();
  await expect(page.getByRole('button', { name: 'Plan im Konto löschen' })).toBeVisible();
  await page.reload();
  await expect(input).toHaveValue(/^250(?:\.00)?$/);
  await expectAccessible(page);
});
