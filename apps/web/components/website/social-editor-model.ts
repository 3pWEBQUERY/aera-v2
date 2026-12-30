import {
  anchor,
  moveBlock,
  references,
  socialTabs,
  validSlug,
  type Block,
  type EditorState,
  type SocialProfile,
  type SocialTab,
  type Website,
  type WebPage,
} from '@aera/core/website';
import type { AreaData } from '@/lib/area';
import { newBlock, uid } from './presets';

export const socialStyles = {
  gallery: { bg: '#14131a', ink: '#faf8ff', color: '#c6adff', font: 'grotesk', r: 8, gap: 28 },
  feed: { bg: '#fffcf8', ink: '#292127', color: '#96315d', font: 'sans', r: 18, gap: 32 },
  club: { bg: '#fcfaf0', ink: '#162f27', color: '#185b45', font: 'news', r: 14, gap: 28 },
} satisfies Record<SocialProfile['variant'], Website['style']>;

export function findSocial(site: Website) {
  for (const page of site.pages) {
    const block = page.blocks.find((b) => b.social);
    if (block?.social) return { page, block, profile: block.social };
  }
}

/** Nie einen Sprunglink auf eine bestehende Beitragsliste ins Leere laufen lassen. */
export function redundantLists(site: Website) {
  const home = site.pages[0]!;
  const { keys } = references(site);
  return home.blocks.filter(
    (b) => b.visible && b.kind === 'posts' && !b.filter && b.order !== 'manual' && !keys.has(anchor(home, b)),
  );
}

export function removeSocial(site: Website) {
  const current = findSocial(site);
  if (!current) return site;
  const blocks = current.page.blocks.map((b) => {
    if (b === current.block) return { ...b, social: undefined };
    return b.kind === 'posts' && current.profile.hiddenPosts?.includes(b.id) ? { ...b, visible: true } : b;
  });
  return { ...site, pages: site.pages.map((p) => (p === current.page ? { ...p, blocks } : p)) };
}

/** Beim Verschieben dürfen keine gleichnamigen Listen auf der Zielseite eingeblendet werden. */
export function moveEditorBlock(site: Website, from: WebPage, block: Block, to: WebPage) {
  if (!block.social?.hiddenPosts?.length) return moveBlock(site, from, block, to);
  const moved = moveBlock(site, from, { ...block, social: { ...block.social, hiddenPosts: undefined } }, to);
  if (moved === site) return site;
  return {
    ...moved,
    pages: moved.pages.map((p) =>
      p.id !== from.id
        ? p
        : {
            ...p,
            blocks: p.blocks.map((b) =>
              b.kind === 'posts' && block.social?.hiddenPosts?.includes(b.id) ? { ...b, visible: true } : b,
            ),
          },
    ),
  };
}

export function removeEditorBlock(site: Website, page: WebPage, block: Block) {
  const key = anchor(page, block);
  const source = block.social ? removeSocial(site) : site;
  return {
    pages: source.pages.map((p) =>
      p.id === page.id ? { ...p, blocks: p.blocks.filter((b) => b.id !== block.id) } : p,
    ),
    nav: site.nav.filter((l) => l.target !== key),
    foot: site.foot.filter((l) => l.target !== key),
  };
}

export function nextSocialSlug(site: Website) {
  let slug = 'social';
  for (let i = 2; !validSlug(slug) || site.pages.some((p) => p.slug === slug); i++) slug = 'social-' + i;
  return slug;
}

export function withTabs(profile: SocialProfile, tabs: SocialProfile['tabs']): SocialProfile {
  if (!tabs.length) return profile;
  const start = tabs.some((tab) => tab.key === profile.start) ? profile.start : tabs[0]!.key;
  return { ...profile, tabs, start };
}

export function variantProfile(variant: SocialProfile['variant'], existing?: SocialProfile): SocialProfile {
  if (existing) {
    if (variant === existing.variant) return { ...existing };
    // Nur die neue Startansicht ergänzen. Bestehende Namen und Zugangsregeln nie überschreiben.
    const tabs = existing.tabs.some((tab) => tab.key === variant)
      ? existing.tabs
      : [...existing.tabs, { key: variant }];
    return { ...existing, variant, tabs, start: variant };
  }
  const keys: SocialTab[] = [
    variant,
    ...socialTabs.filter((key) => key !== variant && (variant === 'club' || key !== 'club')),
  ];
  return {
    variant,
    start: variant,
    tabs: keys.map((key) => ({ key })),
    highlights: [],
    ratio: 'square',
    columns: 3,
    phoneColumns: 2,
  };
}

export function updateCrop(profile: SocialProfile, post: string, x: number, y: number) {
  const crops = (profile.crops ?? []).filter((c) => c.post !== post);
  if (x !== 50 || y !== 50) {
    if (crops.length >= 100) return profile;
    crops.push({ post, x, y });
  }
  return { ...profile, crops };
}

export function socialIds() {
  return { page: uid(), block: uid(), link: uid() };
}

export type SocialChoice = {
  variant: SocialProfile['variant'];
  newPage: boolean;
  name: string;
  slug: string;
  keepDesign: boolean;
  hideLists: boolean;
};

/** Der Dialog rendert genau diesen Entwurf. Erst die Bestätigung legt einen Rückgängig-Schritt an. */
export function socialDraft(
  site: Website,
  data: AreaData,
  state: EditorState,
  ids: ReturnType<typeof socialIds>,
  choice: SocialChoice,
) {
  const existing = findSocial(site);
  const add = !existing && choice.newPage;
  const page =
    existing?.page ??
    (add ? { id: ids.page, name: choice.name.trim(), slug: choice.slug, blocks: [] } : site.pages[0]!);
  const original = existing?.block ?? page.blocks.find((b) => b.kind === 'hero' && b.visible);
  const creator = data.creator;
  const image = (id?: string) => (id && state.images.includes(id) ? id : undefined);
  const hero = original ?? {
    ...newBlock('hero', data, state.targets, ids.block),
    avatar: image(creator.avatar?.media_id),
    img: image(creator.cover?.media_id),
    button: undefined,
    target: undefined,
  };
  const profile = variantProfile(choice.variant, existing?.profile);
  const hide = choice.hideLists && !existing && !add ? redundantLists(site) : [];
  if (hide.length) profile.hiddenPosts = hide.map((b) => b.id);
  const block: Block = { ...hero, visible: true, social: profile };
  const others = page.blocks
    .filter((b) => b !== original)
    .map((b) => (hide.includes(b) ? { ...b, visible: false } : b));
  const blocks = existing ? page.blocks.map((b) => (b === original ? block : b)) : [block, ...others];
  const destination = { ...page, blocks };
  const draft: Website = {
    ...site,
    style: choice.keepDesign ? site.style : { ...site.style, ...socialStyles[choice.variant] },
    pages: add ? [...site.pages, destination] : site.pages.map((p) => (p === page ? destination : p)),
    nav: add
      ? [...site.nav, { id: ids.link, label: destination.name, target: 'page:' + destination.id }]
      : site.nav,
  };
  return { site: draft, page: destination, block };
}
