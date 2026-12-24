import { readFileSync } from 'node:fs';
import {
  clickUntil,
  expect,
  expectAccessible,
  newEmail,
  openArea,
  openVisitor,
  PHOTO,
  publishPage,
  send,
  shot,
  signIn,
  test,
} from './helpers';

test('zeichnet Downloads und findet die Person zum Code', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const handle = await openArea(page);
  await publishPage(page);
  await page.goto('/studio/einstellungen');
  const allow = page.getByRole('switch', { name: /^Persönliches Wasserzeichen/ });
  await clickUntil(allow, () => expect(allow).toBeChecked({ timeout: 1000 }));
  await expect(page.getByText('Neue Downloads tragen ein Wasserzeichen')).toBeVisible();

  const dialog = page.getByRole('dialog');
  await page.goto('/studio');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await page.getByRole('button', { name: /^Beitrag Text, Bilder/ }).click();
  await dialog.getByRole('textbox', { name: 'Titel' }).fill('Druck');
  await dialog.getByTestId('post-file-file').setInputFiles(PHOTO);
  await dialog.getByLabel('Titel von mira.jpg').fill('Plakat');
  await dialog.getByText('Follower, kostenlos').click();
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  const fan = await openVisitor(browser, baseURL);
  await signIn(fan, newEmail());
  await expect(fan).toHaveURL('/uebersicht');
  await send(fan, 'PATCH', '/me', { display_name: 'Lea Sommer' });
  await send(fan, 'POST', `/creators/${handle}/follow`, { email_opt_in: false });
  await fan.goto(`/c/${handle}/beitrag/druck`);
  const download = fan.waitForEvent('download');
  await fan.getByRole('button', { name: 'Herunterladen Plakat' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Plakat.jpg');
  const copy = readFileSync(await file.path());
  expect(copy.equals(readFileSync(PHOTO))).toBe(false);
  const [, code] = /Lea Sommer.*?([0-9A-Z]{4}-[0-9A-Z]{4})/.exec(copy.toString('latin1'))!;

  await page.goto('/studio/einstellungen');
  const field = page.getByLabel('Code aus einer Datei');
  await field.fill('ABCD-0000');
  await page.getByRole('button', { name: 'Nachsehen' }).click();
  await expect(page.getByText(/Diesen Code gibt es bei dir nicht/)).toBeVisible();
  await field.fill(code!.toLowerCase());
  await page.getByRole('button', { name: 'Nachsehen' }).click();
  await expect(page.getByText(/^Lea Sommer hat «mira.jpg» am .* geladen\.$/)).toBeVisible();
  await expectAccessible(page);
  await shot(page, '127-wasserzeichen', true);
});
