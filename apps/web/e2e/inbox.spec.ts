import {
  expect,
  expectAccessible,
  newEmail,
  openArea,
  openFan,
  PHOTO,
  publishPage,
  shot,
  signIn,
  test,
} from './helpers';

test.use({ actionTimeout: 15_000 });

test('Creator und Fan schreiben sich, ohne die Seite neu zu laden', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const phone = page.viewportSize()!.width < 860;
  const dialog = page.getByRole('dialog');
  const handle = await openArea(page);
  await publishPage(page);

  // Nach dem Einschalten ein leeres Postfach mit der geltenden Regel.
  await page.goto('/studio/postfach');
  await expect(page.getByText('Das Postfach ist ausgeschaltet')).toBeVisible();
  await expect(page.getByText('Follower und Mitglieder können dir schreiben.')).toBeHidden();
  await page.getByRole('button', { name: 'Einschalten' }).click();
  await expect(page.getByText('Follower und Mitglieder können dir schreiben.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '70-postfach-leer');

  // Nur Mitglieder: Ohne kaufbare Stufe ist das niemand. Das Studio sagt es, und die Seite bietet es nicht an.
  const rule = async (name: string) => {
    await page.getByRole('button', { name: 'Regeln' }).click();
    await dialog.getByText(name, { exact: true }).click();
    await expectAccessible(page);
    await shot(page, '72-regeln');
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog).toBeHidden();
  };
  await rule('Nur Mitglieder');
  await expect(page.getByText('Im Moment kann bei dir niemand Mitglied werden.')).toBeVisible();
  const fan = await openFan(browser, page, '10.77.1.2');
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(`/c/${handle}`);
  await expect(fan.getByRole('heading', { level: 1, name: 'Mira Vale' })).toBeVisible();
  await expect(fan.getByRole('link', { name: 'Nachricht', exact: true })).toBeHidden();
  await fan.goto(`/nachricht/${handle}`);
  await expect(fan.getByText('Mira Vale nimmt im Moment keine Nachrichten an.')).toBeVisible();
  await expectAccessible(fan);

  await rule('Follower und Mitglieder');
  await expect(page.getByText('Follower und Mitglieder können dir schreiben.')).toBeVisible();
  await fan.goto(`/c/${handle}`);
  await shot(fan, '71-seite');
  await fan.getByRole('link', { name: 'Nachricht', exact: true }).click();
  await expect(fan.getByText('Mit dem Senden folgst du Mira Vale.')).toBeVisible();

  // D-4: Vorlage und Schnellantwort.
  const add = async (kind: string, title: string, body: string) => {
    await dialog.getByRole('button', { name: 'Neue Vorlage' }).click();
    await dialog.getByText(kind, { exact: true }).click();
    await dialog.getByLabel('Titel').fill(title);
    await dialog.getByLabel('Text', { exact: true }).fill(body);
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog.getByText(title, { exact: true })).toBeVisible();
  };
  await page.getByRole('button', { name: 'Vorlagen' }).click();
  await dialog.getByRole('button', { name: 'Neue Vorlage' }).click();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(dialog.getByLabel('Titel')).toBeFocused();
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  await add('Vorlage', 'Willkommen', 'Schön, dass du da bist! Neues gibt es jeden Freitag.');
  await add('Schnellantwort', 'Danke', 'Danke dir!');
  await expectAccessible(page);
  await shot(page, '73-vorlagen');
  await dialog.getByRole('button', { name: 'Schliessen' }).click();

  const posted: string[] = [];
  for (const client of [page, fan])
    client.on('request', (req) => {
      if (req.url().includes('/v1/conversations') && req.postData()) posted.push(req.postData()!);
    });
  // Erste Nachricht des Fans.
  await fan.getByLabel('Dein Name').fill('Noah Frei');
  await fan.getByLabel('Nachricht', { exact: true }).fill('Hallo Mira, wann kommt das nächste Lied?');
  await expectAccessible(fan);
  await shot(fan, '74-erste-nachricht');
  await fan.getByRole('button', { name: 'Folgen und senden' }).click();
  await expect(fan).toHaveURL(/\/postfach\/[0-9a-f-]{36}$/);
  await expect(fan.getByText('Hallo Mira, wann kommt das nächste Lied?').last()).toBeVisible();

  // Sie erscheint beim Creator von selbst.
  const row = page.getByRole('link', { name: /Noah Frei/ });
  await expect(row).toBeVisible();
  await expect(row).toContainText('ungelesen');
  const nav = page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: /^Postfach/ });
  await expect(nav.filter({ visible: true })).toContainText('ungelesen');
  await shot(page, '75-neue-nachricht');
  await row.click();
  const log = page.getByRole('log');
  await expect(log).toContainText('wann kommt das nächste Lied?');
  await expect(page.getByRole('heading', { level: 2, name: 'Noah Frei' })).toBeVisible();
  if (!phone) {
    await expect(row).not.toContainText('ungelesen');
    await expect(nav.filter({ visible: true })).not.toContainText('ungelesen');
  }

  const field = page.getByRole('textbox', { name: 'Nachricht' });
  await page.getByRole('button', { name: 'Danke' }).click();
  await expect(field).toHaveValue('Danke dir!');
  await page.getByRole('button', { name: 'Vorlage einfügen' }).click();
  await shot(page, '76-vorlage-waehlen');
  await page.getByRole('button', { name: 'Willkommen' }).click();
  await expect(field).toHaveValue('Danke dir!\nSchön, dass du da bist! Neues gibt es jeden Freitag.');
  await page.getByRole('button', { name: 'Senden' }).click();
  await expect(field).toHaveValue('');
  await expect(fan.getByRole('log')).toContainText('Neues gibt es jeden Freitag.');
  await expectAccessible(page);
  await expectAccessible(fan);

  // Lesebestätigung beim Creator, sobald der Fan die Antwort sieht.
  await expect(log).toContainText('Gelesen');

  // Am Computer sendet die Eingabetaste.
  const answer = fan.getByRole('textbox', { name: 'Nachricht' });
  await answer.fill('Super, bis Freitag!');
  if (phone) await fan.getByRole('button', { name: 'Senden' }).click();
  else await answer.press('Enter');
  await expect(log).toContainText('Super, bis Freitag!');
  await shot(page, '77-gespraech-creator');
  await shot(fan, '78-gespraech-fan');

  // Smileys setzt die Auswahl an der Schreibmarke ein.
  await answer.fill('Bis Freitag');
  await fan.getByRole('button', { name: 'Smileys' }).click();
  await fan.getByRole('button', { name: '🎉' }).click();
  await fan.getByRole('button', { name: '🎵' }).click();
  await expect(answer).toHaveValue('Bis Freitag🎉🎵');
  await expectAccessible(fan);
  await shot(fan, '78b-smileys');
  await fan.keyboard.press('Escape');
  await answer.fill('');

  // Eine Reaktion erscheint beim Gegenüber von selbst. Sie lässt sich ändern und zurücknehmen.
  const said = log.getByRole('listitem').filter({ hasText: 'Super, bis Freitag!' });
  const heard = fan.getByRole('log').getByRole('listitem').filter({ hasText: 'Super, bis Freitag!' });
  await said.hover();
  await said.getByRole('button', { name: 'Reagieren' }).click();
  await expectAccessible(page);
  await shot(page, '78c-reagieren');
  await said.getByRole('button', { name: '👍' }).click();
  await expect(heard.getByRole('button', { name: '👍 von Mira Vale' })).toBeVisible();
  await heard.getByRole('button', { name: '👍 von Mira Vale' }).click();
  await expect(said.getByRole('button', { name: '👍 von dir und Noah Frei' })).toBeVisible();
  await said.getByRole('button', { name: '👍 von dir und Noah Frei' }).click();
  await expect(heard.getByRole('button', { name: '👍 von dir', exact: true })).toBeVisible();

  // Der Creator hat geantwortet, also darf der Fan Dateien schicken.
  // Der Bucket lehnt den Kopf für die IP-Adresse ab, den nur der Test setzt.
  await fan.context().setExtraHTTPHeaders({});
  await fan.getByTestId('message-file').setInputFiles(PHOTO);
  await expect(fan.getByRole('button', { name: /entfernen$/ })).toBeVisible({ timeout: 30_000 });
  await fan.getByRole('button', { name: 'Senden' }).click();
  const picture = log.getByRole('img', { name: /^Bild / });
  await expect(picture).toBeVisible();
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await shot(page, '78d-bild-vom-fan');

  const endpoint = '/v1/conversations/' + fan.url().split('/').at(-1) + '/messages';
  const response = await fan.request.get(endpoint);
  expect(response.ok()).toBe(true);
  expect(posted.join(' ')).not.toMatch(/Hallo Mira|Super, bis Freitag|Danke dir!|mira.jpg|👍/);
  expect(await response.text()).not.toMatch(/Hallo Mira|Super, bis Freitag|Danke dir!|mira.jpg|👍/);
  expect(
    (await response.json()).items.every(
      (m: { seal: string; body: string | null }) => !!m.seal && m.body === null,
    ),
  ).toBe(true);
  await page.getByRole('button', { name: 'Verschlüsselung', exact: true }).click();
  await expect(dialog.locator('.seal-peers li')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Schliessen', exact: true }).last().click();
  // Nachrichten der anderen Seite lassen sich melden, eigene nicht.
  const own = log.getByRole('listitem').filter({ hasText: 'Danke dir!' });
  await own.hover();
  await own.getByRole('button', { name: 'Reagieren', exact: true }).click();
  await expect(own.getByRole('link', { name: 'Melden' })).toBeHidden();
  await page.keyboard.press('Escape');
  await said.hover();
  await said.getByRole('button', { name: 'Reagieren oder melden' }).click();
  await said.getByRole('link', { name: 'Melden' }).click();
  await expect(page.getByText('Nachricht von Noah Frei')).toBeVisible();
  await page.getByText('Belästigung oder Hass').click();
  await expectAccessible(page);
  await shot(page, '78f-nachricht-melden', true);
  await page.getByRole('button', { name: 'Meldung senden' }).click();
  await expect(page.getByRole('heading', { name: 'Danke für deine Meldung' })).toBeFocused();
  await page.getByRole('link', { name: 'Zurück zum Gespräch' }).click();
  await expect(log).toContainText('Super, bis Freitag!');

  // Angaben zum Fan stehen am Computer rechts, auf dem Handy hinter einer Schaltfläche.
  const about = page.getByRole('complementary', { name: 'Über Noah Frei' });
  if (phone) await page.getByRole('button', { name: 'Über Noah Frei' }).click();
  await expect(about.getByText('Follower', { exact: true })).toBeVisible();
  await expect(about.getByText('Gesamtumsatz')).toBeVisible();
  await expect(about.getByRole('link', { name: 'Profil und Notizen' })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '78e-angaben');

  // Sperren, zurücknehmen und nochmals sperren.
  await page.getByRole('button', { name: 'Fan sperren' }).click();
  if (phone) await page.getByRole('button', { name: 'Zurück zum Gespräch' }).click();
  await expect(page.getByText('Du hast diesen Fan gesperrt.')).toBeVisible();
  await shot(page, '79-gesperrt');
  await expectAccessible(page);
  await answer.fill('Noch da?');
  await fan.getByRole('button', { name: 'Senden' }).click();
  await expect(fan.locator('.composer').getByRole('alert').last()).not.toBeEmpty();
  await expect(answer).toHaveValue('Noch da?');
  await page.getByRole('button', { name: 'Sperre aufheben' }).click();
  await expect(field).toBeVisible();
  await fan.getByRole('button', { name: 'Senden' }).click();
  await expect(log).toContainText('Noch da?');

  // Filter, auf dem Handy über den Weg zurück zur Liste.
  if (phone) await page.getByRole('link', { name: 'Zurück zum Postfach' }).click();
  await page.getByRole('link', { name: 'Unbeantwortet' }).click();
  await expect(row).toBeVisible();
  await page.getByRole('link', { name: 'Ungelesen', exact: true }).click();
  await expect(page.getByText('Alles gelesen.')).toBeVisible();
  await expect(row).toBeHidden();

  // Fremde Gespräche gibt es nicht.
  const other = await openFan(browser, page, '10.77.1.3');
  await signIn(other, newEmail());
  await expect(other).toHaveURL('/uebersicht');
  await other.goto(new URL(fan.url()).pathname);
  await expect(other.getByRole('log')).toHaveCount(0);
  await expect(other.getByText('Noah Frei')).toHaveCount(0);
  expect(problems).toEqual([]);
});
