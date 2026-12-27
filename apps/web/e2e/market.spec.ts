import { defaults } from '@aera/core/ecosystem';
import {
  expect,
  test,
  openArea,
  signIn,
  newEmail,
  openFan,
  send,
  publishPage,
  setUpPayouts,
  expectAccessible,
  shot,
} from './helpers';

test.use({ actionTimeout: 10000 });

test('Eine Marke veröffentlicht ein Briefing und reserviert das ausgewählte Paket nach einer privaten Rückfrage', async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  const handle = await openArea(page);
  await publishPage(page);
  await setUpPayouts(page);
  await send(page, 'PATCH', '/creators/me/features/inbox', { enabled: true });
  const offer = await send(page, 'POST', '/request-types', {
    kind: 'video',
    title: 'Outdoor-Video',
    delivery_days: 5,
    fields: [{ id: 'wer', label: 'Für wen?', type: 'short', required: true }],
    prices: [{ currency: 'CHF', amount_minor: 25000 }],
    published: true,
  });
  await send(page, 'PUT', '/ecosystem/setup', {
    ...defaults,
    listed: true,
    package_ids: [offer.id],
    pitch: 'Mit der Kamera in den Alpen',
  });
  const brand = await openFan(browser, page, '10.77.22.4');
  brand.setDefaultTimeout(10000);
  const title = 'Wanderwochen ' + handle;
  try {
    await signIn(brand, newEmail());
    await expect(brand).toHaveURL('/uebersicht');
    await brand.goto('/kooperationen');
    await brand.getByRole('link', { name: /Kampagne erstellen/ }).click();
    await brand.getByLabel('Markenname').fill('Studio Lago');
    await brand.getByRole('combobox', { name: 'Branche' }).selectOption('video');
    await brand.getByLabel('Kampagnentitel').fill(title);
    await brand.getByLabel('Ziel und Zielgruppe').fill('Wir suchen begeisterte Wanderer aus der Region.');
    await brand.getByLabel('Inhalte und Termine').fill('Ein Kurzvideo im Frühling');
    await brand.getByLabel('Nutzungsrechte').fill('Organisch auf dem Creator-Kanal');
    await brand.getByLabel('Gesamtbudget').fill('350,50');
    await brand
      .getByLabel(/Bewerbungsfrist/)
      .fill(new Date(Date.now() + 864000000).toISOString().slice(0, 10));
    await expectAccessible(brand);
    await brand.getByRole('button', { name: /Entwurf speichern/ }).click();
    await brand.getByLabel(/Ich darf diese Marke vertreten/).check();
    await brand.getByRole('button', { name: 'Kampagne veröffentlichen' }).click();
    await expect(brand.getByText('Offen', { exact: true })).toBeVisible();
    const path = brand.url();
    await page.goto('/sponsoring');
    await page.getByRole('link', { name: 'Marktplatz', exact: true }).click();
    await expect(page).toHaveURL(/sponsoring.localhost:3100\/kampagnen/);
    await page.getByRole('searchbox').fill(handle);
    await page.getByLabel('Verfügbar ab').fill('350,50');
    await page.getByRole('combobox', { name: 'Währung' }).selectOption('CHF');
    await page.getByRole('button', { name: 'Suchen', exact: true }).click();
    await expect(page.getByRole('link', { name: title })).toBeVisible();
    await expectAccessible(page);
    await shot(page, 'marken', true);
    await page.getByRole('link', { name: title }).click();
    await expectAccessible(page);
    await page.getByRole('link', { name: /Jetzt bewerben/ }).click();
    await page.getByLabel('Deine Idee').fill('Ich filme drei einfache Wanderwege am See.');
    await page.getByRole('button', { name: /Bewerbung senden/ }).click();
    await expect(page.getByText('Eingereicht', { exact: true })).toBeVisible();
    await brand.goto(path);
    await brand.getByRole('button', { name: 'In die engere Auswahl' }).click();
    await brand.getByRole('link', { name: /Rückfragen/ }).click();
    await brand.getByLabel('Private Nachricht').fill('Hast du auch Aufnahmen vom Monte Brè?');
    await brand.getByRole('button', { name: 'Nachricht senden' }).click();
    await expect(brand.getByText('Hast du auch Aufnahmen vom Monte Brè?')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Hast du auch Aufnahmen vom Monte Brè?')).toBeVisible();
    await page.getByRole('button', { name: 'Als gelesen markieren' }).click();
    await expect(page.getByRole('button', { name: 'Als gelesen markieren' })).toHaveCount(0);
    await expectAccessible(page);
    brand.once('dialog', (d) => d.accept());
    await brand.getByRole('button', { name: 'Auswählen', exact: true }).click();
    await expect(brand.getByText(/CHF\s*100\.50/)).toBeVisible();
    await expect(brand.getByRole('link', { name: /Zum Briefing und zur Kasse/ })).toHaveAttribute(
      'href',
      new RegExp(offer.id + '\\?waehrung=CHF'),
    );
    await expectAccessible(brand);
    await shot(brand, 'marke-auswahl', true);
    await page.goto('/kooperationen?tab=creator');
    await expect(page.getByText('Ausgewählt', { exact: true })).toBeVisible();
    const updated = page.getByRole('link', { name: new RegExp(title) });
    await expect(updated).toContainText('Neu');
    await updated.click();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Zurückziehen' }).click();
    await expect(page.getByText('Zurückgezogen', { exact: true })).toBeVisible();
    await brand.reload();
    await expect(brand.getByText('Zurückgezogen', { exact: true }).last()).toBeVisible();
    brand.once('dialog', (d) => d.accept());
    await brand.getByRole('button', { name: 'Bewerbungsphase beenden' }).click();
    await expect(brand.getByRole('button', { name: 'Kampagne archivieren' })).toBeVisible();
  } finally {
    await brand.context().close();
  }
});
