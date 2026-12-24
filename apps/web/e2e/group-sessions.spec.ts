import { creatorUrl } from '@aera/core/page';
import type { Page } from '@playwright/test';
import { Client } from 'pg';
import { DATABASE_URL } from '../playwright.config';
import {
  expect,
  expectAccessible,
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
      // Testbild und Testton statt Kamera, Mikrofon und Bildschirm, auch ohne Netz verbunden.
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  },
});

/** Rückt eine Session so, dass sie in so vielen Minuten beginnt. */
async function startsIn(id: string, minutes: number) {
  const db = new Client(DATABASE_URL);
  await db.connect();
  await db.query(
    `update group_sessions set starts_at = now() + $2 * interval '1 minute',
       ends_at = now() + $2 * interval '1 minute' + (ends_at - starts_at) where id = $1`,
    [id, minutes],
  );
  await db.end();
}
/** Das Bild läuft wirklich. */
const seesPicture = (page: Page, label: string) =>
  expect
    .poll(
      () =>
        page
          .getByLabel(label, { exact: true })
          .evaluate((video: HTMLVideoElement) => video.currentTime > 0 && video.videoWidth > 0)
          .catch(() => false),
      { timeout: 30_000 },
    )
    .toBe(true);
async function enter(page: Page, id: string) {
  await page.goto(`/calls/gruppe/${id}/raum`);
  await page.getByRole('button', { name: 'Beitreten' }).click();
}

test('Zwei Fans kaufen die letzten Plätze und treffen den Creator im Video-Raum', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const dialog = page.getByRole('dialog');
  const handle = await openArea(page);
  await publishPage(page);
  await setUpPayouts(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });
  const home = creatorUrl(new URL(page.url()).origin, handle);

  // Planen.
  await page.goto('/studio/calls');
  await page.getByRole('link', { name: 'Gruppen', exact: true }).click();
  await page.getByRole('button', { name: 'Session planen' }).click();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByLabel('Titel')).toBeFocused();
  await expect(page.getByText('Wähle einen Tag und eine Uhrzeit.')).toBeVisible();
  await page.getByLabel('Titel').fill('Fragerunde für Einsteiger');
  await page.getByLabel('Beschreibung (freiwillig)').fill('Bring deine Fragen mit, wir gehen sie durch.');
  await page
    .getByLabel('Tag', { exact: true })
    .fill(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10));
  await page.getByLabel('Beginn').fill('18:30');
  await page.getByLabel('Plätze').selectOption('2');
  await page.getByLabel('Preis pro Platz').fill('25');
  await expectAccessible(page);
  await shot(page, 'gruppe-planen', true);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Noch ist kein Platz verkauft.')).toBeVisible();
  await expectAccessible(page);
  const id = new URL(page.url()).pathname.split('/').at(-1)!;

  // Zwei Fans kaufen, danach ist sie ausgebucht.
  const buy = async (name: string, ip: string) => {
    const fan = await openFan(browser, page, ip);
    await withStripe(fan.context());
    await signIn(fan, newEmail());
    await expect(fan).toHaveURL('/uebersicht');
    await fan.goto(home);
    const offer = fan.getByRole('link', { name: 'Platz sichern: Fragerunde für Einsteiger' });
    await offer.scrollIntoViewIfNeeded();
    if (name === 'Noah Frei') await shot(fan, 'gruppe-seite');
    await offer.click();
    await expect(fan.getByRole('heading', { name: 'Fragerunde für Einsteiger' })).toBeVisible();
    if (name === 'Noah Frei') {
      await expectAccessible(fan);
      await shot(fan, 'gruppe-kaufen', true);
    }
    // Was vor dem Laden der Skripte im Feld steht, geht verloren.
    await expect(async () => {
      await fan.getByLabel('Dein Name').fill(name);
      await fan.getByRole('button', { name: 'Weiter zur Zahlung' }).click({ timeout: 1000 });
      await expect(fan.getByRole('dialog')).toBeVisible({ timeout: 1000 });
    }).toPass();
    const checkout = fan.getByRole('dialog');
    await checkout.getByLabel(/Ich buche meinen Platz verbindlich/).check();
    await expectAccessible(fan);
    await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
    await checkout.getByRole('button', { name: 'CHF 25 bezahlen' }).click();
    await expect(checkout.getByRole('heading', { name: 'Du bist dabei' })).toBeVisible();
    await checkout.getByRole('button', { name: 'Schliessen' }).click();
    await expect(fan.getByText(/Der Video-Raum öffnet am/)).toBeVisible();
    return fan;
  };
  const noah = await buy('Noah Frei', '10.78.5.1');
  await expectAccessible(noah);
  await shot(noah, 'gruppe-platz', true);
  const lea = await buy('Lea Baum', '10.78.5.2');
  await noah.goto(home);
  await expect(noah.getByText('Ausgebucht')).toBeVisible();
  await noah.getByRole('link', { name: 'Ansehen: Fragerunde für Einsteiger' }).click();
  await expect(noah.getByText('2 von 2 vergeben')).toBeVisible();

  // Auf der Startseite im Studio steht, wer gebucht hat.
  await page.goto('/studio');
  await page
    .getByRole('link', { name: /Lea Baum.*hat einen Platz in «Fragerunde für Einsteiger» gebucht/ })
    .click();
  await expect(page).toHaveURL('/studio/calls/gruppen');

  // Jetzt stehen Zeit und Dauer fest.
  await page.goto('/studio/calls/gruppen');
  await expect(page.getByRole('link', { name: /Fragerunde/ })).toContainText('2 von 2 vergeben');
  await expectAccessible(page);
  await shot(page, 'gruppen-studio');
  await page.getByRole('link', { name: /Fragerunde/ }).click();
  await expect(page.getByRole('link', { name: /Lea Baum/ })).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'gruppe-studio', true);
  await page.getByRole('link', { name: 'Session bearbeiten' }).click();
  await expect(page.getByLabel('Beginn')).toBeDisabled();
  await page.getByLabel('Titel').fill('Fragerunde');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('heading', { name: 'Fragerunde', exact: true })).toBeVisible();

  // Einer gibt den Platz auf und kauft ihn wieder.
  await lea.getByRole('button', { name: 'Platz aufgeben' }).click();
  await expect(lea.getByRole('dialog').getByText('Du bekommst CHF 25 vollständig zurück')).toBeVisible();
  await lea.getByRole('dialog').getByRole('button', { name: 'Platz aufgeben' }).click();
  await expect(lea.getByText('Doch wieder dabei?')).toBeVisible();
  await expectAccessible(lea);
  const checkout = await openCheckout(lea, 'Weiter zur Zahlung');
  await checkout.getByLabel(/Ich buche meinen Platz verbindlich/).check();
  await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await checkout.getByRole('button', { name: 'CHF 25 bezahlen' }).click();
  await expect(checkout.getByRole('heading', { name: 'Du bist dabei' })).toBeVisible();
  await checkout.getByRole('button', { name: 'Schliessen' }).click();

  // Im Raum. Vor dem Beginn wartet die Seite.
  await noah.goto(`/calls/gruppe/${id}/raum`);
  await expect(noah.getByText(/Der Raum öffnet am/)).toBeVisible();
  await expectAccessible(noah);
  await startsIn(id, -1);
  await noah.goto(`/calls/gruppe/${id}`);
  await noah.getByRole('link', { name: 'Zum Video-Raum' }).click();
  await expect(noah.getByText('Prüfe Bild und Ton, dann tritt bei.')).toBeVisible();
  await expectAccessible(noah);
  await noah.getByRole('button', { name: 'Beitreten' }).click();
  await expect(noah.getByText('Mira Vale ist noch nicht da.')).toBeVisible();
  await enter(page, id);
  await enter(lea, id);
  await Promise.all([
    seesPicture(page, 'Bild von Noah Frei'),
    seesPicture(page, 'Bild von Lea Baum'),
    seesPicture(noah, 'Bild von Mira Vale'),
    seesPicture(noah, 'Bild von Lea Baum'),
    seesPicture(lea, 'Bild von Noah Frei'),
  ]);
  await expect(page.getByText('3 Personen')).toBeVisible();
  await expectAccessible(page);
  await shot(page, 'gruppe-raum-creator');
  await shot(noah, 'gruppe-raum-fan');

  // Der Creator schaltet stumm, der Fan sieht es und schaltet sich wieder ein.
  await page.getByRole('button', { name: 'Noah Frei stumm schalten' }).click();
  await noah.getByRole('button', { name: 'Mikrofon einschalten' }).click();
  await expect(page.getByRole('button', { name: 'Noah Frei stumm schalten' })).toBeVisible();
  await noah.getByRole('button', { name: 'Kamera ausschalten' }).click();
  await expect(page.getByLabel('Bild von Noah Frei')).toBeHidden();
  await noah.getByRole('button', { name: 'Kamera einschalten' }).click();
  await seesPicture(page, 'Bild von Noah Frei');
  // Nur er zeigt seinen Bildschirm, und nur wo der Browser das kann.
  await expect(noah.getByRole('button', { name: 'Bildschirm zeigen' })).toBeHidden();
  await page.getByRole('button', { name: 'Bildschirm zeigen' }).click();
  await seesPicture(noah, 'Bildschirm von Mira Vale');
  await expectAccessible(noah);
  await shot(noah, 'gruppe-bildschirm');
  await page.getByRole('button', { name: 'Bildschirm nicht mehr zeigen' }).click();
  await expect(noah.getByLabel('Bildschirm von Mira Vale')).toBeHidden();

  // Entfernte kommen nicht zurück, die anderen reden weiter.
  await page.getByRole('button', { name: 'Lea Baum entfernen' }).click();
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Entfernen', exact: true }).click();
  await expect(lea.getByRole('heading', { name: 'Du bist nicht mehr in dieser Runde' })).toBeVisible();
  await expect(page.getByLabel('Bild von Lea Baum')).toBeHidden();
  await enter(lea, id);
  await expect(lea.getByText('Du wurdest aus diesem Raum entfernt.')).toBeVisible();

  // Dieselbe Person in einem zweiten Fenster löst das erste ab.
  const second = await noah.context().newPage();
  await enter(second, id);
  await expect(noah.getByRole('heading', { name: 'Du bist in einem anderen Fenster dabei' })).toBeVisible();
  await seesPicture(second, 'Bild von Mira Vale');
  await second.getByRole('button', { name: 'Verlassen' }).click();
  await expect(second.getByRole('heading', { name: 'Du hast den Raum verlassen' })).toBeVisible();
  await expect(page.getByText('Noch ist niemand da.')).toBeVisible();

  // Eine Absage gibt allen das Geld zurück.
  await startsIn(id, 3000);
  await page.goto(`/studio/calls/gruppen/${id}`);
  await page.getByRole('button', { name: 'Session absagen' }).click();
  await expect(dialog.getByText('2 Personen haben schon bezahlt.')).toBeVisible();
  await dialog.getByLabel('Nachricht (freiwillig)').fill('Ich bin leider krank.');
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Session absagen' }).click();
  await expect(page.getByText('Du hast abgesagt.')).toBeVisible();
  await noah.goto('/calls');
  await expect(noah.getByRole('heading', { name: 'Vergangene Gruppen-Sessions' })).toBeVisible();
  await expectAccessible(noah);
  await noah.getByRole('link', { name: /Fragerunde/ }).click();
  await expect(noah.getByText('Ich bin leider krank.')).toBeVisible();
  await expect(noah.getByText('Mira Vale musste absagen.')).toBeVisible();
});
