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

test('bündelt die Forumaktionen und unterscheidet leere Foren von leeren Filtern', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(100_000);
  const handle = await openArea(page);
  await publishPage(page);
  await send(page, 'PATCH', '/creators/me/theme', {
    layout: 'banner',
    font: 'grotesk',
    accent_color: '#8a2f5d',
    background_color: '#101b32',
    text_color: '#ffffff',
  });
  const forum = await send(page, 'POST', '/forums', {
    name: 'Ideen & Fragen',
    description: 'Hast du eine Idee oder eine Frage? Teile sie hier mit uns!',
    icon: '💬',
  });
  await page.goto('/studio/forum/' + forum.id);
  const symbols = page.getByRole('radiogroup', { name: 'Symbol' });
  await expect(symbols.getByRole('radio', { name: '💬' })).toBeChecked();
  await symbols.getByRole('radio', { name: 'Standard' }).check();
  await symbols.getByRole('radio', { name: 'Standard' }).press('ArrowRight');
  await expect(symbols.getByRole('radio', { name: 'Diskussion' })).toBeChecked();
  await symbols.getByRole('radio', { name: 'Idee' }).check();
  const shape = await symbols.locator('input:checked + span > svg path').first().getAttribute('d');
  expect(shape).toBeTruthy();
  await page.getByTestId('forum-cover').setInputFiles('public/beispiele/zimmerlautstaerke.jpg');
  await expect(page.getByRole('button', { name: 'Bild wechseln' })).toBeVisible({ timeout: 30_000 });
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith('/v1/forums/' + forum.id) && response.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(symbols.getByRole('radio', { name: 'Idee' })).toBeChecked();
  await expect(symbols.getByRole('radio')).toHaveCount(20);
  await symbols.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  for (const item of await symbols.getByRole('radio').all()) {
    await expect(item).toBeInViewport({ ratio: 0.99 });
  }
  await shot(page, 'forum-symbole');
  const board = `/c/${handle}/forum/${forum.slug}`;
  await page.goto(board);
  const back = page.getByRole('link', { name: 'Zurück', exact: true });
  await expect(back).toHaveText('');
  await expect(back).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(back.locator('svg')).toBeVisible();
  await expect(page.locator('.forum-title-symbol svg path').first()).toHaveAttribute('d', shape!);
  const intro = page.locator('.forum-intro');
  const create = intro.getByRole('link', { name: 'Neues Thema' });
  await expect(create).toHaveAttribute('href', /\/neu$/);
  await expect(intro.getByRole('link', { name: 'Wiki schreiben' })).toBeVisible();
  await expect(intro.getByRole('combobox', { name: 'Benachrichtigungen in diesem Forum' })).toHaveValue(
    'personal',
  );
  await expect(page.getByRole('heading', { name: 'Noch keine Themen' })).toBeVisible();
  await expectCreatorLayout(page, '.forum-cover', '.forum-intro', '.forum-toolbar', '.forum-empty');
  await expectAccessible(page);
  await shot(page, 'forum-leer', true);

  await send(page, 'PATCH', '/forums/' + forum.id, {
    flairs: [{ kind: 'thread', label: 'Feedback', color: '#8a2f5d' }],
  });
  const order = page.getByRole('navigation', { name: 'Reihenfolge' });
  await order.getByRole('link', { name: 'Beste' }).click();
  await expect(order.getByRole('link', { name: 'Beste' })).toHaveAttribute('aria-current', 'true');
  await page.getByRole('link', { name: 'Diese Woche' }).click();
  await page.getByRole('link', { name: 'Feedback', exact: true }).click();
  await expect(page).toHaveURL(/sortierung=beste&zeitraum=woche&kennzeichen=/);
  await expect(page.getByText('Noch keine Themen')).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Alle Themen anzeigen' }).click();
  // Die Links führen zur Subdomain. Im Test gilt das Sitzungs-Cookie nur auf localhost.
  await expect(page).toHaveURL(`http://${handle}.localhost:3100/forum/${forum.slug}`);
  await expect(intro.getByRole('combobox')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Noch keine Themen' })).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(`http://${handle}.localhost:3100/forum`);
  await expect(page.locator('.forum-icon svg path').first()).toHaveAttribute('d', shape!);
  await page.locator('.forum-heading').getByRole('link', { name: 'Zur Seite' }).click();
  await expect(page).toHaveURL(`http://${handle}.localhost:3100/`);
  if (isMobile) await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(board);
  await send(page, 'POST', `/forums/${forum.id}/threads`, {
    type: 'text',
    title: 'Was soll ich im nächsten Video zeigen?',
    blocks: [{ kind: 'paragraph', content: { text: 'Welche Themen interessieren euch?' } }],
  });
  await page.reload();
  await expect(page.getByRole('link', { name: 'Was soll ich im nächsten Video zeigen?' })).toBeVisible();
  await expect(page.locator('.forum-empty')).toHaveCount(0);
  await expectCreatorLayout(page, '.forum-intro', '.forum-toolbar', '.threads');
  await shot(page, 'forum-themen', true);
});

test('eröffnet ein Forum, diskutiert und moderiert', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000);
  const handle = await openArea(page);
  await publishPage(page);
  // Unter name.localhost gilt das Sitzungs-Cookie nicht, darum bleibt der Test auf der Hauptdomain.
  const site = `/c/${handle}/forum`;

  // Der Creator legt ein Forum an, mit Kennzeichen.
  await page.goto('/studio/forum');
  await page.getByRole('button', { name: 'Neues Forum' }).click();
  await expectFullScreen(page.getByRole('dialog', { name: 'Neues Forum' }));
  await expect(page).toHaveURL('/studio/forum');
  await page.getByLabel('Name', { exact: true }).fill('Allgemein');
  await page.getByLabel('Kurze Beschreibung').fill('Alles rund um die Videos');
  await page.getByRole('radiogroup', { name: 'Symbol' }).getByRole('radio', { name: 'Diskussion' }).check();
  await page.getByLabel('Regeln dieses Forums').fill('Seid nett zueinander.');
  await page.getByLabel('Pause zwischen zwei Einträgen in Sekunden').fill('0');
  await page.getByRole('button', { name: 'Kennzeichen', exact: true }).first().click();
  await page.getByLabel('Kennzeichen 1', { exact: true }).fill('Frage');
  await page.getByRole('button', { name: 'Kennzeichen', exact: true }).last().click();
  await page.getByLabel('Kennzeichen 1', { exact: true }).last().fill('Stammgast');
  await expectAccessible(page);
  await shot(page, 'forum-einstellungen', true);
  await page.getByRole('button', { name: 'Forum erstellen' }).click();
  await expect(page).toHaveURL(/\/studio\/forum\/[0-9a-f-]{36}$/);
  await expect(page.getByText('Forum erstellt.')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Diskussion' })).toBeChecked();
  await expectAccessible(page);

  // Eine Followerin eröffnet ein Thema.
  const fan = await openFan(browser, page, '10.71.0.1');
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await send(fan, 'POST', `/creators/${handle}/follow`, { email_opt_in: false });
  await fan.goto(site);
  await expectAccessible(fan);
  await expect(fan.getByRole('link', { name: 'Allgemein' })).toBeVisible();
  await expect(fan.locator('.forum-icon svg')).toBeVisible();
  await expect(fan.locator('.forum-icon')).toHaveText('');
  await expect(fan.getByRole('banner').getByRole('link', { name: 'Dein Bereich' })).toBeVisible();
  const footer = fan.locator('.cp-foot');
  await expectCreatorLayout(fan, '.article.forum', '.forums');
  await expect(footer.getByRole('link', { name: 'Erstellt mit Ovateo' })).toBeVisible();
  await expect(footer.getByText('Ovateo', { exact: true })).toHaveCSS('font-weight', '700');
  await expect(footer).toBeInViewport({ ratio: 1 });
  const { bottomGap, offset } = await footer.evaluate((element) => {
    const textCenter = (selector: string) => {
      const range = document.createRange();
      range.selectNodeContents(element.querySelector(selector)!);
      const { top, height } = range.getBoundingClientRect();
      return top + height / 2;
    };
    return {
      bottomGap: innerHeight - element.getBoundingClientRect().bottom,
      offset: Math.abs(textCenter('.cp-language span') - textCenter('a[href$="/impressum"]')),
    };
  });
  expect(bottomGap).toBeLessThanOrEqual(24);
  expect(offset).toBeLessThanOrEqual(1);
  await shot(fan, 'forum-uebersicht');
  await fan.goto(`${site}/allgemein`);
  await expect(fan.getByRole('link', { name: 'Neues Thema' })).toBeVisible();
  await fan.goto(`${site}/allgemein/neu`);
  await expect(fan.locator('.forum-back')).toHaveAttribute('href', /\/forum\/allgemein$/);
  await fan.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(fan.getByText('Gib dem Thema einen Titel.')).toBeVisible();
  await fan.getByLabel('Titel').fill('Welche Kamera nutzt du?');
  const text = fan.getByRole('textbox', { name: 'Text', exact: true });
  await text.click();
  await text.pressSequentially('Das Bild gefällt mir sehr. ');
  await fan.getByRole('button', { name: 'Spoiler' }).click();
  await text.pressSequentially('Am Schluss gewinnt Tom');
  await fan.getByRole('combobox', { name: 'Kennzeichen' }).selectOption('Frage');
  await fan.getByLabel('Dein Name').fill('Lea Brunner');
  await expectAccessible(fan);
  await shot(fan, 'forum-neu', true);
  await fan.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(fan.getByRole('heading', { level: 1, name: 'Welche Kamera nutzt du?' })).toBeVisible();
  const thread = fan.url();
  await expect(fan.locator('.forum-back')).toHaveAttribute('href', /\/forum\/allgemein$/);
  await expect(fan.getByText('Am Schluss gewinnt Tom')).toBeHidden();
  await clickUntil(fan.getByRole('button', { name: 'Spoiler zeigen' }), () =>
    expect(fan.getByText('Am Schluss gewinnt Tom')).toBeVisible({ timeout: 1000 }),
  );

  await fan.goto('/mitteilungen');
  const empty = fan.getByRole('heading', { name: 'Noch keine Mitteilungen' });
  await expect(empty).toBeVisible();

  // Ein Mitglied antwortet, erwähnt die Autorin und wertet.
  const member = await openFan(browser, page, '10.71.0.2');
  await signIn(member, await payingFan(handle, 'Jonas Keller', { months: 14 }));
  await expect(member).toHaveURL('/uebersicht');
  await member.goto(thread);
  const reply = member.getByRole('textbox', { name: 'Deine Antwort' });
  await reply.click();
  await reply.pressSequentially('Das wüsste ich auch gern, @Lea');
  await expect(member.getByRole('button', { name: 'Lea Brunner', exact: true })).toBeVisible();
  await reply.press('Enter');
  await member.getByRole('button', { name: 'Antworten', exact: true }).first().click();
  await expect(member.getByRole('heading', { name: 'Eine Antwort' })).toBeVisible();
  await expect(member.locator('.fcomment .mention')).toHaveText('@Lea Brunner');
  await expect(member.locator('.fcomment').getByText('1 Jahr')).toBeVisible();
  await member.getByRole('button', { name: 'Hoch werten: Welche Kamera nutzt du?' }).click();
  await expect(member.locator('.thread-tools .votes b')).toHaveText('1 Punkte');

  // Die erste Mitteilung ersetzt die leere Ansicht auch ohne Neuladen.
  await expect(fan.getByRole('link', { name: /Jonas Keller hat dich in/ })).toBeVisible({ timeout: 15_000 });
  await expect(empty).toBeHidden();
  const avatar = fan.locator('.notices .notice-avatar .face');
  await expect(avatar).toHaveText('JK');
  await send(page, 'PATCH', '/creators/me', { avatar_pack: 'glow' });
  await fan.goto('/uebersicht');
  const bell = fan.getByRole('button', { name: '1 neue Mitteilung' });
  await bell.click();
  const menu = fan.getByRole('dialog', { name: 'Mitteilungen' });
  await expect(menu.getByRole('link', { name: /Jonas Keller hat dich in/ })).toBeVisible();
  await expect(bell).toHaveAttribute('aria-expanded', 'true');
  await expect(fan).toHaveURL('/uebersicht');
  await menu.getByRole('button', { name: 'Gelesen', exact: true }).click();
  await expect(menu.getByText('Noch keine gelesenen Mitteilungen')).toBeVisible();
  await menu.getByRole('button', { name: 'Ungelesen', exact: true }).click();
  await expect(menu.getByRole('link', { name: /Jonas Keller hat dich in/ })).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, 'mitteilungen-menue');
  await fan.keyboard.press('Escape');
  await expect(bell).toBeFocused();
  await bell.click();
  await menu.getByRole('link', { name: 'Alle Mitteilungen' }).click();
  await expect(fan.getByRole('heading', { level: 1, name: 'Mitteilungen' })).toBeVisible();
  await expectAccessible(fan);
  const picture = avatar.locator('img');
  await expect(picture).toHaveAttribute('src', /^\/avatare\/glow\/\d+\.webp$/);
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(fan.locator('.notice-kind svg')).toBeVisible();
  await shot(fan, 'mitteilungen');
  // Ein Fehler kann schon vor der Hydrierung eintreten. Der Link bleibt auch dann bedienbar.
  const pack = '**/avatare/glow/*.webp';
  await fan.route(pack, (route) => route.fulfill({ contentType: 'image/webp', body: 'unlesbar' }));
  await fan.reload();
  await expect(avatar).toHaveText('JK');
  await fan.unroute(pack);
  const notice = await fan.getByRole('link', { name: /Jonas Keller hat dich in/ }).getAttribute('href');
  await fan.goto(`/c/${handle}${new URL(notice!).pathname}${new URL(notice!).search}`);
  await expect(fan.getByText('Du siehst nur einen Teil der Unterhaltung.')).toBeVisible();
  await fan.goto(thread);
  await clickUntil(fan.getByRole('button', { name: 'Jonas Keller antworten' }), () =>
    expect(fan.getByRole('textbox', { name: 'Jonas Keller antworten' })).toBeVisible({ timeout: 1000 }),
  );
  await fan.getByRole('textbox', { name: 'Jonas Keller antworten' }).fill('Dann warten wir zusammen.');
  await fan.locator('.fcomment form').getByRole('button', { name: 'Antworten', exact: true }).click();
  await expect(fan.getByRole('heading', { name: '2 Antworten' })).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, 'forum-thema', true);
  // Einklappen verbirgt die Antworten darunter.
  await fan.getByRole('button', { name: 'Einklappen: Jonas Keller' }).click();
  await expect(fan.getByText('Dann warten wir zusammen.')).toBeHidden();

  // Der Creator gibt Jonas ein Kennzeichen.
  await page.goto(thread);
  await clickUntil(page.getByRole('button', { name: 'Mehr zum Kommentar von Jonas Keller' }), () =>
    expect(page.getByRole('button', { name: 'Kennzeichen vergeben' })).toBeVisible({ timeout: 1000 }),
  );
  await page.getByRole('button', { name: 'Kennzeichen vergeben' }).click();
  await page.getByRole('dialog').getByLabel('Kennzeichen').selectOption('Stammgast');
  await expectAccessible(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Speichern' }).click();
  await expect(page.locator('.fcomment .flair').getByText('Stammgast')).toBeVisible();

  // Lea meldet Jonas, der Creator entscheidet.
  await fan.getByRole('button', { name: 'Mehr zum Kommentar von Jonas Keller' }).click();
  await fan.getByRole('button', { name: 'Melden', exact: true }).click();
  await expectAccessible(fan);
  await fan.getByRole('dialog').getByLabel('Grund (freiwillig)').fill('Gehört nicht hierher');
  await fan.getByRole('dialog').getByRole('button', { name: 'Melden' }).click();
  await expect(fan.getByText('Danke, die Moderation schaut es sich an.')).toBeVisible();
  await page.goto('/studio/forum');
  await expectAccessible(page);
  await shot(page, 'forum-studio');
  await expect(page.getByText('Es gibt gemeldete Einträge.')).toBeVisible();
  await page.getByRole('link', { name: /Forenmeldungen/ }).click();
  await expect(page.getByText('Lea Brunner: Gehört nicht hierher')).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'forum-studio-meldungen', true);
  await page.goto(`${site}/moderation?ansicht=gemeldet`);
  await expect(page.getByText('Lea Brunner: Gehört nicht hierher')).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'forum-moderation');
  await clickUntil(page.getByRole('button', { name: 'Entfernen: Jonas Keller' }), () =>
    expect(page.getByRole('dialog')).toBeVisible({ timeout: 1000 }),
  );
  await page.getByRole('dialog').getByLabel('Grund').fill('Am Thema vorbei');
  await page.getByRole('dialog').getByRole('button', { name: 'Entfernen' }).click();
  await expect(page.getByText('Es gibt keine offenen Meldungen.')).toBeVisible();
  for (const [path, view] of [
    ['gesperrt', 'Gesperrt'],
    ['team', 'Team'],
    ['woerter', 'Wortfilter'],
    ['verlauf', 'Verlauf'],
  ]) {
    await page.goto(`${site}/moderation?ansicht=${path}`);
    await expect(page.getByRole('link', { name: view, exact: true })).toHaveAttribute('aria-current', 'page');
    await expectAccessible(page);
  }
  await expect(page.getByText('hat einen Eintrag von Jonas Keller entfernt')).toBeVisible();

  // Der Platz der entfernten Antwort bleibt, ihr Text nicht.
  const visitor = await openVisitor(browser, baseURL);
  await visitor.goto(thread);
  await expect(visitor.getByText('Von der Moderation entfernt')).toBeVisible();
  await expect(visitor.getByText('Das wüsste ich auch gern')).toHaveCount(0);
  await expect(visitor.getByText('Dann warten wir zusammen.')).toBeVisible();
  await expect(visitor.getByRole('link', { name: 'Melde dich an,' })).toBeVisible();
  await visitor.goto(site);
  await visitor.getByLabel('Forum durchsuchen').fill('kamera');
  await visitor.getByLabel('Forum durchsuchen').press('Enter');
  await expect(visitor.getByRole('link', { name: 'Welche Kamera nutzt du?' })).toBeVisible();
  await expectAccessible(visitor);
  for (const other of [fan, member, visitor]) await other.context().close();
});

test('zeigt ohne Zugang nur Titel und Milchglas', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  await publishPage(page);
  const { items: tiers } = await (await page.request.get('/v1/tiers')).json();
  const rule = (action: string) => ({ action, kind: 'tier', tier_id: tiers[0].id });
  const forum = await send(page, 'POST', '/forums', {
    name: 'Backstage',
    access: ['read', 'thread', 'comment'].map(rule),
  });
  const site = `/c/${handle}/forum/${forum.slug}`;
  await page.goto(`${site}/neu`);
  await clickUntil(page.getByRole('button', { name: 'Bild', exact: true }), () =>
    expect(page.getByText('Bilder wählen')).toBeVisible({ timeout: 1000 }),
  );
  await page.getByLabel('Titel').fill('Blick hinter die Kulissen');
  await page.getByLabel('Bilder wählen').setInputFiles(PHOTO);
  await expect(page.getByRole('button', { name: 'Bild 1 entfernen' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill('Das bleibt unter uns, ganz sicher.');
  await page.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Blick hinter die Kulissen' })).toBeVisible();
  const thread = page.url();
  await expect(async () => {
    await page.reload();
    await expect(page.locator('.forum-image')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });

  const visitor = await openVisitor(browser, baseURL);
  await visitor.goto(site);
  await expect(visitor.getByRole('link', { name: 'Blick hinter die Kulissen' })).toBeVisible();
  await expectAccessible(visitor);
  await shot(visitor, 'forum-gesperrt', true);
  const html = await (await visitor.goto(thread))!.text();
  expect(html).not.toContain('unter uns');
  expect(html).toContain('"isAccessibleForFree":false');
  await expect(visitor.getByText('Das gehört zur Mitgliedschaft «Backstage».')).toBeVisible();
  await expect(visitor.getByRole('button', { name: 'Mitglied werden' })).toBeVisible();
  await expectAccessible(visitor);
  await shot(visitor, 'forum-thema-gesperrt', true);
  await visitor.context().close();
});

test('veröffentlicht eine Ankündigung und benachrichtigt Abonnenten', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const handle = await openArea(page);
  await publishPage(page);
  const forum = await send(page, 'POST', '/forums', { name: 'Termine' });
  const fan = await openFan(browser, page, '10.74.1.2');
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await send(fan, 'POST', '/creators/' + handle + '/follow', { email_opt_in: false });
  await fan.goto('/c/' + handle + '/forum/' + forum.slug);
  const watch = fan.getByLabel('Benachrichtigungen in diesem Forum');
  await expect(watch).toHaveValue('personal');
  await expect(async () => {
    await watch.selectOption('announcements');
    await expect(watch).toHaveValue('announcements', { timeout: 1500 });
  }).toPass();
  await fan.reload();
  await expect(watch).toHaveValue('announcements');
  await expectAccessible(fan);
  await page.goto('/studio/forum');
  const editor = page.getByRole('dialog');
  await clickUntil(page.getByRole('button', { name: 'Ankündigung erstellen' }), () =>
    expect(editor).toBeVisible({ timeout: 1000 }),
  );
  await expectFullScreen(editor);
  await editor.getByLabel('Titel', { exact: true }).fill('Live am Sonntag');
  await editor.getByLabel('Text', { exact: true }).fill('Wir starten um zehn.');
  await expectAccessible(page);
  await shot(page, 'forum-news', true);
  await editor.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(editor).toBeHidden();
  await fan.goto('/mitteilungen');
  await expect(fan.getByText(/Ankündigung.*Live am Sonntag/)).toBeVisible();
  await fan.goto('/c/' + handle + '/forum/' + forum.slug);
  // Nur localhost hat im Test das Sitzungs-Cookie.
  const href = await fan
    .getByRole('link', { name: /Live am Sonntag/ })
    .first()
    .getAttribute('href');
  await fan.goto('/c/' + handle + new URL(href!, fan.url()).pathname);
  await expect(fan.getByRole('heading', { name: 'Live am Sonntag' })).toBeVisible();
  const report = fan.getByRole('button', { name: 'Melden', exact: true });
  await clickUntil(fan.getByRole('button', { name: 'Mehr zu diesem Thema' }), () =>
    expect(report).toBeVisible({ timeout: 1000 }),
  );
  await report.click();
  const sheet = fan.getByRole('dialog');
  await expectFullScreen(sheet);
  await sheet.getByLabel('Kategorie (freiwillig)').selectOption('Regelverstoss');
  await sheet.getByLabel('Grund (freiwillig)').fill('Termin prüfen');
  await sheet.getByRole('button', { name: 'Melden' }).click();
  await expect(sheet).toBeHidden();
  await page.goto('/studio/forum/meldungen');
  await expect(page.getByText(/Regelverstoss · Termin prüfen/)).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'forum-meldung', true);
  await page.getByRole('button', { name: /^Behalten/ }).click();
  await expect(page.getByText('Es gibt keine offenen Meldungen.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Es gibt keine offenen Meldungen.')).toBeVisible();
  await fan.context().close();
});
