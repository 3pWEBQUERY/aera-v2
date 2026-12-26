import { expect, expectFullScreen, openArea, openDialog, test } from './helpers';

test('füllt beim Anlegen und Bearbeiten eines Wunschs das ganze Fenster', async ({ page }) => {
  await openArea(page);
  const editor = await openDialog(page, 'Neuer Wunsch');
  await expectFullScreen(editor);
  const save = editor.getByRole('button', { name: 'Speichern', exact: true });
  await expect(save).toBeDisabled();
  await editor.getByLabel('Produktname').fill('Studiokopfhörer');
  await editor.getByLabel('Wunschbetrag').fill('125');
  await editor.getByLabel('Teilbeträge erlauben').check();
  await expect(save).toBeInViewport({ ratio: 1 });
  await save.click();
  await expect(editor).toBeHidden();

  await page.goto('/studio/wunschliste');
  const again = await openDialog(page, 'Neuer Wunsch');
  await expectFullScreen(again);
  await again.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(again).toBeHidden();
  const edit = await openDialog(page, 'Studiokopfhörer bearbeiten');
  await expectFullScreen(edit);
  await expect(edit.getByLabel('Teilbeträge erlauben')).toBeChecked();
  await expect(edit.getByLabel('Wunschbetrag')).toHaveValue('125');
});
