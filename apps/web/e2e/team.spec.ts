import {
  addAuthenticator,
  addPasskey,
  clickUntil,
  expect,
  expectAccessible,
  givePlan,
  linkFor,
  mailsTo,
  newEmail,
  openArea,
  openFan,
  publishPage,
  send,
  shot,
  signIn,
  test,
} from './helpers';

test.use({ actionTimeout: 15_000 });

test('lädt ins Team ein, und jede Rolle sieht nur ihren Teil', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const problems: string[] = [];
  const watch = (tab: typeof page) => tab.on('pageerror', (error) => problems.push(error.message));
  watch(page);
  const dialog = page.getByRole('dialog');
  const handle = await openArea(page);
  await publishPage(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });

  await page.goto('/studio/team');
  await expect(page).toHaveURL('/studio/tarif');
  await expect(page.getByRole('link', { name: 'Team', exact: true })).toHaveCount(0);
  await givePlan(handle, 'pro');
  await page.goto('/studio/team');
  await expect(page.getByText('Du arbeitest noch allein.')).toBeVisible();

  const email = newEmail();
  await clickUntil(page.getByRole('button', { name: 'Person einladen' }), () =>
    expect(dialog).toBeVisible({ timeout: 1000 }),
  );
  await dialog.getByRole('button', { name: 'Einladung senden' }).click();
  await expect(dialog.getByText('Gib eine gültige E-Mail-Adresse an.')).toBeVisible();
  await dialog.getByLabel('E-Mail-Adresse').fill(email);
  await dialog.getByRole('button', { name: 'Einladung senden' }).click();
  await expect(dialog.getByText('Wähle mindestens eine Rolle.')).toBeVisible();
  await dialog.getByRole('checkbox', { name: /Moderation/ }).check();
  await expectAccessible(page);
  await shot(page, '200-team-einladen');
  await dialog.getByRole('button', { name: 'Einladung senden' }).click();
  await expect(page.getByText(`Einladung an ${email} ist unterwegs.`)).toBeVisible();
  await expect(page.getByText('Eingeladen', { exact: true })).toBeVisible();
  await expectAccessible(page);
  await shot(page, '201-team', true);

  // Ein Fan kommentiert, damit es etwas zu moderieren gibt.
  // Eigene Testadressen, damit parallele Browserläufe keine gemeinsame Anfragegrenze haben.
  const subnet = page.viewportSize()!.width <= 1020 ? '10.91.2.' : '10.91.3.';
  const fan = await openFan(browser, page, subnet + '2');
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(`/c/${handle}/beitrag/hallo`);
  await fan.getByLabel('Schreib einen Kommentar').fill('Kommt bald mehr?');
  await fan.getByLabel('Dein Name').fill('Lea Brunner');
  await clickUntil(fan.getByRole('button', { name: 'Kommentieren' }), () =>
    expect(fan.getByRole('heading', { name: 'Ein Kommentar' })).toBeVisible({ timeout: 2000 }),
  );

  // Der Link aus der E-Mail führt zur Anmeldung und danach zu den Einladungen.
  const helper = await openFan(browser, page, subnet + '3');
  watch(helper);
  const box = helper.getByRole('dialog');
  await helper.goto(await linkFor(email));
  await expect(helper).toHaveURL(/\/anmelden\?weiter=/);
  await helper.getByLabel('E-Mail').fill(email);
  await helper.getByRole('button', { name: 'Link schicken' }).click();
  await helper.goto(await linkFor(email, 2));
  await expect(helper).toHaveURL('/team');
  expect((await mailsTo(email))[0]!.subject).toBe('Mira Vale lädt dich ins Team ein');
  await expect(helper.getByText('Du sollst mitarbeiten: Moderation')).toBeVisible();
  await expectAccessible(helper);
  await shot(helper, '202-einladung');
  await clickUntil(helper.getByRole('button', { name: 'Einladung von Mira Vale annehmen' }), () =>
    expect(helper.getByText('Du gehörst jetzt zum Team von Mira Vale.')).toBeVisible({ timeout: 2000 }),
  );

  // Eine fremde Seite öffnet nur, wer einen zweiten Faktor hat.
  await expect(helper.getByRole('button', { name: 'Mira Vale öffnen' })).toBeHidden();
  await addAuthenticator(helper);
  await helper.getByRole('link', { name: 'Zweiten Faktor einrichten' }).click();
  await addPasskey(helper);
  await helper.goto('/team');
  await expectAccessible(helper);
  await clickUntil(helper.getByRole('button', { name: 'Mira Vale öffnen' }), () =>
    expect(helper).toHaveURL('/studio', { timeout: 3000 }),
  );
  const menu = helper.getByRole('navigation', { name: 'Studio' });
  // Auf kleineren Bildschirmen liegt das Hilfecenter im Menü «Mehr».
  const mobile = helper.viewportSize()!.width <= 1020;
  await expect(menu.getByRole('link')).toHaveText(
    mobile ? ['Start', 'Kommentare'] : ['Start', 'Kommentare', 'Hilfecenter'],
  );
  await expect(helper.getByRole('button', { name: /^Umsatz/ })).toBeHidden();
  await expect(helper.getByRole('button', { name: 'Erstellen' })).toBeHidden();
  await expectAccessible(helper);
  await shot(helper, '203-studio-moderation');
  // Alles andere führt zurück, auch über die Adresse.
  for (const path of [
    '/seite',
    '/studio/einnahmen',
    '/studio/postfach',
    '/studio/team',
    '/studio/tarif',
    '/studio/rabatte',
    '/studio/bindung',
    '/studio/automationen',
    '/studio/rundnachrichten',
    '/studio/empfehlungen',
    '/studio/aktionsseiten',
    '/studio/football-manager',
  ]) {
    await helper.goto(path);
    await expect(helper).toHaveURL('/studio');
  }

  // Auch bei passender Rolle schaltet erst der Inhaber das Vereinsheft für dieses Team frei.
  await send(page, 'POST', '/fm/studio', { op: 'enable', enabled: true });
  await send(page, 'POST', '/fm/studio', { op: 'book', input: { title: 'Heimspiel', slug: 'heimspiel' } });
  await helper.reload();
  const football = menu.getByRole('link', { name: 'Football Manager', exact: true });
  await football.click();
  await expect(helper).toHaveURL('/studio/football-manager');
  await expect(helper.locator('.fm-tabs').getByRole('button')).toHaveText(['Moderation']);
  await send(page, 'POST', '/fm/studio', { op: 'enable', enabled: false });
  await helper.reload();
  await expect(helper).toHaveURL('/studio');
  await expect(football).toHaveCount(0);

  await menu.getByRole('link', { name: 'Kommentare' }).click();
  await expect(helper.getByText('Kommt bald mehr?')).toBeVisible();
  await clickUntil(helper.getByRole('button', { name: 'Lea Brunner antworten' }), () =>
    expect(helper.getByRole('textbox', { name: 'Lea Brunner antworten' })).toBeVisible({ timeout: 1000 }),
  );
  await helper.getByRole('textbox', { name: 'Lea Brunner antworten' }).fill('Ja, am Freitag.');
  await helper.locator('.comment-form').getByRole('button', { name: 'Antworten' }).click();
  await expect(helper.getByText('Antwort gesendet.')).toBeVisible();
  await expect(helper.getByText('Ja, am Freitag.')).toBeVisible();
  await expectAccessible(helper);
  await shot(helper, '204-kommentare');
  // Für den Fan antwortet die Seite.
  await fan.reload();
  const answer = fan.locator('.comment', { hasText: 'Ja, am Freitag.' }).last();
  await expect(answer.locator('strong')).toHaveText('Mira Vale');

  await helper.getByRole('button', { name: 'Kommentar von Lea Brunner verbergen' }).click();
  await expect(helper.getByText('Kommentar verborgen.')).toBeVisible();
  await helper.getByRole('link', { name: 'Verborgen' }).click();
  await expect(helper.getByRole('button', { name: 'Kommentar von Lea Brunner wieder zeigen' })).toBeVisible();
  await expect(helper.getByText('Ja, am Freitag.')).toBeHidden();

  // Der Creator tauscht die Rolle: Ab sofort sind es die Beiträge, das Postfach und die Finanzen.
  await page.reload();
  await clickUntil(page.getByRole('button', { name: /^Möglichkeiten für / }), () =>
    expect(page.getByRole('button', { name: 'Rollen ändern' })).toBeVisible({ timeout: 1000 }),
  );
  await page.getByRole('button', { name: 'Rollen ändern' }).click();
  await dialog.getByRole('checkbox', { name: /Moderation/ }).uncheck();
  await dialog.getByRole('checkbox', { name: /Redaktion/ }).check();
  await dialog.getByRole('checkbox', { name: /Finanzen/ }).check();
  await dialog.getByRole('checkbox', { name: /Postfach/ }).check();
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Rollen gespeichert.')).toBeVisible();
  await helper.goto('/studio/kommentare');
  await expect(helper).toHaveURL('/studio');
  await expect(helper.getByRole('button', { name: /^Umsatz/ })).toBeVisible();
  await clickUntil(helper.getByRole('button', { name: 'Beitrag', exact: true }), () =>
    expect(box).toBeVisible({ timeout: 1000 }),
  );
  await box.getByLabel('Titel').fill('Aus der Redaktion');
  await box.getByLabel('Text', { exact: true }).fill('Vom Team geschrieben');
  await expectAccessible(helper);
  await box.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(box).toBeHidden();
  for (const [path, name] of [
    ['/studio/beitraege', 'Beiträge'],
    ['/studio/kalender', 'Kalender'],
    ['/studio/sammlungen', 'Sammlungen'],
    ['/studio/postfach', 'Postfach'],
    ['/studio/rundnachrichten', 'Rundnachrichten'],
    ['/studio/rundnachrichten/neu', 'Neue Rundnachricht'],
    ['/studio/einnahmen', 'Einnahmen'],
    ['/studio/auswertungen', 'Auswertungen'],
    ['/studio/exporte', 'Daten exportieren'],
  ] as const) {
    await helper.goto(path);
    await expect(helper).toHaveURL(path);
    await expect(helper.getByRole('heading', { level: 1, name })).toBeVisible();
    await expectAccessible(helper);
  }
  await expect(helper.getByText('Mitglieder', { exact: true })).toBeHidden();

  // Wechselt jemand in einem zweiten Fenster die Seite, ändert das alte Fenster nichts Falsches.
  await helper.goto('/studio/sammlungen');
  const stale = await helper.context().newPage();
  await stale.goto('/team');
  await clickUntil(stale.getByRole('button', { name: 'Ohne Team öffnen' }), () =>
    expect(stale).toHaveURL('/uebersicht', { timeout: 3000 }),
  );
  await stale.close();
  const error = await send(helper, 'POST', '/posts', { type: 'text' }).catch((err: Error) => err.message);
  expect(error).toContain('/posts: ');

  // Entfernt: Die Seite verschwindet aus der Liste.
  await page.reload();
  await clickUntil(page.getByRole('button', { name: /^Möglichkeiten für / }), () =>
    expect(page.getByRole('button', { name: 'Entfernen' })).toBeVisible({ timeout: 1000 }),
  );
  await page.getByRole('button', { name: 'Entfernen' }).click();
  await expect(dialog.getByText('Der Zugang endet sofort.', { exact: false })).toBeVisible();
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Entfernen' }).click();
  await expect(page.getByText('Du arbeitest noch allein.')).toBeVisible();
  await helper.goto('/team');
  await expect(helper.getByText('Du bist in keinem Team.')).toBeVisible();

  expect(problems).toEqual([]);
});
