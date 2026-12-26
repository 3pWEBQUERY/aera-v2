import type { PageEvent, Question } from '@aera/core/page';
import type { SiteSection } from '@/components/page-parts';
import type { Messages } from '@/messages';
import type { PublicPage, Section } from './types';

/** Die Startseite und die Navigation ihrer Unterseiten zeigen dieselben Abschnitte in derselben Reihenfolge. */
export function siteSections(page: PublicPage, hasPosts: boolean, t: Messages) {
  const sections: { kind: SiteSection; title: string; content: Section['content'] }[] = [];
  if (page.funding_goal) sections.push({ kind: 'goal', title: t.goals.section, content: {} });
  if (page.wishlist?.enabled && (page.wishlist.items.length || page.wishlist.suggestions))
    sections.push({ kind: 'wishlist', title: t.wishes.title, content: {} });
  const today = new Date().toISOString().slice(0, 10);
  for (const { kind, content } of page.page.sections) {
    const title = content.title || t.area.sections[kind];
    switch (kind) {
      case 'header':
        break;
      case 'about':
        if (content.text?.trim()) sections.push({ kind, title, content });
        break;
      case 'posts':
        if (hasPosts) sections.push({ kind, title, content });
        break;
      case 'courses':
        if (page.courses.length) sections.push({ kind, title, content });
        break;
      case 'offers': {
        const offers =
          page.tiers.length ||
          page.passes.length ||
          page.tips_enabled ||
          page.request_offers.length ||
          page.call_offers.length ||
          page.group_offers.length;
        if (offers) sections.push({ kind, title, content });
        // Steht der Shop allein, übernimmt er den eigenen Titel der Angebote.
        if (page.products.length || page.bundles.length)
          sections.push({ kind: 'shop', title: (!offers && content.title) || t.site.shop, content });
        break;
      }
      case 'events':
      case 'faq': {
        const items =
          kind === 'events'
            ? ((content.items ?? []) as PageEvent[]).filter((item) => item.date >= today)
            : ((content.items ?? []) as Question[]).filter((item) => item.question && item.answer);
        if (items.length) sections.push({ kind, title, content: { ...content, items } });
        break;
      }
    }
  }
  if (page.recommendations.length)
    sections.push({ kind: 'recommendations', title: t.siteGrowth.recommendations, content: {} });
  return sections;
}
