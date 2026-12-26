import { expect, expectAccessible, expectFullScreen, openDialog, send, shot, test } from './helpers';
import { openShop, visitor } from './shop';

test('gestaltet das Menü unabhängig vom Seiteninhalt und nutzt es auch auf Unterseiten', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(120_000);
  const { home, slug } = await openShop(page);
  await send(page, 'PATCH', '/creators/me/theme', { layout: isMobile ? 'split' : 'banner' });
  await page.goto('/seite');
  const open = () => openDialog(page, 'Menü bearbeiten');
  const editor = await open();
  await expectFullScreen(editor);
  const list = editor.getByRole('list', { name: 'Menüpunkte' });
  const items = list.getByRole('listitem');
  await shot(page, 'menu');
  await expectAccessible(page);
  await editor.getByRole('button', { name: 'Beiträge entfernen' }).click();
  await editor.getByRole('button', { name: 'Beiträge', exact: true }).click();
  await editor.getByRole('textbox', { name: /Beiträge/ }).fill('Journal');
  if (isMobile) {
    await editor.getByRole('button', { name: 'Journal nach oben' }).click();
    await editor.getByRole('button', { name: 'Start nach unten' }).click();
  } else {
    await items.first().locator('[title="Im Menü verschieben"]').dragTo(items.nth(1));
  }
  await expect(items.first().getByRole('textbox')).not.toHaveAttribute('placeholder', 'Start');
  await editor.getByRole('button', { name: 'Link hinzufügen' }).click();
  await editor.getByRole('textbox', { name: 'Linktitel' }).fill('Meine Musik');
  const url = editor.getByRole('textbox', { name: 'Webadresse' });
  await url.fill('javascript:void(0)');
  const save = editor.getByRole('button', { name: 'Speichern', exact: true });
  await save.click();
  await expect(editor.getByRole('alert')).toContainText('gültige Webadresse');
  await url.fill('https://example.org/musik');
  await shot(page, 'menu-link');
  await save.click();
  await expect(editor).toBeHidden();
  await page.reload();
  await expect(page.locator('.cp-tabs a')).toContainText(['Journal', 'Meine Musik']);
  const fan = await visitor(page);
  try {
    const site = fan.page;
    await site.goto(home);
    const tabs = site.locator('.cp-tabs');
    await expect(tabs.getByRole('link', { name: 'Meine Musik' })).toHaveAttribute(
      'href',
      'https://example.org/musik',
    );
    await expect(tabs.getByRole('link', { name: 'Journal' })).toHaveAttribute('href', '#abschnitt-posts');
    await expect(site.locator('#abschnitt-posts h2')).toHaveText('Beiträge');
    const titles = await tabs.locator('a').allTextContents();
    await site.goto(home + '/beitrag/' + slug);
    await expect(tabs.locator('a')).toHaveText(titles);
    await tabs.getByRole('link', { name: 'Journal' }).click();
    await expect(site).toHaveURL(home + '/#abschnitt-posts');
    await open();
    await editor.getByRole('checkbox', { name: 'Menü ausblenden' }).check();
    await save.click();
    await expect(editor).toBeHidden();
    await site.reload();
    await expect(tabs).toHaveCount(0);
    await expect(site.locator('#abschnitt-posts')).toBeVisible();
    await open();
    await expect(editor.getByRole('textbox', { name: 'Linktitel' })).toHaveValue('Meine Musik');
    await editor.getByRole('button', { name: 'Standard wiederherstellen' }).click();
    await save.click();
    await expect(editor).toBeHidden();
    await site.reload();
    await expect(tabs).toHaveCount(isMobile ? 0 : 1);
    await expect(site.getByRole('link', { name: 'Meine Musik' })).toHaveCount(0);
  } finally {
    await fan.context.close();
  }
});
