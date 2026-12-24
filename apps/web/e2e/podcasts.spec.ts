import {
  clickUntil,
  expect,
  expectAccessible,
  newEmail,
  openArea,
  openVisitor,
  publishPage,
  send,
  shot,
  signIn,
  sound,
  test,
} from './helpers';

test('bringt einen Creator in die Podcast-App', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/studio/einstellungen');
  const allow = page.getByRole('switch', { name: /^Podcast-Apps erlauben/ });
  await clickUntil(allow, () => expect(allow).toBeChecked({ timeout: 1000 }));
  await expect(page.getByText('Fans können dich jetzt in ihrer Podcast-App hören')).toBeVisible();
  await expectAccessible(page);

  const dialog = page.getByRole('dialog');
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByRole('textbox', { name: 'Titel' }).fill('Folge 1');
  await dialog.getByTestId('post-audio-file').setInputFiles(sound('folge.wav', 3));
  await expect(dialog.getByText(/0:03 · /)).toBeVisible();
  await dialog.getByText('Follower, kostenlos').click();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  const fan = await openVisitor(browser, baseURL);
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await fan.goto('/bibliothek/podcasts');
  await expect(fan.getByText('Noch keine Podcasts')).toBeVisible();
  await send(fan, 'POST', `/creators/${handle}/follow`, { email_opt_in: false });
  await fan.goto(`/c/${handle}/beitrag/folge-1`);
  await fan.getByRole('link', { name: 'In deiner Podcast-App hören' }).click();
  const link = fan.getByLabel('Dein persönlicher Link');
  await clickUntil(fan.getByRole('button', { name: 'Link für Mira Vale erstellen' }), () =>
    expect(link).toBeVisible({ timeout: 1000 }),
  );
  await fan.getByText('So geht es in Apple Podcasts').click();
  await expectAccessible(fan);
  await shot(fan, '125-podcasts', true);

  // Die Podcast-App kennt nur die Adresse, kein Konto.
  const app = (await browser.newContext()).request;
  const url = await link.inputValue();
  const feed = await app.get(url);
  expect(feed.headers()['content-type']).toContain('application/rss+xml');
  const xml = await feed.text();
  expect(xml).toContain('<title>Folge 1</title>');
  const viewer = await fan.context().newPage();
  const cover = await viewer.goto(/<itunes:image href="([^"]+)"/.exec(xml)![1]!);
  expect(cover!.headers()['content-type']).toBe('image/png');
  await shot(viewer, '126-podcastbild');
  const [, file, size] = /<enclosure url="([^"]+)" length="(\d+)"/.exec(xml)!;
  const head = await app.head(file!);
  expect(head.headers()['content-length']).toBe(size);
  const part = await app.get(file!, { headers: { range: 'bytes=0-3' } });
  expect(part.status()).toBe(206);
  expect((await part.body()).toString()).toBe('RIFF');

  await fan.getByRole('button', { name: 'Neuen Link erstellen' }).click();
  await fan.getByRole('button', { name: 'Ja, ersetzen' }).click();
  await expect(fan.getByText('Neuer Link erstellt.')).toBeVisible();
  await expect(link).not.toHaveValue(url);
  expect((await app.get(url)).status()).toBe(404);
});
