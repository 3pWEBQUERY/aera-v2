import {
  expect,
  isolateRequests,
  newEmail,
  openArea,
  openSection,
  publishPage,
  signIn,
  test,
} from './helpers';

test('Passkey öffnet vorhandene Nachrichten nach Verlust des lokalen Browserspeichers ohne zweite Freigabe', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const creator = await browser.newPage({ baseURL });
  await isolateRequests(creator.context(), baseURL);
  const handle = await openArea(creator);
  await publishPage(creator);
  await creator.goto('/studio/postfach');
  await creator.getByRole('button', { name: 'Einschalten' }).click();
  await expect(creator.getByText('Dieser Browser ist verbunden')).toBeVisible();
  const client = await page.context().newCDPSession(page);
  await client.send('WebAuthn.enable');
  await client.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      ctap2Version: 'ctap2_1',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
      hasPrf: true,
    },
  });
  const writes: string[] = [];
  const leaked: string[] = [];
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (req.method() !== 'GET' && path.startsWith('/v1/inbox/')) writes.push(path);
    if (path.includes('passkey') && /"prf"|"results"|"d":/.test(req.postData() ?? '')) leaked.push(path);
  });
  await signIn(page, newEmail());
  await expect(page).toHaveURL('/uebersicht');
  await page.goto('/nachricht/' + handle);
  await page.getByLabel('Dein Name').fill('Test Mitglied');
  const message = 'Eine schon vorhandene Nachricht';
  await page.getByLabel('Nachricht', { exact: true }).fill(message);
  await page.getByRole('button', { name: 'Folgen und senden' }).click();
  await expect(page.getByRole('log')).toContainText(message);
  const chat = page.url();
  await openSection(page, 'Zweiter Faktor');
  await page.getByRole('button', { name: 'Passkey hinzufügen' }).click();
  await expect(page.getByText('Dein Konto ist mit einem zweiten Faktor geschützt.')).toBeVisible();
  async function login(clear: boolean) {
    await page.getByRole('button', { name: 'Abmelden', exact: true }).first().click();
    await expect(page).toHaveURL('/anmelden');
    if (clear)
      await client.send('Storage.clearDataForOrigin', {
        origin: new URL(page.url()).origin,
        storageTypes: 'indexeddb',
      });
    await page.getByRole('button', { name: 'Mit Passkey anmelden' }).click();
    await expect(page).toHaveURL('/uebersicht', { timeout: 15000 });
  }
  await login(false);
  expect(writes).toContain('/v1/inbox/passkey');
  await openSection(page, 'Profil');
  writes.length = 0;
  await login(true);
  await page.goto(chat);
  await expect(page.getByRole('log')).toContainText(message);
  await expect(page.locator('.inbox-sync code')).toHaveCount(0);
  expect(writes).not.toContain('/v1/inbox/sync');
  expect(writes).not.toContain('/v1/inbox/setup');
  expect(leaked).toEqual([]);
  await creator.close();
});
