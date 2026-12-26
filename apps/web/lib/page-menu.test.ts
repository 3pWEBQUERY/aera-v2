import { pageMenu, sectionContent } from '@aera/core/page';
import { mapTexts } from '@aera/core/translation';
import { expect, it } from 'vitest';
import { menuTabs, type MenuSection } from './page-menu';

const sections: MenuSection[] = [
  { kind: 'about', title: 'Über uns' },
  { kind: 'posts', title: 'Beiträge' },
];
it('behält die automatische Navigation bei, bis ein Menü festgelegt wird', () => {
  expect(menuTabs(undefined, sections, 'Start', true)).toEqual([
    { kind: 'start', title: 'Start' },
    ...sections,
  ]);
  expect(menuTabs(undefined, sections, 'Start', false)).toEqual([]);
  expect(menuTabs([], sections, 'Start', true)).toEqual([]);
});

it('löst sichtbare Ziele in Menü-Reihenfolge auf und übersetzt nur Beschriftungen', () => {
  const header = sectionContent.header.parse({
    menu: [
      { kind: 'posts', title: 'Journal' },
      { kind: 'shop' },
      { kind: 'link', title: 'Webseite', url: 'example.org/path' },
      { kind: 'start' },
      { kind: 'about' },
    ],
  });
  const translated = mapTexts(header, (value) => value.toUpperCase());
  expect(menuTabs(translated.menu, sections, 'Start', false)).toEqual([
    { kind: 'posts', title: 'JOURNAL' },
    { kind: 'link', title: 'WEBSEITE', url: 'https://example.org/path' },
    { kind: 'start', title: 'Start' },
    { kind: 'about', title: 'Über uns' },
  ]);
});

it('weist unbekannte und doppelte Ziele sowie ungültige Links im Seitenkopf ab', () => {
  for (const menu of [
    [{ kind: 'other' }],
    [{ kind: 'start' }, { kind: 'start' }],
    [{ kind: 'link', title: ' ', url: 'https://example.org' }],
    [{ kind: 'posts', url: 'https://example.org' }],
    [{ kind: 'link', title: 'Test', url: 'javascript:void(0)' }],
    [{ kind: 'link', title: 'Test', url: 'https://user:pass@example.org' }],
    [{ kind: 'offers', title: 'x'.repeat(41) }],
    Array(25).fill({ kind: 'link', title: 'Test', url: 'example.org' }),
  ])
    expect(pageMenu.safeParse(menu).success).toBe(false);
});
