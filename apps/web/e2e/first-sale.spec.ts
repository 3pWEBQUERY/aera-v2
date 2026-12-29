import {
  clickUntil,
  expect,
  expectAccessible,
  openArea,
  payingFan,
  publishPage,
  send,
  test,
} from './helpers';

test('führt von einer Gratisseite über Fansicht und Link zur ersten bestätigten Zahlung', async ({
  page,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const handle = await openArea(page);
  const guide = page.getByRole('region', { name: 'Dein erster Verkauf' });
  const dialog = page.getByRole('dialog');
  await expect(guide).toHaveCount(0);
  await publishPage(page);
  await send(page, 'PATCH', '/creators/me/features/memberships', { enabled: false });
  await send(page, 'PATCH', '/creators/me/features/tips', { enabled: false });
  await page.goto('/studio');
  await expect(guide.getByRole('button', { name: 'Angebot erstellen' })).toBeVisible();
  await clickUntil(guide.getByRole('button', { name: 'Verkaufstipps ausblenden' }), () =>
    expect(guide).toBeHidden({ timeout: 1000 }),
  );
  await page.reload();
  await page.getByRole('button', { name: 'Verkaufstipps einblenden' }).click();
  await guide.getByRole('button', { name: 'Angebot erstellen' }).click();
  await expect(dialog.getByRole('button', { name: /^Produkt/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Stufe/ })).toBeVisible();
  await dialog.getByRole('button', { name: /Trinkgeld/ }).click();
  await expect(guide.getByRole('link', { name: 'Fansicht prüfen' })).toHaveCount(0);
  await guide.getByRole('button', { name: 'Auszahlung einrichten' }).click();
  await dialog.getByRole('button', { name: 'Weiter zu Stripe' }).click();
  await expect(page.getByText('Deine Auszahlung ist bestätigt')).toBeVisible();
  await dialog.getByRole('button', { name: 'Schliessen' }).click();
  await expect(dialog).toBeHidden();

  // Erst der erfolgreiche Wechsel in die Fansicht schaltet den Link frei.
  await expect(guide.getByRole('button', { name: 'Seitenlink teilen' })).toHaveCount(0);
  await guide.getByRole('link', { name: 'Fansicht prüfen' }).click();
  await expect(page).toHaveURL('/seite/ansicht?verkauf=1');
  await expect(page.getByRole('heading', { name: 'Mira Vale', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'Studio', exact: true }).click();
  const share = guide.getByRole('button', { name: 'Seitenlink teilen' });
  await expect(share).toBeVisible();
  await expectAccessible(page);
  // Ein abgebrochener Freigabedialog ist kein Erfolg. Ohne Freigabefunktion wird die echte URL kopiert.
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async () => {
        throw new DOMException('Abgebrochen', 'AbortError');
      },
    });
  });
  await share.click();
  await expect(guide).toContainText('Teile den Link');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (url: string) => {
          document.body.dataset.copied = url;
        },
      },
    });
  });
  await share.click();
  await expect(page.locator('body')).toHaveAttribute(
    'data-copied',
    `http://${handle}.localhost:${new URL(baseURL!).port}`,
  );
  await expect(guide).toContainText('Deine erste bestätigte Zahlung erscheint hier');
  await page.reload();
  await expect(guide).toContainText('Deine erste bestätigte Zahlung erscheint hier');

  await send(page, 'PATCH', '/creators/me/features/memberships', { enabled: true });
  await payingFan(handle, 'Nora', { months: 0 });
  await page.reload();
  await expect(guide).toContainText('Dein erster Verkauf ist bestätigt');
  await expect(guide.getByRole('link', { name: 'Einnahmen ansehen' })).toHaveAttribute(
    'href',
    '/studio/einnahmen',
  );
});
