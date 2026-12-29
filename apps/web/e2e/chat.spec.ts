import {
  clickUntil,
  expect,
  expectAccessible,
  expectFullScreen,
  expectCreatorLayout,
  newEmail,
  openArea,
  openFan,
  openVisitor,
  payingFan,
  PHOTO,
  publishPage,
  send,
  shot,
  signIn,
  test,
} from './helpers';

test('schreibt in Echtzeit in einem Kanal, antwortet und moderiert', async ({
  page,
  browser,
  baseURL,
  isMobile,
}) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const site = `/c/${handle}/chat`;

  // Der Creator legt einen Kanal an. Themen gibt es darin nicht.
  await page.goto('/studio/chat');
  await page.getByRole('button', { name: 'Neuer Kanal' }).click();
  await expectFullScreen(page.getByRole('dialog', { name: 'Neuer Kanal' }));
  await expect(page).toHaveURL('/studio/chat');
  await page.getByLabel('Name', { exact: true }).fill('Allgemein');
  await page.getByLabel('Kurze Beschreibung').fill('Alles, was gerade läuft');
  const symbols = page.getByRole('radiogroup', { name: 'Symbol' });
  const music = symbols.getByRole('radio', { name: 'Musik' });
  await music.check();
  await expect(music).toBeChecked();
  await expect(page.getByRole('group', { name: 'Schreiben und reagieren' })).toBeVisible();
  await expect(page.getByText('Themen eröffnen')).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, 'chat-einstellungen', true);
  await page.getByRole('button', { name: 'Kanal erstellen' }).click();
  await expect(page.getByText('Kanal erstellt.')).toBeVisible();
  await expect(page).toHaveURL(/\/studio\/chat\/[0-9a-f-]{36}$/);
  await expectAccessible(page);
  await expect(music).toBeChecked();
  const news = await send(page, 'POST', '/forums', { name: 'Ankündigungen', kind: 'chat' });
  await page.goto('/studio/chat');
  await expect(page.getByRole('link', { name: /Ankündigungen/ }).first()).toBeVisible();
  await expectAccessible(page);

  await page.goto(`${site}/allgemein`);
  await expect(page.getByText('Noch hat niemand geschrieben.')).toBeVisible();
  await expect(page.locator('.chat-symbol svg')).toBeVisible();
  await page.getByRole('button', { name: 'Kanalinfo' }).click();
  await expect(page.getByRole('dialog')).toContainText('Alles, was gerade läuft');
  await page.getByRole('dialog').getByRole('button', { name: 'Schliessen' }).click();
  const mine = page.getByRole('textbox', { name: 'Nachricht an Allgemein' });
  await mine.click();
  await mine.pressSequentially('Willkommen im Chat!');
  await page.getByRole('button', { name: 'Senden' }).click();
  await expect(page.getByRole('log').getByText('Willkommen im Chat!')).toBeVisible();
  await expect(mine).toHaveText('');

  // Eine Followerin sieht die Übersicht und schreibt mit Bild. Beim Creator erscheint es von selbst.
  const fan = await openFan(browser, page, '10.72.0.1');
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await send(fan, 'POST', `/creators/${handle}/follow`, { email_opt_in: false });
  await fan.goto(site);
  await expectCreatorLayout(fan, '.article.forum');
  await expectAccessible(fan);
  await fan.goto(`${site}/${news.slug}`);
  await expect(fan.getByRole('log')).toBeAttached();
  await fan.goto(`${site}/allgemein`);
  await expectCreatorLayout(fan, '.chat');
  const hers = fan.getByRole('textbox', { name: 'Nachricht an Allgemein' });
  // Das Textfeld steht erst da, wenn die Seite bereit ist.
  await expect(hers).toBeVisible();
  await fan.getByLabel('Dein Name').fill('Lea Brunner');
  // Der Bucket nimmt nur Anfragen ohne fremde Kopfzeilen an.
  await fan.context().setExtraHTTPHeaders({});
  await fan.locator('input[type=file]').setInputFiles(PHOTO);
  await expect(fan.getByRole('button', { name: 'Bild 1 entfernen' })).toBeVisible({ timeout: 30_000 });
  await hers.click();
  await hers.pressSequentially('Hallo zusammen');
  await fan.getByRole('button', { name: 'Senden' }).click();
  await expect(fan.getByRole('log').getByText('Hallo zusammen')).toBeVisible();
  await expect(page.getByRole('log').getByText('Hallo zusammen')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Bild von Lea Brunner' })).toBeVisible();

  // Neues in einem anderen Kanal zählt in der Liste mit.
  await send(page, 'POST', `/chats/${news.id}/messages`, {
    blocks: [{ kind: 'paragraph', content: { text: 'Morgen ist Premiere' } }],
  });
  await expect(fan.getByRole('link', { name: 'Ankündigungen 1 neu' })).toBeVisible();

  // Reaktionen und Unterhaltungen kommen auf beiden Seiten an.
  const hello = page.locator('.chat-entry', { hasText: 'Hallo zusammen' });
  await hello.hover();
  await hello.getByRole('button', { name: 'Auf Lea Brunner reagieren' }).click();
  await hello.getByRole('button', { name: '🎉' }).click();
  await expect(fan.getByRole('button', { name: '🎉, 1' })).toBeVisible();
  await hello.hover();
  await hello.getByRole('button', { name: 'Lea Brunner antworten' }).click();
  const talk = page.getByRole('region', { name: 'Unterhaltung' }).first();
  await expect(talk.getByText('Noch hat niemand geantwortet.')).toBeVisible();
  await talk.getByRole('textbox', { name: 'Deine Antwort' }).fill('Schön, dass du da bist');
  await talk.getByRole('button', { name: 'Senden' }).click();
  await expect(talk.getByRole('log').getByText('Schön, dass du da bist')).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'chat-unterhaltung');
  await fan.getByRole('button', { name: 'Eine Antwort: Lea Brunner' }).click();
  await expect(fan.getByText('Schön, dass du da bist')).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, 'chat-antwort');
  await fan.getByRole('button', { name: 'Unterhaltung schliessen' }).click();
  await page.getByRole('button', { name: 'Unterhaltung schliessen' }).click();

  // Ein Mitglied trägt sein Abzeichen, auch im Profil.
  const member = await openFan(browser, page, '10.72.0.2');
  await signIn(member, await payingFan(handle, 'Jonas Keller', { months: 14 }));
  await expect(member).toHaveURL('/uebersicht');
  await member.goto(`${site}/allgemein`);
  const his = member.getByRole('textbox', { name: 'Nachricht an Allgemein' });
  await his.click();
  await his.pressSequentially('Kauft alle meine Sachen');
  // Am Computer schickt die Eingabetaste ab, auf dem Handy die Schaltfläche.
  if (isMobile) await member.getByRole('button', { name: 'Senden' }).click();
  else await his.press('Enter');
  const entry = page.locator('.chat-entry', { hasText: 'Kauft alle meine Sachen' });
  await expect(entry.getByText('1 Jahr')).toBeVisible();
  await shot(page, 'chat');
  await entry.getByRole('button', { name: 'Profil von Jonas Keller' }).click();
  await expect(page.getByRole('dialog').getByText('Mitglied seit 14 Monaten')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('Schreibt hier seit')).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'chat-profil');
  await page.getByRole('dialog').getByRole('button', { name: 'Schliessen' }).click();

  // Lea meldet die Nachricht, der Creator entfernt sie. Sie verschwindet auch bei ihr.
  const seen = fan.locator('.chat-entry', { hasText: 'Kauft alle meine Sachen' });
  await seen.hover();
  await seen.getByRole('button', { name: 'Mehr zur Nachricht von Jonas Keller' }).click();
  await seen.getByRole('button', { name: 'Melden', exact: true }).click();
  await fan.getByRole('dialog').getByRole('button', { name: 'Melden' }).click();
  await expect(fan.getByText('Danke, die Moderation schaut es sich an.')).toBeVisible();
  await page.goto('/studio/chat');
  await expect(page.getByText('Es gibt gemeldete Einträge.')).toBeVisible();
  await page.goto(`/c/${handle}/forum/moderation?ansicht=gemeldet`);
  await expect(page.getByText('Kauft alle meine Sachen')).toBeVisible();
  const link = new URL(
    (await page.getByRole('link', { name: /Antwort in|Nachricht/ }).getAttribute('href'))!,
  );
  expect(link.pathname).toBe('/chat/allgemein');
  await page.goto(`${site}/allgemein${link.search}`);
  await expect(page.locator('.chat-entry.marked')).toContainText('Kauft alle meine Sachen');
  await clickUntil(page.getByRole('button', { name: 'Mehr zur Nachricht von Jonas Keller' }), () =>
    expect(page.getByRole('button', { name: 'Entfernen', exact: true })).toBeVisible({ timeout: 1000 }),
  );
  await page.getByRole('button', { name: 'Entfernen', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Grund').fill('Werbung');
  await page.getByRole('dialog').getByRole('button', { name: 'Entfernen' }).click();
  await expect(seen).toHaveCount(0);

  // Lea bearbeitet und löscht ihre eigene Nachricht. Weil jemand geantwortet hat, bleibt der Platz.
  const own = fan.locator('.chat-entry', { hasText: 'Hallo zusammen' });
  await own.hover();
  await own.getByRole('button', { name: 'Mehr zur Nachricht von Lea Brunner' }).click();
  await own.getByRole('button', { name: 'Bearbeiten' }).click();
  await fan.getByRole('textbox', { name: 'Bearbeiten' }).fill('Hallo allerseits');
  await fan.getByRole('button', { name: 'Speichern' }).click();
  const edited = fan.locator('.chat-entry', { hasText: 'Hallo allerseits' });
  await expect(edited.getByText('bearbeitet')).toBeVisible();
  await edited.hover();
  await edited.getByRole('button', { name: 'Mehr zur Nachricht von Lea Brunner' }).click();
  await edited.getByRole('button', { name: 'Löschen' }).click();
  await expect(fan.getByText('Gelöschte Nachricht')).toBeVisible();
  await expect(fan.getByText('Hallo allerseits')).toHaveCount(0);

  // Ohne Anmeldung führt der Kanal zum Folgen, ein öffentlicher lässt sich lesen.
  const visitor = await openVisitor(browser, baseURL);
  await visitor.goto(`${site}/allgemein`);
  await expect(visitor.getByText('kostenlos, dann bist du dabei')).toBeVisible();
  await expect(visitor.getByText('Willkommen im Chat!')).toHaveCount(0);
  await expectAccessible(visitor);
  const id = (await (await page.request.get('/v1/forums?kind=chat')).json()).items[0].id;
  await send(page, 'PATCH', `/forums/${id}`, {
    access: [
      { action: 'read', kind: 'public' },
      { action: 'thread', kind: 'follower' },
      { action: 'comment', kind: 'follower' },
    ],
  });
  await visitor.reload();
  await expect(visitor.getByText('Willkommen im Chat!')).toBeVisible();
  await expect(visitor.getByRole('link', { name: 'Zum Mitschreiben anmelden' })).toBeVisible();
  await expectAccessible(visitor);
  for (const other of [fan, member, visitor]) await other.context().close();
});
