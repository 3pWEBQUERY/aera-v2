import {
  clickUntil,
  expect,
  expectAccessible,
  expectFullScreen,
  newEmail,
  openCheckout,
  openVisitor,
  send,
  shot,
  test,
} from './helpers';
import { openShop, visitor } from './shop';

test('sammelt für ein Ziel, auf der Seite und im Stream', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  const watch = (tab: typeof page) => {
    tab.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
    tab.on('pageerror', (e) => problems.push(e.message));
  };
  const shop = await openShop(page);
  await send(page, 'PATCH', '/creators/me/features/stream_tools', { enabled: true });
  await send(page, 'PATCH', '/creators/me/features/tips', { enabled: false });
  watch(page);
  await page.goto('/studio/ziel');
  const dialog = page.getByRole('dialog');
  await clickUntil(page.getByRole('button', { name: 'Neues Ziel' }), () =>
    expect(dialog).toBeVisible({ timeout: 1000 }),
  );
  await expectFullScreen(dialog);
  await dialog.getByLabel('Zielbetrag').fill('5');
  await dialog.getByLabel('Letzter Tag (freiwillig)').fill('2020-01-01');
  await dialog.getByRole('button', { name: 'Ziel starten' }).click();
  await expect(dialog.getByText('Schreib, wofür du sammelst.')).toBeVisible();
  await expect(dialog.getByLabel('Wofür sammelst du?')).toBeFocused();
  await expect(dialog.getByText('Gib einen Betrag zwischen 10')).toBeVisible();
  await expect(dialog.getByText('nicht in der Vergangenheit')).toBeVisible();
  await dialog.getByLabel('Wofür sammelst du?').fill('Neues Mikrofon');
  await dialog.getByLabel('Beschreibung (freiwillig)').fill('Damit die Aufnahmen auch leise gut klingen.');
  await dialog.getByLabel('Zielbetrag').fill('40');
  const day = new Date(Date.now() + 20 * 24 * 3600_000).toISOString().slice(0, 10);
  await dialog.getByLabel('Letzter Tag (freiwillig)').fill(day);
  await dialog.getByRole('button', { name: 'Alle Einnahmen' }).click();
  await expect(dialog.getByText('Alle sehen damit, wie viel du einnimmst.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '120-ziel-neu');
  await dialog.getByRole('button', { name: 'Ziel starten' }).click();
  await expect(dialog).toBeHidden();
  const bar = page.getByRole('progressbar');
  await expect(bar).toHaveAttribute('aria-valuenow', '0');
  // Ohne Trinkgeld fehlte Fans der Knopf.
  await page.getByRole('button', { name: 'Trinkgeld einschalten' }).click();
  await expect(page.getByText('Trinkgeld ist ausgeschaltet.')).toBeHidden();

  // Das Overlay zeigt dasselbe Ziel.
  await page.goto('/studio/stream-alerts');
  await clickUntil(page.getByRole('button', { name: 'Overlay anlegen' }), () =>
    expect(page.getByRole('button', { name: 'Finanzierungsziel', exact: true })).toBeVisible({
      timeout: 1000,
    }),
  );
  await page.getByRole('button', { name: 'Finanzierungsziel', exact: true }).click();
  const overlayUrl = await dialog.getByLabel('Link', { exact: true }).inputValue();
  await dialog.getByRole('button', { name: 'Fertig' }).click();
  await page.getByRole('button', { name: 'Finanzierungsziel gestalten' }).click();
  await expect(dialog.getByLabel('Anzahl Plätze')).toHaveCount(0);
  await expect(dialog.locator('.overlay-card')).toContainText('65 %');
  await expectAccessible(page);
  await shot(page, '121-ziel-overlay-gestalten');
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  const overlay = await openVisitor(browser, baseURL);
  watch(overlay);
  await overlay.addInitScript('window.obsstudio = {}');
  await overlay.setViewportSize({ width: 400, height: 600 });
  await overlay.goto(overlayUrl);
  await expect(overlay.getByText('0 %')).toBeVisible();

  // Ein Fan gibt Trinkgeld, danach steht der neue Stand da.
  const fan = await visitor(page);
  await fan.page.goto(shop.home);
  const goal = fan.page.locator('.goal');
  await expect(goal).toContainText('Neues Mikrofon');
  await expect(fan.page.locator('.goal-sum')).toHaveText(/CHF\s0 von CHF\s400 %/);
  const tip = await openCheckout(fan.page, 'Ziel unterstützen');
  await tip.getByRole('button', { name: 'CHF 10', exact: true }).click();
  await tip.getByLabel('E-Mail').fill(newEmail());
  await tip.getByLabel('Ich bin mindestens 16 Jahre alt.').check();
  await tip.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
  await tip.getByRole('button', { name: 'CHF 10 bezahlen' }).click();
  await expect(tip.getByRole('heading', { name: 'Danke!' })).toBeVisible({ timeout: 5000 });
  await tip.getByRole('button', { name: 'Schliessen' }).click();
  await expect(fan.page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
  await expect(fan.page.getByText(/^1 Person dabei · läuft bis/)).toBeVisible();
  await expectAccessible(fan.page);
  await shot(fan.page, '122-ziel-seite', true);
  await expect(overlay.getByText('25 %')).toBeVisible({ timeout: 15_000 });
  await expect(overlay.getByText('CHF 10 von CHF 40')).toBeVisible();
  await expectAccessible(overlay);
  await shot(overlay, '123-ziel-overlay');

  // Im breiten Titelbild gibt es einen Reiter dafür; die Farbe der Seite trägt auch der Balken.
  await send(page, 'PATCH', '/creators/me/theme', { layout: 'banner', accent_color: '#8a2f5d' });
  await fan.page.reload();
  await expect(fan.page.getByRole('link', { name: 'Finanzierungsziel' })).toBeVisible();
  await expectAccessible(fan.page);
  await shot(fan.page, '124-ziel-banner', true);

  await page.goto('/studio/ziel');
  await expect(bar).toHaveAttribute('aria-valuenow', '25');
  await expectAccessible(page);
  await shot(page, '125-ziel-studio', true);
  const past = page.getByRole('region', { name: 'Frühere Ziele' });
  await clickUntil(page.getByRole('button', { name: 'Neues Mikrofon beenden' }), () =>
    expect(past).toBeVisible({ timeout: 1000 }),
  );
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(past).toBeHidden();
  await page.getByRole('button', { name: 'Neues Mikrofon beenden' }).click();
  await expect(past).toContainText('CHF 10 von CHF 40');
  await expectAccessible(page);
  await fan.page.reload();
  await expect(fan.page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(fan.page.locator('.goal')).toHaveCount(0);
  await expect(overlay.locator('.overlay-card')).toHaveCount(0, { timeout: 15_000 });

  await page.getByRole('button', { name: 'Neues Mikrofon löschen' }).click();
  await dialog.getByRole('button', { name: 'Ziel löschen' }).click();
  await expect(past).toBeHidden();
  await expect(page.getByText('Gerade läuft kein Ziel.')).toBeVisible();
  expect(problems).toEqual([]);
});
