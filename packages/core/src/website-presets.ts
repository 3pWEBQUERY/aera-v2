import type { Block, Destination, EditorState, Kind, SiteLink, Website, WebPage } from './website';
import { anchor, managedAreas, needsTitleContrast, sectionKey, website } from './website';
import { textOn } from './theme';
import type { PageLayout, PageMenu, PageEvent, Question, SectionKind } from './page';
import type { PageFont, PageMode } from './theme';

/** Gleicher Ausgangspunkt für Website-Editor und Assistent, ohne weitere Konto- oder Sitzungsdaten. */
type Image = { media_id: string; alt?: string | null };
export type PresetSource = {
  creator: { name: string; bio?: string | null; cover?: Image | null; avatar?: Image | null };
  theme: {
    layout: PageLayout;
    accent_color: string;
    background_color: string | null;
    text_color: string | null;
    mode: PageMode;
    font: PageFont;
    logo: Image | null;
    logo_is_svg: boolean;
    logo_color: string | null;
  };
  page: {
    sections: {
      kind: SectionKind;
      is_visible: boolean;
      content: {
        title?: string;
        text?: string;
        items?: (PageEvent | Question)[];
        menu?: PageMenu;
        menu_hidden?: boolean;
      };
    }[];
  };
};

export const presets = {
  classic: { name: 'Klassisch', style: 'white', arrange: 'banner', order: ['bio', 'posts', 'club', 'shop'] },
  portfolio: {
    name: 'Portfolio',
    style: 'paper',
    arrange: 'right',
    order: ['series', 'forum', 'bio', 'posts', 'shop', 'club', 'contact'],
  },
  magazine: {
    name: 'Magazin',
    style: 'mono',
    arrange: 'left',
    order: ['posts', 'series', 'club', 'bio', 'shop', 'contact'],
  },
  club: {
    name: 'Fotoclub',
    style: 'wine',
    arrange: 'full',
    order: ['club', 'posts', 'bio', 'series', 'shop', 'contact'],
  },
  shop: {
    name: 'Printshop',
    style: 'pop',
    arrange: 'top',
    order: ['shop', 'series', 'contact', 'posts', 'bio', 'club'],
  },
  community: {
    name: 'Community',
    style: 'blau',
    arrange: 'circle',
    short: 'Treffpunkt',
    order: ['forum', 'rooms', 'events', 'posts', 'club'],
  },
  academy: {
    name: 'Akademie',
    style: 'mist',
    arrange: 'inset',
    short: 'Lernraum',
    order: ['courses', 'events', 'faq', 'bio', 'contact'],
  },
  cinema: {
    name: 'Kino',
    style: 'mono',
    arrange: 'cinema',
    short: 'Nachtlinie',
    order: ['series', 'posts', 'club'],
  },
  atelier: {
    name: 'Atelier',
    style: 'coral',
    arrange: 'portrait',
    short: 'Atelier',
    order: ['events', 'quote', 'courses', 'shop', 'contact'],
  },
  podcast: {
    name: 'Podcast',
    style: 'moss',
    arrange: 'record',
    short: 'Nachhall',
    order: ['posts', 'quote', 'forum', 'rooms', 'contact'],
  },
  agenda: {
    name: 'Kalender',
    style: 'red',
    arrange: 'poster',
    short: 'Fotowalk',
    order: ['events', 'forum', 'series', 'contact'],
  },
  minimal: {
    name: 'Minimal',
    style: 'white',
    arrange: 'plain',
    short: 'Yuna Park',
    order: ['series', 'quote', 'contact'],
  },
  column: {
    name: 'Kolumne',
    style: 'lavender',
    arrange: 'letter',
    short: 'Notizen',
    order: ['posts', 'quote', 'bio', 'links'],
  },
  bioLinks: {
    name: 'Linkprofil',
    style: 'sage',
    arrange: 'profile',
    short: 'Yuna Park',
    order: ['links', 'club', 'contact'],
  },
  exhibition: {
    name: 'Ausstellung',
    style: 'paper',
    arrange: 'wall',
    short: 'Zwischenräume',
    order: ['series', 'quote', 'events', 'shop'],
  },
  split: {
    name: 'Geteilt',
    style: 'sage',
    arrange: 'split',
    order: ['bio', 'posts', 'club', 'shop', 'series', 'contact'],
  },
} as const;
export const styles = {
  paper: { name: 'Papier', bg: '#f6f1e7', ink: '#28231d', color: '#8a3b1f', font: 'news', r: 1, gap: 33 },
  mono: { name: 'Mono', bg: '#131416', ink: '#fbf9f4', color: '#faf9f5', font: 'grotesk', r: 0, gap: 26 },
  pop: { name: 'Pop', bg: '#ffe14d', ink: '#141519', color: '#151618', font: 'archivo', r: 4, gap: 23 },
  sage: { name: 'Salbei', bg: '#e7efe6', ink: '#163e32', color: '#1b523d', font: 'news', r: 16, gap: 38 },
  white: { name: 'Klar', bg: '#ffffff', ink: '#14161b', color: '#3057ee', font: 'sans', r: 12, gap: 24 },
  blau: { name: 'Kobalt', bg: '#183fc3', ink: '#fffdee', color: '#fbe875', font: 'archivo', r: 3, gap: 27 },
  coral: {
    name: 'Koralle',
    bg: '#fee6db',
    ink: '#451e16',
    color: '#ad3011',
    font: 'grotesk',
    r: 20,
    gap: 38,
  },
  mist: { name: 'Nebel', bg: '#f1f3fa', ink: '#192338', color: '#3348ac', font: 'sans', r: 14, gap: 36 },
  moss: { name: 'Moos', bg: '#163e37', ink: '#edfcde', color: '#cefa81', font: 'grotesk', r: 24, gap: 36 },
  red: { name: 'Zinnober', bg: '#ff512d', ink: '#220d06', color: '#240e09', font: 'archivo', r: 0, gap: 20 },
  lavender: { name: 'Flieder', bg: '#eae4fa', ink: '#2c1b45', color: '#613d99', font: 'news', r: 9, gap: 38 },
  wine: { name: 'Kirschrot', bg: '#5b192c', ink: '#fff7ef', color: '#ffcfa6', font: 'news', r: 6, gap: 29 },
} as const;
export const fonts = {
  news: 'Newsreader',
  grotesk: 'Space Grotesk',
  sans: 'Instrument Sans',
  archivo: 'Archivo',
} as const;
export const kinds: Record<Kind, string> = {
  posts: 'Beiträge',
  post: 'Beitrag',
  forum: 'Forum',
  rooms: 'Chat',
  live: 'Stream',
  courses: 'Kurse',
  shop: 'Shop',
  club: 'Mitgliedschaft',
  wishlist: 'Wunschliste',
  football: 'Vereinsheft',
  links: 'Linkliste',
  button: 'Button',
  quote: 'Zitat',
  hero: 'Titelbereich',
  series: 'Galerie',
  bio: 'Bild und Text',
  contact: 'Kontakt',
  text: 'Text',
  events: 'Termine',
  faq: 'Q & A',
};
export const uid = () => crypto.randomUUID();
export const link = (label: string, target: string): SiteLink => ({ id: uid(), label, target });
export function palette(key: keyof typeof styles): Website['style'] {
  const { bg, ink, color, font, r, gap } = styles[key];
  return { bg, ink, color, font, r, gap };
}
export const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-|-$/g, '');
export function newBlock(
  kind: Kind,
  data: Pick<PresetSource, 'creator'>,
  targets: Destination[],
  id: string = uid(),
): Block {
  const { creator: c } = data;
  const base = { id, kind, title: kinds[kind], visible: true };
  const primary = targets.find((d) => d.key === 'hub:posts') ?? targets.find((d) => d.key.startsWith('hub:'));
  const message = targets.find((d) => d.key === 'hub:message');
  switch (kind) {
    case 'post':
      return { ...base, title: '', order: 'new', dateStyle: 'written' };
    case 'posts':
      return { ...base, postStyle: 'magazine', dateStyle: 'written' };
    case 'live':
      return { ...base, title: 'Jetzt live', view: 'card' };
    case 'hero':
      return {
        ...base,
        title: c.name,
        text: c.bio ?? '',
        img: c.cover?.media_id ?? c.avatar?.media_id,
        alt: c.cover?.alt ?? '',
        arrange: 'right',
        ...(primary && { button: primary.title, target: primary.key }),
      };
    case 'contact':
      return { ...base, ...(message && { button: 'Nachricht schreiben', target: message.key }) };
    case 'bio':
      return { ...base, title: 'Über mich', text: c.bio ?? '', img: c.avatar?.media_id };
    case 'button':
      return {
        ...base,
        title: '',
        button: primary?.title ?? 'Mehr erfahren',
        target: primary?.key ?? 'page:home',
      };
    case 'links':
      return {
        ...base,
        title: 'Links',
        items: targets
          .filter((d) => d.key.startsWith('hub:'))
          .map((d, i) => ({ id: 'item' + i, label: d.title, target: d.key })),
      };
    case 'text':
    case 'quote':
      return { ...base, title: '', text: '' };
    default:
      return base;
  }
}

/** Frühere Websites zeigen diese Bereiche ausserhalb des Aufbaus. Im Editor werden sie
 * zu normalen Abschnitten. Erst Speichern oder Veröffentlichen übernimmt die Kopie. */
export function withEditableAreas(
  site: Website,
  available: { football: boolean; wishlist: boolean; live?: boolean },
): Website {
  const managed = managedAreas(site);
  let result = site;
  for (const kind of ['football', 'live', 'wishlist'] as const) {
    if (!available[kind] || managed.includes(kind)) continue;
    const [home, ...rest] = result.pages;
    if (!home) break;
    const base = 'auto-' + kind;
    let id = base;
    for (let n = 2; home.blocks.some((b) => b.id === id); n++) id = base + '-' + n;
    const block: Block = {
      id,
      kind,
      title: kind === 'football' ? 'Vereinshefte' : kind === 'live' ? 'Jetzt live' : kinds.wishlist,
      visible: true,
      ...(kind === 'live' && { view: 'card', ...site.extraStyles?.live }),
      ...site.hubs?.[kind],
    };
    const next = { ...result, pages: [{ ...home, blocks: [...home.blocks, block] }, ...rest] };
    // Bei ausgeschöpften Dokumentgrenzen bleibt die bisherige Ausgabe verfügbar.
    if (website.safeParse(next).success) result = next;
  }
  return result;
}

// Das bisherige Profil bleibt eine eigenständige Seite. Die Übernahme erzeugt nur einen bearbeitbaren Ausgangspunkt.
export function fromProfile(
  data: PresetSource,
  state: Pick<EditorState, 'targets' | 'images'>,
  design: 'profile' | 'classic' = 'profile',
): Website {
  const { creator: c, theme: t, page } = data;
  const type = design === 'profile' && t.layout === 'split' ? 'split' : 'classic';
  const logo = t.logo && state.images.includes(t.logo.media_id) ? t.logo.media_id : undefined;
  const bg = t.background_color ?? (t.mode === 'dark' ? '#17191d' : '#ffffff');
  const blocks = page.sections.map(({ kind, is_visible, content }) => {
    const blockKind =
      kind === 'header' ? 'hero' : kind === 'about' ? 'bio' : kind === 'offers' ? 'club' : kind;
    const b = newBlock(blockKind, data, state.targets, 'old-' + kind);
    if (blockKind === 'hero') {
      b.arrange = presets[type].arrange;
      if (c.avatar && c.avatar.media_id !== b.img && state.images.includes(c.avatar.media_id))
        b.avatar = c.avatar.media_id;
    }
    if (content.title) b.title = content.title;
    if (content.text !== undefined) b.text = content.text;
    if (content.items)
      b.entries = content.items.map((i) =>
        'question' in i ? { heading: i.question, body: i.answer } : { heading: i.title, body: i.date },
      );
    if (b.img && !state.images.includes(b.img)) delete b.img;
    b.visible = is_visible && ((blockKind !== 'faq' && blockKind !== 'events') || !!b.entries?.length);
    return b;
  });
  if (!blocks.some((b) => b.kind === 'hero'))
    blocks.unshift({
      ...newBlock('hero', data, state.targets, 'old-header'),
      arrange: presets[type].arrange,
    });
  const home: WebPage = { id: 'home', slug: '', name: 'Startseite', blocks };
  const header = page.sections.find((b) => b.kind === 'header')?.content;
  const menu =
    header?.menu ??
    blocks
      .filter((b) => b.visible && b.kind !== 'hero')
      .map((b) => ({ kind: sectionKey(b), title: b.title }));
  const nav: SiteLink[] = header?.menu_hidden
    ? []
    : menu.flatMap((item, i) => {
        const id = 'menu' + i;
        if ('url' in item) return [{ id, label: item.title, target: 'url:' + item.url }];
        if (item.kind === 'start') return [{ id, label: item.title || 'Start', target: 'page:home' }];
        const b = blocks.find((b) => sectionKey(b) === item.kind && b.visible);
        return b ? [{ id, label: item.title || b.title, target: anchor(home, b) }] : [];
      });
  return {
    format: 1,
    brand: c.name,
    type,
    style: {
      ...palette('white'),
      bg,
      ink: t.text_color ?? textOn(bg),
      color: t.accent_color,
      font: t.font === 'newsreader' ? 'news' : t.font === 'grotesk' || t.font === 'archivo' ? t.font : 'sans',
    },
    logo,
    logoIsSvg: logo && t.logo_is_svg ? true : undefined,
    logoColor: logo && t.logo_is_svg ? (t.logo_color ?? undefined) : undefined,
    pages: [home],
    nav,
    foot: [],
  };
}
/** Nur nach erfolgreicher Sicherung als persönliche Vorlage verwenden. */
export function resetWebsite(site: Website): Website {
  return {
    format: site.format,
    brand: site.brand,
    style: palette('white'),
    type: 'empty',
    managedAreas: managedAreas(site),
    pages: [{ ...site.pages[0]!, blocks: [] }],
    nav: [],
    foot: [],
  };
}

export function homeAnchorLabels(site: Website): string[] {
  const labels = [...site.nav, ...site.foot];
  for (const page of site.pages.slice(1)) {
    for (const b of page.blocks) {
      if (b.items) labels.push(...b.items);
      if (b.button && b.target) labels.push({ id: b.id, label: b.button, target: b.target });
      if (b.second && b.secondTarget) labels.push({ id: b.id, label: b.second, target: b.secondTarget });
    }
  }
  return labels.filter((l) => l.target.startsWith('anchor:home:')).map((l) => l.label || l.target);
}

export function reviewSections(site: Website) {
  const checks: { page: WebPage; block: Block; panel: 'images' | 'gallery' | 'title' }[] = [];
  for (const page of site.pages) {
    for (const block of page.blocks) {
      if (!block.visible) continue;
      if (needsTitleContrast(block, site.style)) checks.push({ page, block, panel: 'title' });
      const hero = block.kind === 'hero';
      const hasImage = block.kind === 'bio' || (hero && (block.social || block.arrange !== 'plain'));
      if (hasImage && block.img && !block.alt?.trim()) checks.push({ page, block, panel: 'images' });
      const gallery = block.kind === 'series' || (hero && !block.social && block.arrange === 'wall');
      if (
        gallery &&
        block.gallery?.some((_, i) => {
          const alt = block.galleryAlts?.[i];
          return alt !== '' && !alt?.trim();
        })
      )
        checks.push({ page, block, panel: 'gallery' });
    }
  }
  return checks;
}

export function applyPreset(
  site: Website,
  type: Website['type'],
  data: Pick<PresetSource, 'creator'>,
  state: Pick<EditorState, 'targets'>,
  makeId: (kind: Kind) => string = uid,
): Website {
  const [home, ...rest] = site.pages;
  if (!home) return site;
  if (type === 'empty')
    return {
      ...site,
      type,
      managedAreas: managedAreas(site),
      pages: [{ ...home, blocks: [] }, ...rest],
    };
  const preset = presets[type];
  const remaining = [...home.blocks];
  const blocks: Block[] = [];
  for (const kind of ['hero', ...preset.order] as Kind[]) {
    const index = remaining.findIndex((b) => b.kind === kind);
    const previous = index >= 0 ? remaining.splice(index, 1)[0] : undefined;
    const b = previous ?? newBlock(kind, data, state.targets, makeId(kind));
    if (kind === 'hero') {
      blocks.push({
        ...b,
        visible: true,
        arrange: preset.arrange,
      });
      continue;
    }
    if (!previous) {
      if (kind === 'series') b.gallery = [];
      const area = kind === 'rooms' ? 'chat' : kind === 'contact' ? 'message' : kind;
      if (
        ['posts', 'shop', 'courses', 'club', 'forum', 'chat', 'message'].includes(area) &&
        !state.targets.some((t) => t.key === 'hub:' + area)
      )
        continue;
      if (
        (kind === 'series' && !b.gallery?.length) ||
        ['quote', 'events', 'faq'].includes(kind) ||
        (kind === 'links' && !b.items?.length)
      )
        b.visible = false;
    }
    blocks.push(b);
  }
  return {
    ...site,
    type,
    style: { ...site.style, ...palette(preset.style) },
    pages: [{ ...home, blocks: [...blocks, ...remaining] }, ...rest],
  };
}
