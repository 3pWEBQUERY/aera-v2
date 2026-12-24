import { expect, expectAccessible, openFan, send, shot, test } from './helpers';
import { openShop, visitor } from './shop';

test('bringt den Beitrag eines Gasts auf die Seite, mit Rückgabe und Namen', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const mira = await openShop(page);
  const other = await openFan(browser, page, '10.9.0.9');
  const jon = await openShop(other);
  await send(other, 'PATCH', '/creators/me', { name: 'Jon Gast' });
  await send(other, 'POST', '/posts', {
    type: 'text',
    title: 'Licht am Abend',
    blocks: [{ kind: 'paragraph', content: { text: 'So stelle ich die Lampe.' } }],
    access: [{ kind: 'public' }],
  });

  await page.goto('/studio/kooperationen');
  const dialog = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: 'Gast einladen' }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  const invite = dialog.getByRole('button', { name: 'Einladung senden' });
  await dialog.getByLabel('Wen lädst du ein?').fill(mira.handle);
  await invite.click();
  await expect(dialog.getByText('Gib eine Zahl von 0 bis 90 ein.')).toBeVisible();
  await dialog.getByLabel('Anteil des Gasts in Prozent').fill('30');
  await invite.click();
  await expect(dialog.getByText('Das ist deine eigene Seite.')).toBeVisible();
  await dialog.getByLabel('Wen lädst du ein?').fill(jon.home);
  await dialog.getByLabel('Thema (freiwillig)').fill('Licht zu Hause');
  await expectAccessible(page);
  await shot(page, '185-gast-einladen');
  await invite.click();
  await expect(dialog).toBeHidden();
  const guests = page.getByRole('region', { name: 'Gast-Beiträge' });
  await expect(guests.getByText('Wartet auf den Beitrag')).toBeVisible();

  const sheet = other.getByRole('dialog');
  const submit = async () => {
    await other.goto('/studio/kooperationen');
    await expect(async () => {
      await other.getByRole('button', { name: /^Einreichen/ }).click({ timeout: 1000 });
      await expect(sheet).toBeVisible({ timeout: 1000 });
    }).toPass();
    await sheet.getByLabel('Welchen Beitrag?').selectOption({ label: 'Licht am Abend' });
  };
  await submit();
  await expect(sheet.getByText('Thema: Licht zu Hause')).toBeVisible();
  await expect(sheet.getByText('Du bekommst 30 % von jedem Einzelkauf')).toBeVisible();
  await expectAccessible(other);
  await shot(other, '186-gast-beitrag-einreichen');
  await sheet.getByRole('button', { name: 'Einreichen' }).click();
  await expect(other.getByText('Eingereicht, noch nicht veröffentlicht')).toBeVisible();

  await page.reload();
  await expect(async () => {
    await page.getByRole('button', { name: /^Zurückgeben/ }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await dialog.getByLabel('Was fehlt noch?').fill('Schreib noch etwas zur Kerze.');
  await dialog.getByRole('button', { name: 'Zurückgeben' }).click();
  await expect(guests.getByText('Zurückgegeben, wartet auf eine neue Fassung')).toBeVisible();

  await submit();
  await expect(sheet.getByText('Hinweis: Schreib noch etwas zur Kerze.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Einreichen' }).click();
  await expect(other.getByText('Eingereicht, noch nicht veröffentlicht')).toBeVisible();

  await page.reload();
  await expect(guests.getByText('Eingereicht. Der Entwurf liegt bei deinen Beiträgen.')).toBeVisible();
  await expectAccessible(page);
  await shot(page, '187-gast-beitraege', true);
  await expect(async () => {
    await page.getByRole('button', { name: /^Entwurf öffnen/ }).click({ timeout: 1000 });
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(dialog.getByText('Gastbeitrag von Jon Gast.')).toBeVisible();
  await expect(dialog.getByText('So stelle ich die Lampe.')).toBeVisible();
  await shot(page, '188-gast-beitrag-entwurf');
  await dialog.getByRole('button', { name: 'Veröffentlichen' }).click();
  await expect(dialog).toBeHidden();

  const fan = await visitor(page);
  await fan.page.goto(`/c/${mira.handle}/beitrag/licht-am-abend`);
  await expect(fan.page.getByText('Gastbeitrag von')).toBeVisible();
  await expect(fan.page.getByRole('link', { name: 'Jon Gast' })).toHaveAttribute(
    'href',
    new RegExp(jon.handle),
  );
  await expectAccessible(fan.page);
  await shot(fan.page, '189-gast-beitrag');
  await fan.page.goto(`/c/${mira.handle}`);
  await expect(fan.page.getByText('Gastbeitrag von Jon Gast').first()).toBeVisible();

  await other.reload();
  await expect(other.getByRole('link', { name: /^Ansehen/ })).toBeVisible();
});
