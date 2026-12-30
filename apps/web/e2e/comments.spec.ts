import {
  clickUntil,
  expect,
  expectAccessible,
  expectRound,
  film,
  openArea,
  openFan,
  PHOTO,
  publishPage,
  send,
  shot,
  signIn,
  newEmail,
  test,
} from './helpers';

test('führt Gespräche mit Bildern, Videos und Smileys, und der Creator verwaltet sie', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const handle = await openArea(page);
  await publishPage(page);
  const post = `/c/${handle}/beitrag/hallo`;

  // Zwei Mitglieder unterhalten sich.
  const member = async (name: string, ip: string) => {
    const fan = await openFan(browser, page, ip);
    await signIn(fan, newEmail());
    await expect(fan).toHaveURL('/uebersicht');
    await send(fan, 'PATCH', '/me', { display_name: name });
    // Der Bucket nimmt nur Anfragen ohne fremde Kopfzeilen an.
    await fan.context().setExtraHTTPHeaders({});
    await fan.goto(post);
    return fan;
  };
  const lea = await member('Lea Brunner', '10.70.0.1');
  // Lea wählt im Konto ein Profilbild. Es steht danach bei allem, was sie schreibt.
  await lea.goto('/konto/profil');
  await lea.getByTestId('picture-file').setInputFiles(PHOTO);
  await lea
    .getByRole('dialog', { name: 'Profilbild anpassen' })
    .getByRole('button', { name: 'Speichern' })
    .click({ timeout: 30_000 });
  await expect(lea.getByText('Profilbild gespeichert')).toBeVisible({ timeout: 20_000 });
  await expect(lea.getByRole('button', { name: 'Bild ändern' })).toBeVisible();
  await lea.getByRole('button', { name: 'Profilbild anpassen' }).click();
  const editor = lea.getByRole('dialog', { name: 'Profilbild anpassen' });
  await expect(editor.getByRole('button', { name: 'Speichern' })).toBeEnabled();
  await editor.getByRole('button', { name: 'Vergrössern' }).click();
  await editor.getByRole('button', { name: 'Speichern' }).click();
  await expect(editor).toBeHidden();
  await expectRound(lea, 1);
  await expectAccessible(lea);
  await shot(lea, '93-profilbild');
  await lea.goto(post);
  const field = lea.getByLabel('Schreib einen Kommentar');
  await field.fill('Wie schön, wo ist das?');
  const smileys = lea.getByRole('button', { name: 'Smileys' });
  await clickUntil(smileys, () =>
    expect(lea.getByRole('group', { name: 'Gesichter' })).toBeVisible({ timeout: 1000 }),
  );
  await lea.getByRole('button', { name: '😍' }).click();
  await expect(field).toHaveValue('Wie schön, wo ist das? 😍');
  await shot(lea, '95-smileys');
  await lea.keyboard.press('Escape');
  await lea.locator('.comment-form input[type=file]').setInputFiles([PHOTO, film('bach.mp4', 2)]);
  await expect(lea.getByRole('button', { name: 'Datei 2 entfernen' })).toBeVisible({ timeout: 20_000 });
  await lea.getByRole('button', { name: 'Kommentieren' }).click();
  await expect(lea.getByRole('img', { name: 'Bild von Lea Brunner' })).toBeVisible();
  // Das Video erscheint von selbst, sobald es bereit ist.
  await expect(lea.locator('.comment-video')).toBeVisible({ timeout: 60_000 });

  const tim = await member('Tim Meier', '10.70.0.2');
  await clickUntil(tim.getByRole('button', { name: 'Lea Brunner antworten' }), () =>
    expect(tim.getByRole('textbox', { name: 'Lea Brunner antworten' })).toBeVisible({ timeout: 1000 }),
  );
  await tim.getByRole('textbox', { name: 'Lea Brunner antworten' }).fill('Am Oeschinensee, im Herbst.');
  await tim.getByRole('button', { name: 'Antworten', exact: true }).click();
  await expect(tim.getByText('Am Oeschinensee, im Herbst.')).toBeVisible();
  await tim.getByRole('button', { name: 'Auf den Kommentar von Lea Brunner reagieren' }).click();
  await tim.locator('.reactions .menu-list:visible').getByRole('button', { name: 'Feiern' }).click();
  await expect(tim.locator('.comment').first()).toContainText('🎉');

  await lea.reload();
  await clickUntil(lea.getByRole('button', { name: 'Tim Meier antworten' }), () =>
    expect(lea.getByRole('textbox', { name: 'Tim Meier antworten' })).toBeVisible({ timeout: 1000 }),
  );
  await lea.getByRole('textbox', { name: 'Tim Meier antworten' }).fill('Danke dir, da will ich hin!');
  await lea.getByRole('button', { name: 'Antworten', exact: true }).click();
  await expect(lea.getByText('@Tim Meier')).toBeVisible();

  // Mehr als zwei Antworten klappen zusammen.
  await page.goto(post);
  await clickUntil(page.getByRole('button', { name: 'Tim Meier antworten' }), () =>
    expect(page.getByRole('textbox', { name: 'Tim Meier antworten' })).toBeVisible({ timeout: 1000 }),
  );
  await page.getByRole('textbox', { name: 'Tim Meier antworten' }).fill('Genau, gleich nach dem Regen.');
  await page.getByRole('button', { name: 'Antworten', exact: true }).click();
  await expect(page.getByText('Genau, gleich nach dem Regen.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '96-gespraech', true);
  await lea.reload();
  await expect(lea.getByText('Genau, gleich nach dem Regen.')).toBeHidden();
  await clickUntil(lea.getByRole('button', { name: '3 Antworten ansehen' }), () =>
    expect(lea.getByText('Genau, gleich nach dem Regen.')).toBeVisible({ timeout: 1000 }),
  );
  await lea.emulateMedia({ colorScheme: 'dark' });
  await expectAccessible(lea);
  await shot(lea, '97-gespraech-dunkel', true);

  // An der Glocke im Studio steht, was neu ist, bis er die Kommentare öffnet.
  await page.goto('/studio');
  await expect(page.getByRole('button', { name: /neue Mitteilung/ })).toBeHidden();
  await tim.getByLabel('Schreib einen Kommentar').fill('Bis bald am See!');
  await tim.getByRole('button', { name: 'Kommentieren' }).click();
  const bell = page.getByRole('button', { name: '1 neue Mitteilung' });
  await expect(bell).toBeVisible({ timeout: 15_000 });
  await expectAccessible(page);
  await shot(page, '94-glocke');
  await bell.click();
  await expect(page.getByText('Tim Meier hat «Hallo» kommentiert').first()).toBeVisible();
  await expectAccessible(page);
  await shot(page, '94-mitteilungen');
  await page.goto('/studio/kommentare');
  await expect(page.getByText('Bis bald am See!')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mitteilungen', exact: true })).toBeVisible();

  // Der Creator löscht im Studio, sperrt eine Person und hebt es wieder auf.
  await tim.getByLabel('Schreib einen Kommentar').fill('Billige Uhren gibt es bei mir!');
  await tim.getByRole('button', { name: 'Kommentieren' }).click();
  await expect(tim.getByText('Billige Uhren')).toBeVisible();
  await page.goto('/studio/kommentare?filter=unbeantwortet');
  await expect(page.getByText('Billige Uhren')).toBeVisible();
  await expect(page.getByText('Wie schön, wo ist das?')).toBeHidden();
  await page.getByRole('link', { name: 'Alle', exact: true }).click();
  await expect(page.getByText('Wie schön, wo ist das?')).toBeVisible();
  // Bei Lea steht ihr Bild, bei Tim ohne Bild die Anfangsbuchstaben.
  const card = (name: string) => page.locator('.comment', { hasText: name }).first().locator('.face');
  await expect(card('Wie schön, wo ist das?').locator('img')).toHaveJSProperty('complete', true);
  await expect(card('Billige Uhren')).toHaveText('TM');
  await expectAccessible(page);
  await shot(page, '98-verwaltung', true);
  const more = page.getByRole('button', { name: 'Mehr zum Kommentar von Tim Meier' }).first();
  await clickUntil(more, () =>
    expect(page.getByRole('button', { name: 'Person sperren' })).toBeVisible({ timeout: 1000 }),
  );
  await shot(page, '99-verwaltung-menue');
  await page.getByRole('button', { name: 'Person sperren' }).click();
  await page
    .getByRole('dialog')
    .getByLabel(/^Grund/)
    .fill('Werbung');
  await expectAccessible(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Stummschalten' }).click();
  await expect(page.getByText('Tim Meier kann hier nicht mehr schreiben.')).toBeVisible();
  await more.click();
  await page.getByRole('button', { name: 'Löschen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Billige Uhren')).toBeHidden();
  await tim.reload();
  await expect(tim.getByText('Grund: Werbung')).toBeVisible();
  await expect(tim.getByLabel('Schreib einen Kommentar')).toBeHidden();
  await page.getByRole('link', { name: 'Gesperrte Personen' }).click();
  await page.getByRole('button', { name: 'Aufheben: Tim Meier' }).click();
  await expect(page.getByRole('button', { name: 'Aufheben: Tim Meier' })).toBeHidden();
  await tim.reload();
  await expect(tim.getByLabel('Schreib einen Kommentar')).toBeVisible();

  // Unter dem Beitrag schaltet er das Kommentieren aus und wieder ein.
  await page.goto(post);
  const manage = page.getByRole('button', { name: 'Kommentare verwalten' });
  await clickUntil(manage, () =>
    expect(page.getByRole('button', { name: 'Kommentare ausschalten' })).toBeVisible({ timeout: 1000 }),
  );
  const counter = page.locator('#kommentare');
  const title = await counter.innerText();
  expect(title).toMatch(/^(Ein Kommentar|\d+ Kommentare)$/);
  await page.getByRole('button', { name: 'Kommentare ausschalten' }).click();
  await expect(page.getByText('ausgeschaltet').first()).toBeVisible();
  await tim.reload();
  await expect(tim.getByRole('heading', { name: 'Hallo' })).toBeVisible();
  await expect(tim.locator('.comments')).toHaveCount(0);
  // Bei einem neuen Seitenaufruf enthält der Beitrag selbst keinen Kommentarzähler mehr.
  await page.reload();
  await expect(counter).toHaveText('Kommentare');
  await clickUntil(manage, () =>
    expect(page.getByRole('button', { name: 'Kommentare einschalten' })).toBeVisible({ timeout: 1000 }),
  );
  await page.getByRole('button', { name: 'Kommentare einschalten' }).click();
  await expect(page.getByText('Wie schön, wo ist das?')).toBeVisible();
  await expect(counter).toHaveText(title);

  // Auch in der Aktivität steht bei Lea ihr Bild, bei Tim die Anfangsbuchstaben.
  await page.goto('/studio/aktivitaet');
  const face = (name: string) => page.locator('.happening', { hasText: name }).first().locator('.face');
  await expect(face('Lea Brunner').locator('img')).toHaveJSProperty('complete', true);
  await expect(face('Tim Meier')).toHaveText('TM');
  await expectAccessible(page);
  await shot(page, '211-aktivitaet-bilder');
});
