import { socialTabs } from './social-tabs';
import { z } from 'zod';
import { PLATFORMS } from './channels';
import { GIFT_MONTHS } from './gifts';
import { PROFILE_NETWORKS } from './link-page';
import { webAddress } from './page';
import { contrast, MIN_CONTRAST, mix, textOn } from './theme';
export const templates = [
  'portfolio',
  'magazine',
  'club',
  'shop',
  'community',
  'academy',
  'cinema',
  'atelier',
  'podcast',
  'agenda',
  'minimal',
  'column',
  'bioLinks',
  'exhibition',
  'classic',
  'split',
  'empty',
] as const;
export const layouts = [
  'right',
  'left',
  'full',
  'top',
  'circle',
  'inset',
  'cinema',
  'portrait',
  'record',
  'poster',
  'plain',
  'letter',
  'profile',
  'wall',
  'banner',
  'split',
] as const;
export const blockKinds = [
  'hero',
  'series',
  'bio',
  'posts',
  'post',
  'club',
  'shop',
  'wishlist',
  'football',
  'contact',
  'text',
  'events',
  'faq',
  'forum',
  'rooms',
  'live',
  'courses',
  'links',
  'button',
  'quote',
] as const;
export const hubPaths = {
  posts: 'beitraege',
  forum: 'forum',
  chat: 'chat',
  shop: 'shop',
  courses: 'kurse',
  club: 'mitgliedschaft',
  links: 'links',
};
export const reserved = new Set([
  ...Object.values(hubPaths),
  ...'aktion beitrag produkt bundle kurs kaufen serie vereinsheft studio seite konto anmelden abmelden start api v1 c impressum datenschutz links bibliothek vorschaubild podcastbild hilfe entdecken folgen nachricht registrieren sponsoring admin auth settings einladen melden passwort zahlungen anfragen calls postfach benachrichtigungen mitglied abo dashboard agb profil einstellungen sicherheit einrichten sprache willkommen checkout passkey email weiter verifizieren newsletter sitemap live stream-shop bestellungen beteiligungen e einbetten einladung einwilligung empfehlen fan-pass fm fm-obs geschenk inhaltsrichtlinie kaeufe kooperationen l leseliste mein-heft mitgliedschaften mitteilungen nutzungsbedingungen offline stream-alerts stream-freigabe stream-overlay team termin uebersicht w warteliste'.split(
    ' ',
  ),
]);
export const validSlug = (slug: string) =>
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 60 && !reserved.has(slug);
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const font = z.enum(['news', 'grotesk', 'sans', 'archivo']);
const size = (min: number, max: number) => z.number().int().min(min).max(max);
const contentView = z.enum(['grid', 'list', 'card', 'slider']);
const displayOptions = {
  cols: size(1, 4).optional(),
  autoplaySeconds: size(2, 30).optional(),
  sliderNav: z.enum(['left', 'center', 'right', 'title']).optional(),
  sliderRadius: size(0, 28).optional(),
  sliderSize: size(28, 56).optional(),
};
const contentLayout = z.strictObject({ view: contentView, ...displayOptions });
export type ContentLayout = z.infer<typeof contentLayout>;
export const layoutSections = [
  'club',
  'shop',
  'courses',
  'forum',
  'chat',
  'recommendations',
  'wishlist',
  'episodes',
  'live',
  'football',
] as const;
export type LayoutSection = (typeof layoutSections)[number];
export const extraSections = ['episodes', 'live', 'recommendations', 'goal'] as const;
const frameOptions = {
  cardBorder: z.boolean().optional(),
  sectionDivider: z.boolean().optional(),
};
const sectionStyle = {
  ...frameOptions,
  titleSize: size(12, 140).optional(),
  cardBackground: z.boolean().optional(),
};
const actionPosition = z.enum(['left', 'right', 'title']);
const optionalAreas = ['wishlist', 'football', 'live'] as const;
const short = z.string().max(160);
const target = z
  .string()
  .max(1610)
  .refine((s) =>
    s.startsWith('url:')
      ? !!webAddress(s.slice(4))
      : /^(?:hub:(?:posts|forum|chat|shop|courses|club|links|message)|page:[a-z0-9_-]+|anchor:[a-z0-9_-]+:[a-z0-9_-]+|(?:post|product|course|board|room|thread|collection|tier):[a-f0-9-]{36})$/.test(
          s,
        ),
  );
const link = z.strictObject({ id, label: short, target, hidden: z.boolean().optional() });
const channelNetworks = [...PLATFORMS, ...PROFILE_NETWORKS] as const;
const style = z.strictObject({
  ...frameOptions,
  bg: color,
  ink: color,
  color,
  font,
  r: size(0, 60),
  gap: size(8, 100),
  bodyFont: font.optional(),
  scale: size(65, 140).optional(),
  size: size(80, 140).optional(),
  inset: size(1, 15).optional(),
  buttons: z.enum(['solid', 'outline', 'pill', 'text']).optional(),
});

export { socialTabs };
export type SocialTab = (typeof socialTabs)[number];
const socialKey = (prefix: string) =>
  z.string().refine((key) => key.startsWith(prefix) && z.uuid().safeParse(key.slice(prefix.length)).success);
export const socialCoverHeight = {
  desktop: { min: 96, max: 800 },
  phone: { min: 80, max: 480 },
} as const;

const socialProfile = z
  .strictObject({
    variant: z.enum(['gallery', 'feed', 'club']),
    start: z.enum(socialTabs),
    tabs: z
      .array(
        z.strictObject({
          key: z.enum(socialTabs),
          label: z.string().max(40).optional(),
          level: size(0, 2).optional(),
        }),
      )
      .max(socialTabs.length)
      .refine((tabs) => new Set(tabs.map((t) => t.key)).size === tabs.length),
    highlights: z
      .array(socialKey('collection:'))
      .max(12)
      .refine((list) => new Set(list).size === list.length),
    hiddenPosts: z.array(id).max(64).optional(),
    board: socialKey('board:').optional(),
    phoneColumns: z.union([z.literal(2), z.literal(3)]).optional(),
    columns: z.union([z.literal(3), z.literal(4)]).optional(),
    ratio: z.enum(['square', 'portrait']).optional(),
    coverHeight: size(socialCoverHeight.desktop.min, socialCoverHeight.desktop.max).optional(),
    phoneCoverHeight: size(socialCoverHeight.phone.min, socialCoverHeight.phone.max).optional(),
    phoneFocal: size(0, 100).optional(),
    phoneFocalX: size(0, 100).optional(),
    showMembership: z.boolean().optional(),
    showShare: z.boolean().optional(),
    crops: z
      .array(z.strictObject({ post: socialKey('post:'), x: size(0, 100), y: size(0, 100) }))
      .max(100)
      .refine((list) => new Set(list.map((c) => c.post)).size === list.length)
      .optional(),
  })
  .refine((s) => !s.tabs.length || s.tabs.some((t) => t.key === s.start));
export type SocialProfile = z.infer<typeof socialProfile>;
const blockFields = z.strictObject({
  id,
  kind: z.enum(blockKinds),
  social: socialProfile.optional(),
  title: short,
  ...sectionStyle,
  titleColor: color.optional(),
  linkPosition: actionPosition.optional(),
  buttonPosition: actionPosition.optional(),
  visible: z.boolean(),
  level: size(0, 2).optional(),
  text: z.string().max(16000).optional(),
  kicker: short.optional(),
  img: z.uuid().optional(),
  avatar: z.uuid().optional(),
  alt: z.string().max(300).optional(),
  focal: size(0, 100).optional(),
  focalX: size(0, 100).optional(),
  imageZoom: size(100, 300).optional(),
  overlay: size(0, 100).optional(),
  bookId: z.uuid().optional(),
  bookStyle: z.enum(['cover', 'compact']).optional(),
  bookButton: short.optional(),
  streamPlatform: z.enum(PLATFORMS).optional(),
  streamSupport: z.boolean().optional(),
  arrange: z.enum(layouts).optional(),
  showFollow: z.boolean().optional(),
  showMessage: z.boolean().optional(),
  contactPosition: z.enum(['title', 'text', 'actions']).optional(),
  contactAlign: z.enum(['auto', 'left', 'center', 'right']).optional(),
  channels: z.enum(['title', 'text', 'actions', 'hidden']).optional(),
  channelAlign: z.enum(['auto', 'left', 'center', 'right']).optional(),
  channelDisplay: z.enum(['icons', 'both', 'names']).optional(),
  channelSize: size(16, 40).optional(),
  hiddenNetworks: z.array(z.enum(channelNetworks)).max(channelNetworks.length).optional(),
  button: short.optional(),
  target: target.optional(),
  second: short.optional(),
  secondTarget: target.optional(),
  entries: z
    .array(z.strictObject({ heading: z.string().max(200), body: z.string().max(2000) }))
    .max(50)
    .optional(),
  gallery: z.array(z.uuid()).max(30).optional(),
  // Parallel zur Bilderfolge, auch wenn dasselbe Bild mehrfach vorkommt.
  // null übernimmt das bisherige alt, ein leerer String ist ausdrücklich dekorativ.
  galleryAlts: z.array(z.string().max(300).nullable()).max(30).optional(),
  items: z.array(link).max(32).optional(),
  tone: z.enum(['plain', 'soft', 'accent', 'flip', 'custom']).optional(),
  background: color.optional(),
  foreground: color.optional(),
  align: z.enum(['auto', 'left', 'center', 'right']).optional(),
  pad: size(8, 100).optional(),
  side: z.enum(['auto', 'left', 'right']).optional(),
  ...displayOptions,
  limit: size(1, 24).optional(),
  view: contentView.optional(),
  offers: z.enum(['all', 'memberships', 'other']).optional(),
  ratio: z.enum(['portrait', 'square', 'wideimg']).optional(),
  order: z.enum(['new', 'reverse', 'manual', 'popular', 'discussed']).optional(),
  postStyle: z.enum(['magazine', 'classic']).optional(),
  dateStyle: z.enum(['written', 'numeric']).optional(),
  showImage: z.boolean().optional(),
  showLikes: z.boolean().optional(),
  showComments: z.boolean().optional(),
  showExcerpt: z.boolean().optional(),
  excerptLines: size(1, 6).optional(),
  imageRadius: size(0, 48).optional(),
  postTitleSize: size(12, 64).optional(),
  filter: target.optional(),
  chosen: z.array(target).max(24).optional(),
  meta: z.boolean().optional(),
});
const block = blockFields
  .refine((b) => !b.social || b.kind === 'hero')
  .refine((b) => b.kind !== 'post' || (b.chosen?.length ?? 0) <= 1);
const unique = (items: { id: string }[]) => new Set(items.map((i) => i.id)).size === items.length;
const page = z.strictObject({
  id,
  name: short,
  slug: z.string().max(60),
  blocks: z.array(block).max(64).refine(unique),
});
export const website = z
  .strictObject({
    format: z.literal(1),
    type: z.enum(templates),
    brand: short,
    style,
    logo: z.uuid().optional(),
    // SVGs werden vor dem Upload gerastert. Der MIME-Typ der gespeicherten Datei ist immer PNG.
    logoIsSvg: z.boolean().optional(),
    logoColor: color.optional(),
    sticky: z.boolean().optional(),
    headerHeight: size(48, 200).optional(),
    headerBackground: color.optional(),
    headerColor: color.optional(),
    headerDivider: z.boolean().optional(),
    headerMenuSize: size(12, 24).optional(),
    menuStyle: z.enum(['normal', 'compact', 'center']).optional(),
    menuDirection: z.enum(['vertical', 'horizontal']).optional(),
    footerTitle: short.optional(),
    footerTitleSize: size(14, 80).optional(),
    footerTitleColor: color.optional(),
    footerText: short.optional(),
    footerTextSize: size(12, 32).optional(),
    footerColor: color.optional(),
    footerBackground: color.optional(),
    footerAlign: z.enum(['left', 'center', 'right']).optional(),
    footerPad: size(0, 100).optional(),
    footerDivider: z.boolean().optional(),
    hubs: z.partialRecord(z.enum(layoutSections), contentLayout).optional(),
    extraStyles: z.partialRecord(z.enum(extraSections), z.strictObject(sectionStyle)).optional(),
    managedAreas: z.array(z.enum(optionalAreas)).max(optionalAreas.length).optional(),
    article: z
      .strictObject({
        list: contentView.optional(),
        ...displayOptions,
        width: z.enum(['normal', 'narrow', 'full']).optional(),
        byline: z.boolean().optional(),
        forum: z.boolean().optional(),
        related: z.boolean().optional(),
        gift: z
          .strictObject({
            visible: z.boolean().optional(),
            tier: z.uuid().optional(),
            months: z.literal(GIFT_MONTHS).optional(),
            text: z.string().max(120).optional(),
            showImage: z.boolean().optional(),
            image: z.uuid().optional(),
          })
          .optional(),
      })
      .optional(),
    pages: z.array(page).min(1).max(32).refine(unique),
    nav: z.array(link).max(32).refine(unique),
    foot: z.array(link).max(32).refine(unique),
  })
  .refine(
    (s) =>
      s.pages.every((p, i) => (i === 0 ? p.id === 'home' && p.slug === '' : validSlug(p.slug))) &&
      new Set(s.pages.map((p) => p.slug)).size === s.pages.length &&
      s.pages.flatMap((p) => p.blocks).length <= 250 &&
      s.pages.flatMap((p) => p.blocks).filter((b) => b.social).length <= 1 &&
      new TextEncoder().encode(JSON.stringify(s)).byteLength <= 220000,
  );
export type Website = z.infer<typeof website>;
export type Block = z.infer<typeof block>;
export type Kind = Block['kind'];
export type SiteLink = z.infer<typeof link>;
export type WebPage = Website['pages'][number];
// Einmal platzierte Bereiche dürfen nach Löschen oder Ausblenden nicht automatisch wiederkehren.
export function managedAreas(site: Website) {
  return optionalAreas.filter(
    (kind) =>
      site.managedAreas?.includes(kind) || site.pages.some((p) => p.blocks.some((b) => b.kind === kind)),
  );
}
export type Destination = {
  key: string;
  title: string;
  path: string;
  group: string;
  img?: string;
  /** Nur für den Milchglas-Endpunkt, nie als freigegebenes Bild verwenden. */
  blurredImg?: string;
  roomIcon?: string;
  roomAccess?: 'follower' | 'member';
  desc?: string;
  dateLabel?: string;
  sponsor_name?: string;
  excerpt?: string;
  likes?: number;
  comments?: number;
  locked?: boolean;
  parents?: string[];
  tags?: string[];
};
export type PublishedWebsite = { site: Website; targets: Destination[]; aliases: Record<string, string> };
export type Version = { date: string; site: Website | null };
export type SavedTemplate = { id: string; name: string; site: Website };
export type EditorState = {
  revision: number;
  basis: string;
  draft: Website | null;
  live: Website | null;
  templates: SavedTemplate[];
  history: Version[];
  targets: Destination[];
  images: string[];
};
export const anchor = (p: WebPage, b: Block) => 'anchor:' + p.id + ':' + b.id;
export const sectionKey = (b: Block) =>
  (({ club: 'offers', bio: 'about', hero: 'header' }) as Record<string, string>)[b.kind] ?? b.kind;
export const sectionName = (p: WebPage, b: Block) =>
  'abschnitt-' +
  (p.id === 'home' && p.blocks.find((x) => x.visible && x.kind === b.kind)?.id === b.id
    ? sectionKey(b)
    : 'block-' + b.id);
export const localTargets = (site: Website): Destination[] =>
  site.pages.flatMap((p) => [
    { key: 'page:' + p.id, title: p.name, path: '/' + p.slug, group: 'Seiten' },
    ...p.blocks
      .filter((b) => b.visible)
      .map((b) => ({
        key: anchor(p, b),
        title: b.title || b.kind,
        path: '/' + p.slug + '#' + sectionName(p, b),
        group: 'Abschnitte',
        desc: p.name,
      })),
  ]);
export const imageIds = (site: Website) =>
  Array.from(
    new Set(
      [
        site.logo,
        site.article?.gift?.image,
        ...site.pages.flatMap((p) => p.blocks.flatMap((b) => [b.img, b.avatar, ...(b.gallery ?? [])])),
      ].filter((s): s is string => !!s),
    ),
  );
export const available = (key: string | undefined, keys: Set<string>) =>
  !!key && (keys.has(key) || (key.startsWith('url:') && !!webAddress(key.slice(4))));
/** Tatsächliche Titelfläche einschliesslich der deckenden Unterlage über Fotos. */
export function blockColors(b: Block, style: Website['style']) {
  if (b.kind === 'hero' && !b.social && (b.arrange === 'split' || b.arrange === 'cinema'))
    return { background: '#101114', text: '#ffffff', overImage: true };
  const overImage = b.kind === 'football' && !!b.img;
  switch (b.tone) {
    case 'custom':
      return { background: b.background ?? style.bg, text: b.foreground ?? style.ink, overImage };
    case 'accent':
      return { background: style.color, text: textOn(style.color), overImage };
    case 'flip':
      return { background: style.ink, text: style.bg, overImage };
    case 'soft':
      return { background: mix(style.ink, style.bg, 0.07), text: style.ink, overImage };
    default:
      return { background: style.bg, text: style.ink, overImage };
  }
}
export function needsTitleContrast(b: Block, style: Website['style']) {
  if (!b.title.trim() && !b.social) return false;
  const colors = blockColors(b, style);
  return contrast(colors.background, b.titleColor ?? colors.text) < MIN_CONTRAST;
}
// Der klassische Titelbereich verlinkt standardmässig das Beitragsarchiv.
// Im Social-Profil zeigen die Reiter die Beiträge bereits. Der Entwurf behält den Link für die Rückkehr.
export function isSocialPostsShortcut(b: Block) {
  return !!b.social && b.target === 'hub:posts' && b.button?.trim() === 'Beiträge';
}

export function publicationIssue(site: Website, targets: Destination[]) {
  if (!site.brand.trim()) return 'Der Name der Website fehlt.';
  if (contrast(site.style.ink, site.style.bg) < MIN_CONTRAST)
    return 'Der Text braucht mehr Kontrast zum Hintergrund.';
  // Ohne explizite Farbe wählt der Header automatisch lesbaren Text.
  if (site.headerColor && contrast(site.headerColor, site.headerBackground ?? site.style.bg) < MIN_CONTRAST)
    return 'Bitte erhöhe den Kontrast in der Kopfzeile.';
  const footBg = site.footerBackground ?? site.style.bg;
  const footText = site.footerColor ?? site.style.ink;
  if (site.footerTitle?.trim() && contrast(site.footerTitleColor ?? footText, footBg) < MIN_CONTRAST)
    return 'Bitte erhöhe den Kontrast des Titels in der Fusszeile.';
  if (
    (site.footerText?.trim() || site.foot.some((l) => !l.hidden)) &&
    contrast(footText, footBg) < MIN_CONTRAST
  )
    return 'Bitte erhöhe den Kontrast in der Fusszeile.';
  const keys = new Set([...localTargets(site), ...targets].map((t) => t.key));
  const valid = (l: SiteLink) => l.hidden || (l.label.trim() && available(l.target, keys));
  const invalid = [...site.nav, ...site.foot].find((l) => !valid(l));
  if (invalid) return 'Bitte überprüfe den Link «' + invalid.label + '» unter Links.';
  for (const p of site.pages) {
    if (!p.name.trim() || !p.blocks.some((b) => b.visible))
      return 'Die Seite «' + p.name + '» braucht einen Namen und sichtbaren Inhalt.';
    for (const b of p.blocks.filter((b) => b.visible)) {
      const at =
        ' auf «' + p.name + '» im Abschnitt «' + (b.title || (b.kind === 'post' ? 'Beitrag' : b.kind)) + '».';
      if (
        (b.social &&
          (!b.social.tabs.length ||
            b.social.highlights.some((k) => !keys.has(k)) ||
            (b.social.board && !keys.has(b.social.board)))) ||
        (b.button && !isSocialPostsShortcut(b) && !available(b.target, keys)) ||
        (b.second && !available(b.secondTarget, keys)) ||
        b.items?.some((l) => !valid(l)) ||
        (b.order === 'manual' &&
          b.chosen?.some((v) => !targets.some((d) => d.key === v && matchesEntry(b, d)))) ||
        (b.filter && !keys.has(b.filter))
      )
        return 'Bitte überprüfe die Linkziele' + at;
      if (
        (['events', 'faq'].includes(b.kind) &&
          (!b.entries?.length ||
            b.entries.some(
              (e) =>
                !e.heading.trim() ||
                !e.body.trim() ||
                (b.kind === 'events' && !z.iso.date().safeParse(e.body).success),
            ))) ||
        (['text', 'quote'].includes(b.kind) && !b.text?.trim() && !b.title.trim()) ||
        (b.kind === 'button' && !b.button?.trim()) ||
        (b.kind === 'links' && !b.items?.length) ||
        (b.kind === 'series' && !b.gallery?.length) ||
        (b.order === 'manual' && !b.chosen?.length)
      )
        return 'Bitte ergänze den Inhalt' + at;
      const colors = blockColors(b, site.style);
      if (needsTitleContrast(b, site.style)) return 'Bitte erhöhe den Titelkontrast' + at;
      if (b.tone === 'custom' && contrast(colors.background, colors.text) < MIN_CONTRAST)
        return 'Bitte erhöhe den Kontrast' + at;
    }
  }
  return null;
}

export const feeds: Partial<Record<Block['kind'], string>> = {
  posts: 'post:',
  post: 'post:',
  shop: 'product:',
  courses: 'course:',
  forum: 'thread:',
  rooms: 'room:',
  club: 'tier:',
};

function matchesEntry(b: Block, d: Destination) {
  if (b.kind === 'forum' && d.key.startsWith('board:')) return !b.filter || b.filter === d.key;
  const prefix = feeds[b.kind];
  return !!prefix && d.key.startsWith(prefix) && (!b.filter || d.parents?.includes(b.filter));
}

export function selectableEntries(b: Block, targets: Destination[]) {
  return feeds[b.kind] ? targets.filter((d) => matchesEntry(b, d)) : [];
}

export function entriesFor(b: Block, targets: Destination[]) {
  const rows = selectableEntries(b, targets);
  if (b.order === 'manual') {
    const chosen = b.chosen ?? [];
    return (b.kind === 'post' ? chosen.slice(0, 1) : chosen).flatMap((k) => rows.filter((d) => d.key === k));
  }
  if ((b.kind === 'posts' || b.kind === 'post') && (b.order === 'popular' || b.order === 'discussed')) {
    // Bei gleichem Ergebnis bleibt die Reihenfolge der Veröffentlichung erhalten.
    const byLikes = (a: Destination, z: Destination) => (z.likes ?? 0) - (a.likes ?? 0);
    const byComments = (a: Destination, z: Destination) => (z.comments ?? 0) - (a.comments ?? 0);
    rows.sort((a, z) =>
      b.order === 'popular' ? byLikes(a, z) || byComments(a, z) : byComments(a, z) || byLikes(a, z),
    );
  }
  if (b.order === 'reverse') rows.reverse();
  if (b.kind === 'forum') {
    // Ohne freigegebenes Thema verweist die Karte direkt auf das jeweilige Forum.
    const threads = rows.filter((d) => d.key.startsWith('thread:'));
    const represented = new Set(threads.flatMap((d) => d.parents ?? []));
    const boards = rows.filter((d) => d.key.startsWith('board:') && !represented.has(d.key));
    return [...threads, ...boards].slice(0, b.limit ?? 4);
  }
  return rows.slice(0, b.kind === 'post' ? 1 : (b.limit ?? 4));
}

export function references(site: Website, { includeCrops = true } = {}) {
  const keys = new Set<string>();
  const add = (links: SiteLink[]) =>
    links.forEach((l) => {
      if (!l.hidden) keys.add(l.target);
    });
  add(site.nav);
  add(site.foot);
  const automatic = new Set<string>();
  for (const page of site.pages)
    for (const b of page.blocks) {
      if (!b.visible) continue;
      if (b.button && !isSocialPostsShortcut(b) && b.target) keys.add(b.target);
      if (b.second && b.secondTarget) keys.add(b.secondTarget);
      add(b.items ?? []);
      if (b.social) {
        const profile = b.social;
        profile.highlights.forEach((k) => keys.add(k));
        if (includeCrops) profile.crops?.forEach((c) => keys.add(c.post));
        for (const { key } of profile.tabs) {
          if (key === 'club') {
            if (profile.board) keys.add(profile.board);
            else automatic.add('board:');
          }
          if (key === 'chat') automatic.add('room:');
        }
      }
      if (b.filter) keys.add(b.filter);
      const prefix = feeds[b.kind];
      if (b.order === 'manual') b.chosen?.forEach((k) => keys.add(k));
      else if (prefix) automatic.add(prefix);
    }
  return { keys, automatic };
}

// Wenn ein Abschnitt auf eine Unterseite zieht, folgen Menü, Fusszeile, Linklisten und Buttons.
export function moveBlock(site: Website, from: WebPage, block: Block, to: WebPage): Website {
  if (from.id === to.id || to.blocks.length >= 64 || to.blocks.some((b) => b.id === block.id)) return site;
  const replace = (v: string) => (v === anchor(from, block) ? anchor(to, block) : v);
  const links = (list: SiteLink[]) => list.map((l) => ({ ...l, target: replace(l.target) }));
  return {
    ...site,
    nav: links(site.nav),
    foot: links(site.foot),
    pages: site.pages.map((p) => {
      const blocks =
        p.id === to.id
          ? [...p.blocks, block]
          : p.id === from.id
            ? p.blocks.filter((b) => b.id !== block.id)
            : p.blocks;
      return {
        ...p,
        blocks: blocks.map((b) => ({
          ...b,
          target: b.target && replace(b.target),
          secondTarget: b.secondTarget && replace(b.secondTarget),
          items: b.items && links(b.items),
        })),
      };
    }),
  };
}

/** Nur bereits für diese Ansicht freigegebene Ziele verwenden. Bei Gleichstand
 * bleibt die Reihenfolge der Veröffentlichung erhalten, wie im Beitragsarchiv. */
export function recommendationsFor(targets: Destination[], current: string) {
  const key = 'post:' + current;
  const source = targets.find((d) => d.key === key);
  const others = targets.filter((d) => d.key.startsWith('post:') && d.key !== key);
  const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [];
  const collections = new Set(source?.parents);
  const tags = new Set(source?.tags?.map((s) => s.toLowerCase()));
  const terms = new Set(words(source?.title ?? ''));
  const overlap = (set: Set<string>, values: string[] = []) => values.filter((s) => set.has(s)).length;
  const similar = others
    .map((d) => ({
      post: d,
      score:
        3 * overlap(collections, d.parents) +
        2 *
          overlap(
            tags,
            d.tags?.map((s) => s.toLowerCase()),
          ) +
        overlap(terms, [...new Set(words(d.title))]),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 9)
    .map(({ post }) => post);
  const popular = entriesFor(
    { id: 'popular', kind: 'posts', title: '', visible: true, order: 'popular', limit: 9 },
    others,
  );
  return { similar, popular };
}
