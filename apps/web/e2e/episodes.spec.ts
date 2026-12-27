import { expect, expectAccessible, fillAddress, newHandle, newEmail, signIn, test, send } from './helpers';
import { openShop } from './shop';

test('startet die Beauty-Vorlage mit Live Shopping und lässt die Seite im Entwurf', async ({ page }) => {
  test.setTimeout(90000);
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await page.goto('/start');
  await fillAddress(page, newHandle());
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.getByRole('radio', { name: 'Beauty', exact: true }).check();
  await page.getByLabel('Was möchtest du zuerst tun?').selectOption('stream');
  await page.getByRole('button', { name: 'Direkt zum Angebot' }).click();
  await expect(page.getByRole('heading', { name: 'Womit startest du?' })).toBeVisible();
  await page.getByRole('button', { name: /Überspringen|Später einrichten|Jetzt überspringen/ }).click();
  await expect(page.getByText('Deine Vorlage ist eingerichtet.')).toBeVisible();
  await expectAccessible(page);
});

test('sendet eine Mitgliedschaft an OBS und veröffentlicht eine interaktive Folge', async ({
  page,
  context,
}) => {
  test.setTimeout(150000);
  const { home, handle } = await openShop(page);
  await send(page, 'PATCH', '/creators/me/features/stream_tools', { enabled: true });
  await page.goto('/studio/serien');
  await page.getByRole('button', { name: /Kochen.*Rezepte/ }).click();
  await page.getByLabel('Titel', { exact: true }).fill('Zitronenrisotto');
  await page.getByRole('button', { name: '+ Zutat' }).click();
  await page.getByLabel('Zutat', { exact: true }).fill('Reis');
  await page.getByLabel('Menge', { exact: true }).fill('180');
  await page.getByLabel('Einheit', { exact: true }).fill('g');
  await page.getByRole('button', { name: 'Frage hinzufügen' }).click();
  await page.getByLabel('Frage', { exact: true }).fill('Welches Topping?');
  await page.getByLabel('Antwort 1').fill('Salbei');
  await page.getByLabel('Antwort 2').fill('Petersilie');
  await page.getByRole('checkbox', { name: /Backstage/ }).check();
  await page.getByRole('checkbox', { name: 'Auf meiner öffentlichen Seite zeigen' }).check();
  await page.getByRole('button', { name: 'Veröffentlichen', exact: true }).click();
  await page.getByRole('button', { name: 'Live-Regie starten' }).click();
  await page.getByLabel('Temporärer Rabatt').selectOption('20');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Einblenden', exact: true }).click();
  const obs = await context.newPage();
  await obs.setViewportSize({ width: 960, height: 260 });
  await obs.goto('/stream-shop/' + handle);
  await expect(obs.getByAltText('QR-Code')).toBeVisible({ timeout: 15000 });
  await expect(obs.getByText('Backstage')).toBeVisible();
  await expect(obs.getByText(/6[.,]40.*danach.*8/)).toBeVisible();
  const fan = await context.newPage();
  await fan.goto(home);
  await fan.getByRole('link', { name: /Zitronenrisotto/ }).click();
  await fan.getByLabel('Portionen').selectOption('4');
  await expect(fan.getByText('360 g')).toBeVisible();
  await fan.getByRole('checkbox', { name: 'Reis' }).check();
  await expect(fan.getByText('1 / 1')).toBeVisible();
  await expect(fan.getByRole('link', { name: /Backstage/ }).first()).toHaveAttribute(
    'href',
    /utm_source=ovateo-live/,
  );
  await expectAccessible(fan);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Regie beenden' }).click();
  await expect(obs.getByAltText('QR-Code')).toHaveCount(0, { timeout: 12000 });
  await fan.reload();
  await expect(fan.getByRole('link', { name: /Backstage/ })).toHaveAttribute(
    'href',
    /utm_source=ovateo-replay/,
  );
  await expect(fan.getByRole('checkbox', { name: 'Reis' })).toBeChecked();
});
