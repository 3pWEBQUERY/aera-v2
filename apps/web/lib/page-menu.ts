import type { MenuTarget, PageMenu } from '@aera/core/page';
import type { SiteSection } from '@/components/page-parts';
import type { Section } from './types';

export type MenuSection = { kind: SiteSection; title: string };
export type MenuTab = { kind: MenuTarget; title: string } | { kind: 'link'; title: string; url: string };

export const savedMenu = (sections: Section[]) => sections.find((s) => s.kind === 'header')?.content.menu;

/** Nur Ziele anbieten, die für diesen Besucher tatsächlich auf der Seite stehen. */
export function menuTabs(
  menu: PageMenu | undefined,
  sections: MenuSection[],
  start: string,
  banner: boolean,
): MenuTab[] {
  const available = new Map<SiteSection | 'start', string>([['start', start]]);
  for (const { kind, title } of sections) {
    if (kind !== 'header') available.set(kind, title);
  }
  if (!menu && (!banner || !sections.length)) return [];
  const result: MenuTab[] = [];
  for (const item of menu ?? [{ kind: 'start' as const, title: start }, ...sections]) {
    if (item.kind === 'link') {
      result.push(item);
    } else if (item.kind !== 'header' && available.has(item.kind)) {
      result.push({ kind: item.kind, title: item.title || available.get(item.kind)! });
    }
  }
  return result;
}
