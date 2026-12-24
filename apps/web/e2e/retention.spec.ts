import { Client } from 'pg';
import { DATABASE_URL } from '../playwright.config';
import {
  clickUntil,
  expect,
  expectAccessible,
  expectFullScreen,
  linkFor,
  mailsTo,
  newEmail,
  openTasks,
  payingFan,
  shot,
  signIn,
  test,
} from './helpers';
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
  await page.reload();
  // Sonst liegt ein Knopf halb unter der Kopfzeile und gilt als zu klein.
  await page.evaluate(() => scrollTo(0, 0));
  await expectAccessible(page);
  await shot(page, '75-willkommen', true);
  await expect(welcome.getByRole('switch')).toBeChecked();
  await expect(welcome.getByLabel('2. Nachricht', { exact: true })).toHaveValue(
    'Hast du schon alles gefunden?',
  );

  const annual = page.getByRole('region', { name: 'Jahresabo anbieten' });
  await expect(annual.getByRole('switch')).toBeChecked();
  await annual.getByRole('switch').uncheck();
  await expect(page.getByText('Das Jahresabo wird nicht mehr angeboten.')).toBeVisible();
  await annual.getByRole('switch').check();
  await expect(page.getByText('Das Jahresabo wird angeboten.')).toBeVisible();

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

  await passTwoMonths(email);
  await fan.goto('http://localhost:3100/mitgliedschaften');
  await expect(fan.getByText('Zahle jährlich und spare CHF 16 im Jahr.')).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '77-jahresabo');
  const change = fan.getByRole('dialog');
  await clickUntil(fan.getByRole('button', { name: /^Jährlich zahlen/ }), () =>
    expect(change).toBeVisible({ timeout: 1000 }),
  );
  await expect(change.getByRole('radio', { name: /CHF 80/ })).toBeChecked();
  await expect(change.getByText(/^Heute zahlst du/)).toBeVisible();

  // Dasselbe Mitglied kam früher öfter: Das Studio weist darauf hin und führt zu einer Nachricht.
  await page.goto('/studio');
  await openTasks(page);
  await expect(page.getByText('Ein Mitglied ist seltener da als früher')).toBeVisible();
  await page.goto('/studio/mitglieder?sinkt=true');
  await expect(page.getByLabel('Aktivität')).toHaveValue('fading');
  await expect(page.getByText('Seltener da', { exact: true }).last()).toBeVisible();
  await expectAccessible(page);
  await shot(page, '78-seltener-da');
  await page.getByRole('link', { name: new RegExp(email) }).click();
  await expect(page.getByText(/deutlich seltener auf deiner Seite/)).toBeVisible();
  await expectAccessible(page);
  await shot(page, '79-mitglied-seltener-da');
  const write = page.getByRole('dialog');
  await clickUntil(page.getByRole('button', { name: 'Nachricht schreiben' }), () =>
    expect(write).toBeVisible({ timeout: 1000 }),
  );
  await write.getByRole('textbox').fill('Alles gut bei dir?');
  await write.getByRole('button', { name: 'Senden' }).click();
  await expect(page).toHaveURL(/studio\/postfach\/./);
  await expect(page.getByText('Alles gut bei dir?').last()).toBeVisible();
});

test('belohnt treue Mitglieder', async ({ page }) => {
  test.setTimeout(240_000);
  const { handle } = await openShop(page);
  const email = await payingFan(handle, 'Lea', { months: 7 });
  await query(
    `update subscriptions set current_period_start = now() - interval '5 days', current_period_end = now() + interval '25 days'
     where user_id = (select id from users where email = $1)`,
    [email],
  );
  await page.goto('/studio/bindung');
  const panel = page.getByRole('region', { name: 'Treue belohnen' });
  const dialog = page.getByRole('dialog');
  await clickUntil(panel.getByRole('button', { name: 'Belohnung hinzufügen' }), () =>
    expect(dialog).toBeVisible({ timeout: 2000 }),
  );
  await expectFullScreen(dialog);
  await expect(
    dialog.getByText('Ein Mitglied ist schon so lange dabei und wird auch belohnt.'),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Belohnung speichern' }).click();
  await expect(dialog.getByText('Gib dem Abzeichen einen Text.')).toBeVisible();
  await dialog.getByLabel('Text auf dem Abzeichen').fill('Ein halbes Jahr dabei');
  await expectAccessible(page);
  await shot(page, '82-belohnung');
  await dialog.getByRole('button', { name: 'Belohnung speichern' }).click();
  await expect(panel.getByText('Abzeichen: Ein halbes Jahr dabei · 0 vergeben')).toBeVisible();

  await panel.getByRole('button', { name: 'Belohnung hinzufügen' }).click();
  await dialog.getByLabel('Monate als Mitglied').fill('3');
  await dialog.getByLabel('Belohnung', { exact: true }).selectOption('post');
  await dialog.getByLabel('Welcher Beitrag?').selectOption('Hinter den Kulissen');
  await dialog.getByRole('button', { name: 'Belohnung speichern' }).click();
  await expect(panel.getByRole('listitem').first()).toContainText('Beitrag: Hinter den Kulissen');

  // Der Worker vergibt im Minutentakt.
  await expect(async () => {
    await page.reload();
    await expect(panel.getByText('1 vergeben')).toHaveCount(2, { timeout: 2000 });
  }).toPass({ timeout: 90_000 });
  await expectAccessible(page);
  await shot(page, '83-treue', true);
  const { page: fan } = await visitor(page);
  await signIn(fan, email);
  await fan.waitForURL(({ pathname }) => !pathname.startsWith('/anmelden'));
  await fan.goto('/mitgliedschaften');
  await expect(fan.getByText('Ein halbes Jahr dabei')).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '84-abzeichen');

  await panel.getByRole('button', { name: 'Nach 6 Monaten: Belohnung beenden' }).click();
  await dialog.getByRole('button', { name: 'Beenden' }).click();
  await expect(panel.getByRole('listitem')).toHaveCount(1);
});

test('holt frühere Mitglieder mit einem Rabatt zurück', async ({ page }) => {
  test.setTimeout(240_000);
  const { handle } = await openShop(page);
  await page.goto('/studio/bindung');
  const panel = page.getByRole('region', { name: 'Frühere Mitglieder zurückholen' });
  const month = panel.getByRole('group', { name: '30 Tage nach dem Ende' });
  await clickUntil(panel.getByRole('button', { name: 'Angebote speichern' }), () =>
    expect(page.getByText('Es gehen keine Angebote hinaus.')).toBeVisible({ timeout: 2000 }),
  );
  await month.getByLabel('Rabatt').selectOption('20');
  await month.getByLabel('Dauer').selectOption('3');
  await panel.getByRole('button', { name: 'Angebote speichern' }).click();
  await expect(page.getByText('Die Angebote gehen automatisch hinaus.')).toBeVisible();
  await page.reload();
  await expect(month.getByLabel('Rabatt')).toHaveValue('20');
  await expectAccessible(page);
  await shot(page, '80-rueckgewinnung', true);

  const email = await payingFan(handle, 'Lea', { months: 4 });
  await query(
    `with s as (
       update subscriptions set status = 'canceled', ended_at = now() - interval '31 days'
       where user_id = (select id from users where email = $1) returning id, creator_id, user_id),
     e as (
       update entitlements set revoked_at = now(), revoke_reason = 'ended'
       where source_type = 'subscription' and source_id in (select id from s))
     insert into payments (creator_id, user_id, subscription_id, status, method, currency, gross_minor, paid_at)
     select creator_id, user_id, id, 'succeeded', 'card', 'CHF', 800, now() - interval '60 days' from s`,
    [email],
  );
  // Der Worker verschickt im Minutentakt.
  await expect
    .poll(async () => (await mailsTo(email)).map((m) => m.subject), { timeout: 90_000 })
    .toEqual([expect.stringMatching(/^20 % Rabatt bei/)]);
  const { page: fan } = await visitor(page);
  await fan.goto(await linkFor(email));
  await expect(fan.getByRole('heading', { name: /^Willkommen zurück bei/ })).toBeVisible();
  await expect(fan.getByText('20 % weniger in den ersten 3 Monaten')).toBeVisible();
  await expectAccessible(fan);
  await shot(fan, '81-willkommen-zurueck');
  await fan.getByRole('link', { name: 'Mitglied werden' }).click();
  await expect(
    fan
      .getByRole('dialog')
      .getByText(/CHF\s6\.40/)
      .first(),
  ).toBeVisible();
});

/** Stellt die Uhr des Mitglieds vor: zwei bezahlte Monate, früher oft da, zuletzt nicht mehr. Dazu ein Jahrespreis. */
async function passTwoMonths(email: string) {
  const rows = await query(
    `update subscriptions s set created_at = now() - interval '57 days' from users u
       where u.id = s.user_id and u.email = $1 returning s.id, s.creator_id, s.user_id, s.tier_id`,
    [email],
  );
  const { id, creator_id, user_id, tier_id } = rows[0];
  await query(
    `insert into prices (creator_id, tier_id, currency, billing_interval, amount_minor) values ($1, $2, 'CHF', 'year', 8000)`,
    [creator_id, tier_id],
  );
  await query(
    `insert into payments (creator_id, user_id, subscription_id, status, method, currency, gross_minor, paid_at)
       values ($1, $2, $3, 'succeeded', 'card', 'CHF', 800, now() - interval '57 days')`,
    [creator_id, user_id, id],
  );
  await query('delete from member_activity where user_id = $1', [user_id]);
  await query(
    `insert into member_activity (creator_id, user_id, day) select $1, $2, current_date - n from unnest(array[33, 36, 40]) n`,
    [creator_id, user_id],
  );
}

async function query(sql: string, values: unknown[]) {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    return (await db.query(sql, values)).rows;
  } finally {
    await db.end();
  }
}
