import { expect, expectAccessible, expectFullScreen, openArea, shot, test } from './helpers';

/** Aufbau wie bei einer im Browser kopierten Seite: Karten, Profile nur als Zeichen, Links des Anbieters. */
const COPY = `<meta charset="utf-8"><div><h1>@mira</h1>
  <a href="https://www.instagram.com/mira"><svg><title>Instagram</title></svg></a>
  <a href="mailto:mira@example.com"><svg></svg></a>
  <a href="https://shop.example/platte"><img src="x"><p>Neue   Platte</p><p>Nur 300 Stück</p></a>
  <a href="https://youtu.be/dQw4w9WgXcQ"><p>Mein Video</p></a>
  <a href="https://shop.example/platte">Neue Platte</a>
  <a href="https://linktr.ee/register">Join mira on Linktree</a>
  <a href="javascript:alert(1)">Falle</a></div>`;

test('übernimmt die Links einer kopierten Seite', async ({ page }) => {
  await openArea(page);
  await page.goto('/studio/links');
  const open = page.getByRole('button', { name: 'Links von Linktree übernehmen' });
  const dialog = page.getByRole('dialog');
  const field = dialog.getByLabel('Kopierte Seite');
  const paste = (html: string, text: string) =>
    field.evaluate(
      (element, [html, text]) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData('text/html', html!);
        clipboardData.setData('text/plain', text!);
        element.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
        );
      },
      [html, text],
    );
  const saved = () =>
    page.waitForResponse(
      (r) => r.url().includes('/pages/links') && r.request().method() === 'PATCH' && r.ok(),
    );

  await expect(async () => {
    await open.click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expectFullScreen(dialog);
  await field.fill('nur Text');
  await expect(dialog.getByText('Darin stehen keine Links.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '99-umzug');
  await paste(COPY, 'mira');
  await expect(dialog.getByText('4 Links gefunden.')).toBeVisible();
  await expect(dialog.getByText('Falle')).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, '99-umzug-auswahl');
  await dialog.getByRole('checkbox', { name: /Mein Video/ }).uncheck();
  let done = saved();
  await dialog.getByRole('button', { name: '3 Links übernehmen' }).click();
  const { sections } = await (await done).json();
  expect(sections.map((s: { kind: string }) => s.kind)).toEqual([
    'header',
    'socials',
    'link',
    'offers',
    'posts',
  ]);
  expect(sections[1].content.items).toEqual([
    { network: 'instagram', url: 'https://www.instagram.com/mira' },
    { network: 'email', url: 'mailto:mira@example.com' },
  ]);
  expect(sections[2].content).toEqual({ title: 'Neue Platte', url: 'https://shop.example/platte' });

  // Eine Liste geht auch. Was schon da ist, bleibt von selbst weg.
  await open.click();
  await field.fill('Neue Platte: https://shop.example/platte\nTour\nhttps://tour.example/2027');
  await dialog.getByRole('button', { name: 'Links suchen' }).click();
  await expect(dialog.getByText('Steht schon auf deiner Seite')).toBeVisible();
  done = saved();
  await dialog.getByRole('button', { name: '1 Link übernehmen' }).click();
  await done;
  await expect(page.locator('.block').getByText('Tour', { exact: true })).toBeVisible();
  done = saved();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await done;
  await expect(page.locator('.block').getByText('Tour', { exact: true })).toHaveCount(0);
});
