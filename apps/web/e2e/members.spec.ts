import {
  clickUntil,
  expect,
  expectAccessible,
  newEmail,
  openArea,
  payingFan,
  publishPage,
  shot,
  signIn,
  test,
} from './helpers';

test('zeigt Mitglieder, speichert Segmente und Notizen und gibt Zugang', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  const handle = await openArea(page);
  const dialog = page.getByRole('dialog');

  // Namen und Adressen gibt es erst mit zweitem Faktor.
  await page.goto('/studio/mitglieder');
  await expect(page.getByText('Zuerst der zweite Faktor')).toBeVisible();
  await expectAccessible(page);
  await publishPage(page);
  await page.goto('/studio/mitglieder');
  await expect(page.getByText(/Noch niemand da/)).toBeVisible();

  await page.getByRole('button', { name: 'Mitglieder einladen' }).click();
  const invitation = await dialog.getByLabel('Einladungslink').inputValue();
  expect(invitation).toBe(new URL('/folgen/' + handle, page.url()).href);
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  const context = await browser.newContext({ locale: 'de-CH', baseURL: 'http://localhost:3100' });
  const fan = await context.newPage();
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(invitation);
  await fan.getByRole('button', { name: 'Kostenlos folgen' }).click();
  await expect(fan.getByRole('heading', { name: 'Du folgst Mira Vale' })).toBeVisible();
  const lea = await payingFan(handle, 'Lea Brunner', { months: 7 });
  await payingFan(handle, 'Noah Keller', { months: 1, status: 'past_due' });

  await page.reload();
  const list = page.getByRole('region', { name: 'Mitglieder und Follower' });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(list.getByRole('link', { name: /Ohne Namen Follower/ })).toBeVisible();
  await expect(list.getByRole('link', { name: /Lea Brunner Backstage/ })).toContainText('Aktiv');
  await expectAccessible(page);
  await shot(page, '90-mitglieder', true);

  // Filter wirken zusammen und werden zum Segment.
  await list.getByRole('link', { name: 'Aktiv', exact: true }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await list.getByLabel('Dauer der Mitgliedschaft').selectOption('6');
  await expect(page).toHaveURL(/monate=6/);
  await page.getByRole('button', { name: 'Als Segment speichern' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByText('Gib dem Segment einen Namen.')).toBeVisible();
  await dialog.getByLabel('Name').fill('Treue Fans');
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  const segments = page.getByRole('navigation', { name: 'Segmente' });
  await expect(segments.getByRole('link', { name: 'Treue Fans 1' })).toHaveAttribute('aria-current', 'page');
  await expectAccessible(page);
  await shot(page, '91-segment', true);
  await list.getByLabel('Name oder E-Mail suchen').fill('niemand');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Niemand passt zu dieser Auswahl.')).toBeVisible();
  await page.getByRole('link', { name: 'Alle zeigen' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await segments.getByRole('link', { name: /Treue Fans/ }).click();
  await page.getByRole('button', { name: 'Optionen für das Segment Treue Fans' }).click();
  await page.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Segment gelöscht.')).toBeVisible();
  await expect(segments).toBeHidden();

  await list.getByRole('link', { name: /Lea Brunner/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Lea Brunner' })).toBeVisible();
  await expect(page.getByRole('link', { name: lea })).toBeVisible();
  await expect(page.getByText('im 8. Monat')).toBeVisible();
  await page.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(page.getByText('Schreib zuerst etwas.')).toBeVisible();
  await page.getByLabel('Neue Notiz').fill('Hat beim Video geholfen');
  await page.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(page.getByLabel('Neue Notiz')).toHaveValue('');
  await expect(page.getByText('Hat beim Video geholfen')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '92-mitglied', true);
  await page.getByRole('button', { name: 'Notiz bearbeiten' }).click();
  await page.getByLabel('Notiz bearbeiten').fill('Kommt ans Konzert');
  await page.getByRole('button', { name: 'Notiz speichern' }).last().click();
  await expect(page.getByText('Kommt ans Konzert')).toBeVisible();
  await page.getByRole('button', { name: 'Notiz löschen' }).click();
  await dialog.getByRole('button', { name: 'Notiz löschen' }).click();
  await expect(page.getByText('Kommt ans Konzert')).toBeHidden();

  // Geschenkter Zugang wirkt sofort und lässt sich zurücknehmen.
  await page.getByRole('link', { name: 'Alle Mitglieder' }).click();
  await list.getByRole('link', { name: /Ohne Namen/ }).click();
  await expect(page.getByText(/^Nicht freigegeben/)).toBeVisible();
  await clickUntil(page.getByRole('button', { name: 'Zugang geben' }), () =>
    expect(dialog).toBeVisible({ timeout: 500 }),
  );
  await dialog.getByRole('button', { name: 'Zugang geben' }).click();
  await expect(dialog.getByText('Wähle, wozu du Zugang gibst.')).toBeVisible();
  await dialog.getByLabel('Zugang zu').selectOption({ label: 'Backstage' });
  await dialog.getByLabel('Letzter Tag, freiwillig').fill('2099-12-31');
  await expectAccessible(page);
  await shot(page, '93-zugang');
  await dialog.getByRole('button', { name: 'Zugang geben' }).click();
  await expect(page.getByText('von dir gegeben, bis 31. Dez. 2099')).toBeVisible();
  await page.getByRole('button', { name: 'Zugang zu Backstage entziehen' }).click();
  await expect(page.getByText('Kein Zugang zu bezahlten Inhalten.')).toBeVisible();
  expect(problems).toEqual([]);
});
