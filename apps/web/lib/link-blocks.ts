import {
  blockImages,
  embedOf,
  LINK_TITLE_MAX,
  linkBlockContent,
  networkOf,
  NETWORKS,
  planState,
  SOCIALS_MAX,
  socialUrl,
  type LinkBlockKind,
  type Network,
  type PlanState,
} from '@aera/core/link-page';
import { webAddress } from '@aera/core/page';
import type { ApiImage, LinkBlock } from './types';

/** Eingaben eines Bausteins, auch halb fertige. Bilder tragen neben der Kennung das Bild selbst. */
export type Draft = Record<string, unknown> & {
  title?: string;
  url?: string;
  note?: string;
  label?: string;
  text?: string;
  code?: string;
  lock?: string;
  layout?: string;
  attention?: string;
  image?: ApiImage | null;
  image_media_id?: string;
  from?: string;
  until?: string;
  items?: DraftItem[];
};
export type DraftItem = Record<string, string | ApiImage | null | undefined>;
export interface DraftBlock {
  id: string;
  kind: LinkBlockKind;
  is_visible: boolean;
  draft: Draft;
  /** Letzter vollständiger Stand. Er bleibt auf der Seite, während jemand tippt. */
  content: object | null;
}

const url = (value: unknown) => (typeof value === 'string' ? (webAddress(value) ?? value.trim()) : undefined);
/** Leere Felder und Bilder fallen weg, Adressen bekommen ihr «https://». */
function clean(item: object, kind: LinkBlockKind): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(item).flatMap(([key, value]) => {
      if (key === 'image' || value === undefined || value === null) return [];
      // Ein gelöschtes oder gesperrtes Bild liesse sich nicht mehr sichern.
      if (key === 'image_media_id' && (item as DraftItem).image === null) return [];
      if (typeof value !== 'string') return [[key, value]];
      if (!value.trim()) return [];
      if (key !== 'url') return [[key, value.trim()]];
      const network = (item as { network?: Network }).network;
      return [[key, kind === 'socials' && network ? (socialUrl(network, value) ?? value) : url(value)]];
    }),
  );
}

/** Ob in dieser Zeile alles stimmt. Was dem Baustein sonst fehlt, etwa der Titel, zählt hier nicht. */
export const itemComplete = (kind: LinkBlockKind, item: DraftItem) =>
  !linkBlockContent[kind]
    .safeParse({ items: [clean(item, kind)] })
    .error?.issues.some(({ path }) => path[0] === 'items' && path.length > 1);

/** Macht aus den Eingaben den Inhalt für die API, oder null, solange etwas Nötiges fehlt oder nicht stimmt. */
export function toContent(kind: LinkBlockKind, draft: Draft): object | null {
  const schema = linkBlockContent[kind];
  const { items, ...rest } = draft;
  const content = clean(rest, kind);
  if (kind === 'link' && content.lock !== 'code') delete content.code;
  if (items) {
    // Eine halb ausgefüllte Zeile hält die übrigen nicht auf.
    content.items = items.filter((item) => itemComplete(kind, item)).map((item) => clean(item, kind));
  }
  const result = schema.safeParse(content);
  return result.success ? result.data : null;
}

export const toDraft = ({ id, kind, is_visible, content }: LinkBlock): DraftBlock => ({
  id,
  kind,
  is_visible,
  draft: content as Draft,
  content: toContent(kind, content as Draft),
});

/** Bausteine so, wie die Seite sie jetzt zeigt, für die Vorschau. */
export function toView(blocks: DraftBlock[]): LinkBlock[] {
  return blocks.flatMap(({ id, kind, is_visible, content, draft }) => {
    if (!content || !is_visible || planState(content) !== 'live') return [];
    const images = new Map(
      [draft, ...(draft.items ?? [])].flatMap(({ image_media_id, image }) =>
        image_media_id && image ? [[image_media_id as string, image as ApiImage] as const] : [],
      ),
    );
    const pictured = (item: object) => {
      const [image] = blockImages({ ...item, items: undefined });
      return image ? { ...item, image: images.get(image) ?? null } : item;
    };
    const { items } = content as { items?: object[] };
    return [
      {
        id,
        kind,
        is_visible,
        content: { ...pictured(content), ...(items && { items: items.map(pictured) }) },
      },
    ] as LinkBlock[];
  });
}

export type BlockState = 'incomplete' | 'locked' | Exclude<PlanState, 'live'>;
export function blockStates({ kind, draft }: DraftBlock): BlockState[] {
  const plan = planState(draft);
  return [
    ...(!toContent(kind, draft) || draft.items?.some((item) => !itemComplete(kind, item))
      ? ['incomplete' as const]
      : []),
    ...(plan === 'live' ? [] : [plan]),
    ...(draft.lock ? ['locked' as const] : []),
  ];
}

/** Name eines Bausteins in der Liste und in Auswertungen; leer, wenn nur seine Art etwas sagt. */
export function blockTitle(
  { kind, draft }: Pick<DraftBlock, 'kind' | 'draft'>,
  network: Record<string, string>,
) {
  if (kind === 'text') return draft.text?.trim().split('\n')[0]?.slice(0, 80) ?? '';
  if (kind === 'contact') return String(draft.name ?? '').trim();
  if (kind === 'socials')
    return (draft.items ?? [])
      .filter((item) => item.url)
      .map((item) => network[item.network as string])
      .join(', ');
  if (kind === 'embed') return draft.title?.trim() || (embedOf(draft.url ?? '')?.name ?? '');
  return draft.title?.trim() ?? '';
}

export const newBlock = (kind: LinkBlockKind, draft: Draft = {}): DraftBlock => ({
  id: crypto.randomUUID(),
  kind,
  is_visible: true,
  draft,
  content: toContent(kind, draft),
});

/** Profil zu einer Adresse oder E-Mail, etwa «instagram.com/mira». Ein einzelner Beitrag ist kein Profil. */
export function profileOf(input: string): { network: Network; url: string } | null {
  const mail = socialUrl('email', input);
  if (mail) return { network: 'email', url: mail };
  const address = webAddress(input);
  const network = address && networkOf(address);
  if (!network || !NETWORKS[network].base) return null;
  const bare = (value: string) => value.replace(/^https?:\/\/(www\.|m\.)?/, '');
  const base = bare(NETWORKS[network].base);
  const rest = bare(address).split(/[?#]/)[0]!.replace(/\/$/, '');
  return rest.startsWith(base) && /^[^/]+$/.test(rest.slice(base.length)) ? { network, url: address } : null;
}

/** Macht aus einer eingefügten Adresse den passenden Baustein; ein Profil kommt zu den übrigen Profilen. */
export function addAddress(blocks: DraftBlock[], input: string): { blocks: DraftBlock[]; id: string } | null {
  const add = (block: DraftBlock) => ({ blocks: [...blocks, block], id: block.id });
  const profile = profileOf(input);
  if (profile) {
    const row = blocks.find((block) => block.kind === 'socials');
    const items = [...(row?.draft.items ?? []), profile];
    if (items.length > SOCIALS_MAX) return null;
    // Profile stehen wie gewohnt gleich unter dem Namen.
    if (!row) {
      const block = newBlock('socials', { items });
      return { blocks: [...blocks.slice(0, 1), block, ...blocks.slice(1)], id: block.id };
    }
    const draft = { ...row.draft, items };
    const next = { ...row, draft, content: toContent('socials', draft) ?? row.content };
    return { blocks: blocks.map((block) => (block === row ? next : block)), id: row.id };
  }
  const address = webAddress(input);
  if (!address) return null;
  if (embedOf(address)) return add(newBlock('embed', { url: address }));
  const network = networkOf(address);
  const title = network ? NETWORKS[network].name : new URL(address).hostname.replace(/^www\./, '');
  return add(newBlock('link', { title: title.slice(0, LINK_TITLE_MAX), url: address }));
}

/** Teile des Editors mit ihrem Namen in der Adresse. */
export const LINK_PARTS = {
  blocks: 'inhalt',
  look: 'aussehen',
  share: 'teilen',
  requests: 'anfragen',
  stats: 'auswertung',
} as const;
export type LinkPart = keyof typeof LINK_PARTS;
