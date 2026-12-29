import type { Page } from '@playwright/test';
import { expect } from './helpers';

export async function openWebsitePanel(page: Page, title: string) {
  const summary = page.locator('.we-tools .we-group > summary').and(page.getByText(title, { exact: true }));
  const panel = summary.locator('..');
  if ((await panel.getAttribute('open')) === null) await summary.click();
  return panel;
}

export async function expectClosedPanels(page: Page) {
  await expect(page.locator('.we-tools .we-inspector-head')).toBeVisible();
  await expect(page.locator('.we-tools .we-group[open]')).toHaveCount(0);
}
