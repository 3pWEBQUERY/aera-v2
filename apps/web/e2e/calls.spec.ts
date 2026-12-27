import { creatorUrl } from '@aera/core/page';
import type { Page } from '@playwright/test';
import { Client } from 'pg';
import { DATABASE_URL } from '../playwright.config';
import {
  expect,
  expectAccessible,
  expectFullScreen,
  mailsTo,
  newEmail,
  openArea,
  openCheckout,
  openFan,
  publishPage,
  send,
  setUpPayouts,
  shot,
  signIn,
  test,
  withStripe,
} from './helpers';

test.use({
  actionTimeout: 15_000,
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      '--host-resolver-rules=MAP *.test 127.0.0.1',
      // Testbild und Testton statt Kamera und Mikrofon.
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  },
});

/** Rückt einen Call so, dass er in so vielen Minuten beginnt. */
async function startsIn(id: string, minutes: number) {
  const db = new Client(DATABASE_URL);
  await db.connect();
  await db.query(
    `update bookings set starts_at = now() + $2 * interval '1 minute',
       ends_at = now() + ($2 + minutes) * interval '1 minute' where id = $1`,
    [id, minutes],
  );
  await db.end();
}
/** Das Bild der anderen Seite läuft wirklich. */
const seesPicture = (page: Page, name: string) =>
  expect
    .poll(
      () =>
        page
          .getByLabel(`Bild von ${name}`)
          .evaluate((video: HTMLVideoElement) => video.currentTime > 0 && video.videoWidth > 0),
      { timeout: 30_000 },
    )
    .toBe(true);

test('Ein Fan bucht einen Video-Call, verschiebt ihn und trifft den Creator im Raum', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const dialog = page.getByRole('dialog');
  const handle = await openArea(page);
  await publishPage(page);
  await setUpPayouts(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });

  // Angebot und Zeiten.
  await page.goto('/studio/calls');
  await page.getByRole('button', { name: 'Angebot erstellen' }).click();
  await expectFullScreen(page.getByRole('dialog'));
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByLabel('Titel')).toBeFocused();
  await page.getByLabel('Titel').fill('Portfolio besprechen');
  await page.getByLabel('Beschreibung (freiwillig)').fill('Wir schauen zusammen drei deiner Arbeiten an.');
  await page.getByLabel('Preis', { exact: true }).fill('60');
  await expectAccessible(page);
  await shot(page, 'call-angebot', true);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL('/studio/calls/angebote');
  await expect(page.getByRole('link', { name: /Portfolio besprechen/ })).toContainText('CHF 60');
  await expectAccessible(page);
  await shot(page, 'call-angebote');
  await page.getByRole('link', { name: 'Zeiten eintragen' }).click();
  for (const day of ['Montag', 'Mittwoch', 'Freitag']) {
    await page.getByRole('button', { name: `Zeit am ${day} hinzufügen` }).click();
  }
  await page.getByRole('button', { name: 'Zeit am Mittwoch hinzufügen' }).click();
  await page.getByLabel('Montag, bis').fill('08:00');
  await page.getByRole('button', { name: 'Zeiten speichern' }).click();
  await expect(page.getByLabel('Montag, bis')).toBeFocused();
  await expect(page.getByText('Das Ende liegt vor dem Beginn.')).toBeVisible();
  await page.getByLabel('Montag, bis').fill('12:00');
  await page.getByLabel('Pause zwischen Terminen').selectOption({ label: '15 Minuten' });
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Zeiten speichern' }).click();
  await expect(page.getByText('Zeiten gespeichert.')).toBeVisible();
  await page.getByLabel('Geheime Adresse deines Kalenders (iCal)').fill('mein kalender');
  await page.getByRole('button', { name: 'Verbinden' }).click();
  await expect(page.getByText('Die Adresse muss mit https:// oder webcal:// beginnen.')).toBeVisible();
  await page.getByRole('button', { name: 'Adresse erstellen' }).click();
  await expect(page.getByLabel('Adresse für dein Kalender-Abo')).toHaveValue(/\/v1\/calendars\/\S{40}/);
  await expectAccessible(page);
  await shot(page, 'call-zeiten', true);

  // Buchen.
  const fan = await openFan(browser, page, '10.77.5.1');
  await withStripe(fan.context());
  const email = newEmail();
  await signIn(fan, email);
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto(creatorUrl(new URL(page.url()).origin, handle));
  const offer = fan.getByRole('link', { name: 'Zeit wählen: Portfolio besprechen' });
  await offer.scrollIntoViewIfNeeded();
  await offer.click();
  await expect(fan.getByRole('heading', { name: 'Portfolio besprechen' })).toBeVisible();
  await expect(async () => {
    await fan.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
    await expect(fan.getByText('Wähle eine Zeit.')).toBeVisible({ timeout: 1000 });
  }).toPass();
  await fan.getByLabel('Dein Name').fill('Noah Frei');
  await fan.getByLabel(/Worum soll es gehen/).fill('Mein neues Portfolio');
  await fan.getByRole('group', { name: 'Tag' }).getByRole('radio').nth(1).check();
  await fan.getByRole('group', { name: 'Uhrzeit' }).getByRole('radio').first().check();
  await expectAccessible(fan);
  await shot(fan, 'call-buchen', true);
  const checkout = await openCheckout(fan, 'Weiter zur Zahlung');
  await expect(checkout.getByText('Kommt Mira Vale nicht')).toBeVisible();
  await checkout.getByLabel(/Ich buche diese Zeit verbindlich/).check();
  await expectAccessible(fan);
  await shot(fan, 'call-kasse');
  await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await checkout.getByRole('button', { name: 'CHF 60 bezahlen' }).click();
  await expect(checkout.getByRole('heading', { name: 'Gebucht' })).toBeVisible();
  await checkout.getByRole('button', { name: 'Schliessen' }).click();
  await expect(fan).toHaveURL('/calls');
  await expectAccessible(fan);
  await shot(fan, 'calls-fan');

  // Verschieben, zuerst von sich aus, dann auf Bitte des Creators.
  await fan.getByRole('link', { name: /Portfolio besprechen/ }).click();
  await expect(fan.getByText(/Der Video-Raum öffnet am/)).toBeVisible();
  const id = new URL(fan.url()).pathname.split('/').at(-1)!;
  const move = async () => {
    await fan.getByRole('button', { name: 'Verschieben' }).click();
    const picker = fan.getByRole('dialog');
    await picker.getByRole('group', { name: 'Tag' }).getByRole('radio').nth(2).check();
    await picker.getByRole('group', { name: 'Uhrzeit' }).getByRole('radio').first().check();
    await expectAccessible(fan);
    await shot(fan, 'call-verschieben');
    await picker.getByRole('button', { name: 'Auf diese Zeit verschieben' }).click();
    await expect(fan.getByText('Verschoben.')).toBeVisible();
  };
  await move();
  await expectAccessible(fan);
  await shot(fan, 'call-fan', true);
  await page.goto('/studio/calls');
  const row = page.getByRole('link', { name: /Portfolio besprechen/ });
  await expect(row).toContainText('Noah Frei');
  await expectAccessible(page);
  await shot(page, 'calls-creator');
  await row.click();
  await expect(page.getByText('Mein neues Portfolio')).toBeVisible();
  await page.getByRole('button', { name: 'Um andere Zeit bitten' }).click();
  await dialog.getByLabel('Nachricht (freiwillig)').fill('An dem Tag bin ich unterwegs.');
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Bitte senden' }).click();
  await expect(page.getByText('Neue Zeit gesucht')).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'call-creator', true);
  await fan.reload();
  await expect(fan.getByText('An dem Tag bin ich unterwegs.')).toBeVisible();
  await expect(fan.getByText('Mira Vale bittet dich um eine andere Zeit.')).toBeVisible();
  await move();

  // Im Raum. Vor dem Beginn wartet die Seite.
  await startsIn(id, 60);
  await fan.goto(`/calls/${id}/raum`);
  await expect(fan.getByText(/Der Raum öffnet am/)).toBeVisible();
  await startsIn(id, -1);
  for (const side of [page, fan]) {
    await side.reload();
    if (side === page) await side.getByRole('link', { name: 'Zum Video-Raum' }).click();
    await expect(side.getByText('Prüfe Bild und Ton, dann tritt bei.')).toBeVisible();
    await expectAccessible(side);
    await shot(side, side === page ? 'raum-vorraum-creator' : 'raum-vorraum-fan');
  }
  await page.getByRole('button', { name: 'Beitreten' }).click();
  await expect(page.getByText('Noah Frei ist noch nicht da.')).toBeVisible();
  await fan.getByRole('button', { name: 'Beitreten' }).click();
  await seesPicture(page, 'Noah Frei');
  await seesPicture(fan, 'Mira Vale');
  await expectAccessible(page);
  await shot(page, 'raum-creator');
  await shot(fan, 'raum-fan');
  await fan.getByRole('button', { name: 'Mikrofon ausschalten' }).click();
  await expect(page.getByText('Noah Frei ist stumm')).toBeVisible();
  await fan.getByRole('button', { name: 'Kamera ausschalten' }).click();
  await expect(page.getByLabel('Bild von Noah Frei')).toBeHidden();
  await fan.getByRole('button', { name: 'Kamera einschalten' }).click();
  await seesPicture(page, 'Noah Frei');

  // Verlassen und zurückkommen, auch in einem zweiten Fenster.
  await fan.getByRole('button', { name: 'Verlassen' }).click();
  await expect(page.getByText('Noah Frei hat den Raum verlassen.')).toBeVisible();
  await expect(fan.getByRole('heading', { name: 'Du hast den Raum verlassen' })).toBeVisible();
  await expectAccessible(fan);
  await fan.getByRole('button', { name: 'Wieder beitreten' }).click();
  await fan.getByRole('button', { name: 'Beitreten' }).click();
  await seesPicture(page, 'Noah Frei');
  const second = await fan.context().newPage();
  await second.goto(`/calls/${id}/raum`);
  await second.getByRole('button', { name: 'Beitreten' }).click();
  await expect(fan.getByRole('heading', { name: 'Du bist in einem anderen Fenster dabei' })).toBeVisible();
  await seesPicture(second, 'Mira Vale');
  await seesPicture(page, 'Noah Frei');
  // Ohne Abschied: Der Creator lädt neu, und es geht weiter.
  await page.reload();
  await page.getByRole('button', { name: 'Beitreten' }).click();
  await seesPicture(page, 'Noah Frei');
  await seesPicture(second, 'Mira Vale');
  await second.close();

  // Absagen gibt das Geld zurück.
  await startsIn(id, 3000);
  await page.goto(`/studio/calls/${id}`);
  await page.getByRole('button', { name: 'Absagen' }).click();
  await expect(dialog.getByText('Der Fan bekommt CHF 60 vollständig zurück.')).toBeVisible();
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Absagen' }).click();
  await expect(page.getByText('Du hast abgesagt.')).toBeVisible();
  await fan.goto(`/calls/${id}`);
  await expect(fan.getByText('Mira Vale musste absagen.')).toBeVisible();
  await expect.poll(async () => (await mailsTo(email)).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(4);
});
