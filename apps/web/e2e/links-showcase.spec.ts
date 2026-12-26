import { join } from 'node:path';
import {
  expect,
  expectAccessible,
  openArea,
  openVisitor,
  PHOTO,
  send,
  publishPage,
  shot,
  test,
} from './helpers';

test('gestaltet Highlights, Sammlungen, Stimmen und Vergleiche für die Link-Seite', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const handle = await openArea(page);
  await publishPage(page);
  const post = await send(page, 'POST', '/posts', {
    type: 'text',
    title: 'Hinter den Kulissen',
    blocks: [{ kind: 'paragraph', content: { text: 'Vor der Tour im Studio.' } }],
    access: [{ kind: 'public' }],
  });
  await send(page, 'POST', `/posts/${post.id}/publish`, {});
  await page.goto('/studio/links');
  const dialog = page.getByRole('dialog');
  const editor = page.locator('.block-body');
  const add = async (name: string) => {
    await page.getByRole('button', { name: 'Baustein hinzufügen' }).click();
    await dialog.getByRole('searchbox', { name: 'Bausteine suchen' }).fill(name);
    await dialog.locator('.add-blocks button').click();
    await expect(dialog).toBeHidden();
  };
  await add('Highlight');
  await editor.getByLabel('Titel', { exact: true }).fill('Wintertour');
  await editor.getByLabel('Adresse', { exact: true }).fill('tour.example/start');
  await editor.getByLabel('Buttontext').fill('Tickets sichern');
  await editor.getByTestId('link-image').setInputFiles(PHOTO);
  await expect(editor.getByRole('img', { name: 'Bild', exact: true })).toBeVisible();
  await add('Sammlung');
  await editor.getByLabel('Titel', { exact: true }).fill('Unterwegs');
  await editor.getByLabel('Linktitel').fill('Zürich');
  await editor.getByLabel('Adresse', { exact: true }).fill('tour.example/zuerich');
  await editor.getByRole('button', { name: 'Link hinzufügen' }).click();
  await editor.getByLabel('Linktitel').last().fill('Berlin');
  await editor.getByLabel('Adresse', { exact: true }).last().fill('tour.example/berlin');
  await add('Stimmen');
  await editor.getByLabel('Zitat', { exact: true }).fill('Was für ein Abend!');
  await editor.getByLabel('Name oder Quelle').fill('Lina');
  await editor.getByRole('button', { name: 'Zitat hinzufügen' }).click();
  await editor.getByLabel('Zitat', { exact: true }).last().fill('Beim nächsten Mal wieder.');
  await editor.getByLabel('Name oder Quelle').last().fill('Lea');
  await add('Vorher und nachher');
  const pictures = editor.getByTestId('link-image');
  await Promise.all([
    pictures.first().setInputFiles(join(import.meta.dirname, '../public/beispiele/mira-vale.jpg')),
    pictures.last().setInputFiles(PHOTO),
  ]);
  await expect(editor.getByRole('img', { name: 'Bild', exact: true })).toHaveCount(2);
  await editor.getByRole('button', { name: 'Fertig', exact: true }).click();
  const compare = page.locator('.block[data-kind="compare"] [role=switch]');
  await compare.click();
  await page.getByRole('button', { name: 'Letzte Änderung zurücknehmen' }).click();
  await expect(compare).toBeChecked();
  await page.getByRole('button', { name: 'Wiederholen', exact: true }).click();
  await expect(compare).not.toBeChecked();
  await compare.click();
  await page.getByRole('button', { name: 'Grosse Vorschau' }).click();
  await dialog.getByRole('searchbox', { name: 'Auf dieser Seite suchen' }).fill('zürich');
  await dialog.getByRole('button', { name: 'Merken · Zürich' }).click();
  await expect(dialog.getByRole('button', { name: 'Gemerkt 1' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Desktop' }).click();
  await expect(dialog.locator('.link-preview.desktop')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Aussehen', exact: true }).click();
  const saved = page.waitForResponse(
    (r) =>
      r.url().includes('/pages/links') &&
      r.request().method() === 'PATCH' &&
      r.ok() &&
      Boolean(r.request().postData()?.includes('Auf Tour')),
  );
  await page.getByLabel('Kurzbeschreibung für diese Link-Seite').fill('Auf Tour');
  await saved;

  const visitor = await openVisitor(browser, baseURL);
  await visitor.setViewportSize(page.viewportSize()!);
  await visitor.goto(`http://${handle}.localhost:${new URL(baseURL!).port}/links`);
  await expect(visitor.getByText('Auf Tour', { exact: true })).toBeVisible();
  await expect(visitor.getByRole('link', { name: /Tickets sichern/ })).toHaveAttribute(
    'href',
    'https://tour.example/start',
  );
  await expectAccessible(visitor);
  await shot(visitor, 'links-showcase', true);
  await expect(visitor.locator('.link-entries.adaptive')).toBeVisible();
  await visitor.locator('.link-filters').getByRole('button', { name: 'Beiträge' }).click();
  await expect(visitor.getByRole('link', { name: 'Hinter den Kulissen' })).toBeVisible();
  await expect(visitor.getByRole('link', { name: /Tickets sichern/ })).toBeHidden();
  await visitor.locator('.link-filters').getByRole('button', { name: 'Alle', exact: true }).click();
  await visitor.getByRole('button', { name: 'Nächstes Zitat' }).click();
  await expect(visitor.getByText('Beim nächsten Mal wieder.')).toBeVisible();
  const slider = visitor.getByRole('slider', { name: 'Vorher und nachher' });
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('51');
  await visitor.getByRole('searchbox', { name: 'Auf dieser Seite suchen' }).fill('zurich');
  await expect(visitor.getByRole('link', { name: /Berlin/ })).toBeHidden();
  await expect(visitor.getByRole('link', { name: /Zürich/ })).toHaveAttribute(
    'href',
    'https://tour.example/zuerich',
  );
  await visitor.getByRole('button', { name: 'Merken · Zürich' }).click();
  await visitor.reload();
  await visitor.getByRole('button', { name: 'Gemerkt 1' }).click();
  await expect(visitor.getByRole('link', { name: /Zürich/ })).toBeVisible();
  await expect(visitor.getByRole('link', { name: /Tickets sichern/ })).toBeHidden();
  await visitor.getByRole('button', { name: 'Aus Merkliste entfernen · Zürich' }).click();
  await visitor.getByRole('button', { name: 'Alles anzeigen' }).click();
  await expect(visitor.getByRole('link', { name: /Tickets sichern/ })).toBeVisible();
  await visitor.context().close();
});
