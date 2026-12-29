import type { Page } from '@playwright/test';
import { blank } from '@aera/core/episodes';
import { defaults } from '@aera/core/ecosystem';
import {
  expect,
  test,
  openArea,
  signIn,
  newEmail,
  openFan,
  openCheckout,
  withStripe,
  send,
  publishPage,
  setUpPayouts,
  expectAccessible,
  shot,
} from './helpers';

test.use({ actionTimeout: 10000 });

async function workshop(page: Page) {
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
  return { handle, offer };
}

test('Eine Marke veröffentlicht ein Briefing und reserviert das ausgewählte Paket nach einer privaten Rückfrage', async ({
  page,
  browser,
}) => {
  test.setTimeout(180000);
  const { handle, offer } = await workshop(page);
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
    await brand.getByLabel('Gesamtbudget').fill('600,50');
    await brand.getByRole('combobox', { name: 'Laufzeit ab Auswahl' }).selectOption('2');
    await brand.getByLabel(/Branchenexklusivität/).check();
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
    await page.getByLabel('Mindestbudget').fill('350,50');
    await page.getByRole('combobox', { name: 'Währung' }).selectOption('CHF');
    await page.getByRole('button', { name: 'Suchen', exact: true }).click();
    await expect(page.getByRole('link', { name: title })).toBeVisible();
    await expectAccessible(page);
    await shot(page, 'marken', true);
    await page.getByRole('link', { name: title }).click();
    await expectAccessible(page);
    await page.getByRole('link', { name: /Jetzt bewerben/ }).click();
    await page.getByLabel('Deine Idee').fill('Ich filme drei einfache Wanderwege am See.');
    await page.getByLabel(/Ich akzeptiere die angezeigten Kampagnenbedingungen/).check();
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

test('Eine bezahlte Folge braucht beide Freigaben und ein Widerruf sperrt den Bericht', async ({
  browser,
  page,
}) => {
  test.setTimeout(180_000);
  const { handle, offer } = await workshop(page);
  const brand = await openFan(browser, page, '10.77.22.8');
  const manage = (actor: Page, body: object) => send(actor, 'POST', '/sponsoring/manage', body);
  try {
    await withStripe(brand.context());
    await signIn(brand, newEmail());
    await expect(brand).toHaveURL('/uebersicht');
    const { id: campaign } = await manage(brand, {
      action: 'save',
      prior: null,
      data: {
        brand: 'Studio Lago',
        title: 'Wandertage',
        field: 'video',
        brief: 'An die schönsten Aussichtspunkte am See',
        deliverables: 'Ein Kurzfilm',
        rights: 'Nur auf dem Kanal',
        budget: 35050,
        destination: 'https://lago.example/aktion',
        currency: 'CHF',
        deadline: new Date(Date.now() + 864000000).toISOString().slice(0, 10),
      },
    });
    await manage(brand, { action: 'publish', campaign, revision: 1, authorized: true });
    await manage(page, {
      action: 'apply',
      campaign,
      accept_terms: true,
      package_id: offer.id,
      amount: 25000,
      days: 5,
      package_title: 'Outdoor-Video',
      pitch: 'Gemeinsam wandern wir auf den Monte Brè.',
    });
    const api = '/v1/me/partnerships?campaign=' + campaign;
    const proposal = (await (await page.request.get(api)).json()).proposals[0].id;
    await manage(brand, { action: 'select', campaign, proposal, revision: 1 });
    await brand.goto('/anfragen/neu/' + handle + '/' + offer.id + '?waehrung=CHF');
    await expect(async () => {
      await brand.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
      await expect(brand.getByText('Gib deinen Namen an.')).toBeVisible({ timeout: 1000 });
    }).toPass();
    await brand.getByLabel('Dein Name').fill('Lara Baumann');
    await brand.getByLabel('Für wen?').fill('Studio Lago');
    const checkout = await openCheckout(brand, 'Weiter zur Zahlung');
    await checkout.getByLabel(/Die Arbeit an meiner Anfrage soll sofort beginnen/).check();
    await checkout.getByRole('button', { name: 'Weiter zur Zahlung' }).click();
    await checkout.getByRole('button', { name: /CHF\s*250 bezahlen/ }).click();
    await expect(checkout.getByRole('heading', { name: 'Anfrage gesendet' })).toBeVisible();
    await checkout.getByRole('button', { name: 'Schliessen' }).click();
    await expect(brand).toHaveURL('/anfragen');
    const detail = await (await brand.request.get(api + '&thread=' + proposal)).json();
    const request = detail.proposals[0].candidates[0].id;
    await manage(brand, { action: 'link', proposal, campaign, revision: 2, request });
    await send(page, 'POST', '/requests/' + request + '/accept', {});
    const episode = await send(page, 'POST', '/episodes/save', {
      publish: true,
      prior: null,
      content: {
        ...blank('travel'),
        title: 'Höhenweg',
        question: 'Wohin?',
        choices: ['See', 'Berg'],
        steps: [{ title: 'Los', image: null, note: '', seconds: 0, unit: '', link: '', amount: 0 }],
      },
    });
    const desk = '/kooperationen?kampagne=' + campaign + '&beitrag=' + proposal + '#dialog';
    await page.goto(desk);
    await page.getByLabel('Veröffentlichte Folge').selectOption(episode.id);
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Folge vorschlagen' }).click();
    await expect(page.getByLabel('Veröffentlichte Folge')).toHaveCount(0);
    await brand.goto(desk);
    const pdf = brand.getByRole('link', { name: 'Folgenbericht als PDF' });
    await expect(pdf).toHaveCount(0);
    brand.once('dialog', (d) => d.accept());
    await brand.getByRole('button', { name: 'Partnernennung freigeben' }).click();
    await expect(pdf).toBeVisible();
    await expectAccessible(brand);
    await shot(brand, 'folgenbericht', true);
    const url = await pdf.getAttribute('href');
    const report = await brand.request.get(url!);
    expect(report.headers()['content-type']).toContain('application/pdf');
    expect((await report.body()).subarray(0, 5).toString()).toBe('%PDF-');
    const read = async () =>
      (await (await page.request.get('/v1/episodes/read?handle=' + handle + '&id=' + episode.id)).json())
        .episode;
    expect((await read()).sponsor).toBe('Studio Lago');
    const counted = page.waitForResponse((r) => r.url().endsWith('/v1/episodes/credit'));
    await page.goto('http://' + handle + '.localhost:3100/serie/' + episode.id);
    const sponsor = page.getByRole('link', { name: /lago.example/ });
    await expect(sponsor).toHaveAttribute('href', 'https://lago.example/aktion');
    expect((await counted).status()).toBe(204);
    await page.context().route('https://lago.example/**', (r) => r.fulfill({ body: 'Test' }));
    const click = page.waitForResponse((r) => r.url().endsWith('/v1/episodes/credit'));
    const tab = page.waitForEvent('popup');
    await sponsor.click();
    await (await tab).close();
    expect((await click).status()).toBe(204);
    await brand.reload();
    await expect(brand.getByText(/Kosten je Klick/)).toBeVisible();
    brand.once('dialog', (d) => d.accept());
    await brand.getByRole('button', { name: 'Freigabe beenden' }).click();
    await expect(pdf).toHaveCount(0);
    expect((await brand.request.get(url!)).status()).toBe(404);
    expect((await read()).sponsor).toBeUndefined();
  } finally {
    await brand.context().close();
  }
});
