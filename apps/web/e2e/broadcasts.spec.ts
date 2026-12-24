import {
  expect,
  expectAccessible,
  mailsTo,
  openArea,
  openFan,
  payingFan,
  publishPage,
  send,
  shot,
  signIn,
  test,
} from './helpers';

test.use({ actionTimeout: 15_000 });

test('Eine Rundnachricht erreicht nur die gewählten Personen', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const handle = await openArea(page);
  await page.goto('/studio/rundnachrichten');
  await expect(page.getByText('Zuerst muss deine Seite online sein')).toBeVisible();
  await publishPage(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });
  await send(page, 'PUT', '/inbox/settings', {
    who_can_write: 'everyone',
    paid_messages_enabled: false,
    reply_deadline_days: 7,
    prices: [],
  });
  const old = await payingFan(handle, 'Lea Alt', { months: 6 });
  const recent = await payingFan(handle, 'Noah Neu', { months: 0 });

  // Von der Mitgliederliste aus ist die Auswahl schon gesetzt.
  await page.goto('/studio/mitglieder');
  await page.getByLabel('Dauer der Mitgliedschaft').selectOption('3');
  await expect(page.getByText('Noah Neu')).toBeHidden();
  await page.getByRole('link', { name: 'Rundnachricht schreiben' }).click();
  await expect(page.getByText('Erreicht 1 Person, davon 1 auch per E-Mail.')).toBeVisible();
  await expect(page.getByLabel('Dauer der Mitgliedschaft')).toHaveValue('3');
  await page.getByLabel('Kaufverhalten').selectOption('any');
  await expect(page.getByText('Zu dieser Auswahl passt gerade niemand.')).toBeVisible();
  await page.getByLabel('Kaufverhalten').selectOption('');

  await page.getByRole('button', { name: 'An 1 Person senden' }).click();
  await expect(page.getByLabel('Nachricht', { exact: true })).toBeFocused();
  await expectAccessible(page);
  await page.getByLabel('Nachricht', { exact: true }).fill('Danke, dass ihr so lange dabei seid!');
  await shot(page, 'rundnachricht-schreiben', true);

  // Geplant lässt sie sich noch ändern.
  await page.getByLabel('Zu einem Zeitpunkt').check();
  await page.getByRole('button', { name: 'Planen' }).click();
  await expect(page).toHaveURL('/studio/rundnachrichten');
  const row = page.getByRole('link', { name: /Danke, dass ihr/ });
  await expect(row).toContainText('Geplant');
  await expectAccessible(page);
  await row.click();
  await expect(page.getByLabel('Zu einem Zeitpunkt')).toBeChecked();
  await page.getByLabel('Sofort').check();
  await page.getByRole('button', { name: 'An 1 Person senden' }).click();
  const ask = page.getByRole('dialog');
  await expect(ask).toContainText('An 1 Person senden?');
  await expectAccessible(page);
  await shot(page, 'rundnachricht-bestaetigen');
  await ask.getByRole('button', { name: 'Jetzt senden' }).click();
  await expect(page).toHaveURL('/studio/rundnachrichten');
  await expect(row).toContainText('1 Person', { timeout: 90_000 });
  await shot(page, 'rundnachrichten');

  const fan = await openFan(browser, page, '10.77.3.1');
  await signIn(fan, old);
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto('/postfach');
  await fan.getByRole('link', { name: /Mira Vale/ }).click();
  await expect(fan.getByRole('log')).toContainText('Danke, dass ihr so lange dabei seid!');
  await expect(fan.getByRole('log')).not.toContainText('Rundnachricht');
  // Beim Creator taucht das Gespräch erst mit der Antwort auf.
  await page.goto('/studio/postfach');
  await expect(page.getByText('Noch keine Nachrichten.')).toBeVisible();
  await fan.getByRole('textbox', { name: 'Nachricht' }).fill('Sehr gern!');
  await fan.getByRole('button', { name: 'Senden' }).click();
  await page.getByRole('link', { name: /Lea Alt/ }).click();
  await expect(page.getByRole('log')).toContainText('Sehr gern!');
  await expect(page.getByRole('log')).toContainText('Rundnachricht ·');
  await expectAccessible(page);
  await shot(page, 'rundnachricht-gespraech');

  await page.goto('/studio/rundnachrichten');
  await row.click();
  await expect(page.getByRole('region', { name: 'Auswertung' })).toContainText('Gelesen1');
  await expectAccessible(page);
  await shot(page, 'rundnachricht-auswertung');

  // Wer nicht zur Auswahl gehört, bekommt nichts.
  const other = await openFan(browser, page, '10.77.3.2');
  await signIn(other, recent);
  await expect(other).toHaveURL('/uebersicht');
  await other.goto('/postfach');
  await expect(other.getByRole('link', { name: /Mira Vale/ })).toHaveCount(0);
  expect((await mailsTo(recent)).some((mail) => mail.subject.includes('geschrieben'))).toBe(false);
});
