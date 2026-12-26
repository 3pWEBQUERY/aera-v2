import {
  blockImages,
  linkBlockContent,
  linkSettings,
  planState,
  SINGLE_BLOCKS,
  type LinkBlockKind,
} from '@aera/core/link-page';
import type { DbLike, Prisma } from '@aera/db';
import type { z } from 'zod';
import type { Env } from '../env';
import { parseBody } from '../plugins/validation';
import { imageView } from './images';
import { pageView, type pageInclude } from './page';
import { invalidField, notFound } from './problem';

type PageRow = Prisma.pagesGetPayload<{ include: typeof pageInclude }>;
type Content = Record<string, unknown> & { from?: string; until?: string };

/** Baustein, wie ihn Besucher gerade auf einer veröffentlichten Seite sehen. */
export async function shownBlock(db: DbLike, id: string) {
  const block = await db.page_sections.findFirst({
    where: { id, is_visible: true, pages: { kind: 'links', creators: { status: 'published' } } },
    include: { pages: true },
  });
  if (!block || planState(block.content as object) !== 'live') throw notFound();
  return block;
}

/** Zahlen weiterer Link-Seiten tragen deren Kennung vorne, die der ersten nichts. */
export const statsKey = ({ id, slug }: { id: string; slug: string }, key = '') =>
  slug ? `${id}|${key}` : key;

/** Alle Bilder müssen fertige öffentliche Bilder dieses Creators sein. */
export async function requireImages(db: DbLike, creator_id: string, field: string, ids: string[]) {
  const wanted = [...new Set(ids)];
  const found = await db.media_assets.count({
    where: {
      id: { in: wanted },
      creator_id,
      purpose: 'public_image',
      kind: 'image',
      status: 'ready',
      deleted_at: null,
    },
  });
  if (found !== wanted.length) throw invalidField(field, 'not_found', 'Dieses Bild gibt es nicht');
}

/** Der Kopf steht zuoberst; was die Seite selbst zeigt, etwa die Angebote, kommt höchstens einmal vor. */
export async function checkedBlocks(
  db: DbLike,
  creator_id: string,
  sections: { kind: string; content: unknown }[],
) {
  const kinds = sections.map((s) => s.kind);
  const twice = SINGLE_BLOCKS.some((kind) => kinds.filter((k) => k === kind).length > 1);
  if (kinds[0] !== 'header' || twice)
    throw invalidField('sections', 'invalid_order', 'Der Kopf steht zuoberst, manche Bausteine nur einmal');
  const contents = sections.map(({ kind, content }) => {
    const schema: z.ZodType<object> | undefined = linkBlockContent[kind as LinkBlockKind];
    if (!schema) throw invalidField('sections', 'unknown_kind', 'Diesen Baustein gibt es hier nicht');
    return parseBody(schema, content);
  });
  await requireImages(db, creator_id, 'sections', contents.flatMap(blockImages));
  return contents;
}

/** Vom Editor vergebene Kennungen, die noch niemand hat. Doppelte und fremde ersetzt die Datenbank. */
export async function usableIds(db: DbLike, page_id: string, sections: { id?: string }[]) {
  const ids = sections.flatMap(({ id }) => id ?? []);
  const taken = await db.page_sections.findMany({
    where: { id: { in: ids }, page_id: { not: page_id } },
    select: { id: true },
  });
  const known = new Set(taken.map((row) => row.id));
  return new Set(ids.filter((id) => !known.has(id) && ids.indexOf(id) === ids.lastIndexOf(id)));
}

/** Gesperrte Links verraten ihre Adresse nicht. Nur was allein Followern gehört, ist nach dem Folgen offen. */
function publicContent(
  kind: string,
  { from: _from, until: _until, ...content }: Content,
  following: boolean,
) {
  if (kind === 'booking') {
    // Den Ort oder den Link zum Gespräch erfährt nur, wer gebucht hat.
    const { title, note, minutes } = content;
    return { title, note, minutes };
  }
  if (kind !== 'link' || !content.lock) return content;
  const { url, code: _code, ...rest } = content;
  return content.lock === 'follow' && following ? { ...rest, url } : rest;
}

/**
 * Link-Seite mit Bildern. Ohne `viewer` ist es die Fassung zum Bearbeiten; mit ihm fehlt alles, was gerade nicht auf
 * der Seite steht oder gesperrt ist.
 */
export async function linkPageView(
  db: DbLike,
  env: Env,
  page: PageRow,
  viewer?: { following: boolean; translate: (text: string) => string },
) {
  const view = pageView(env, page);
  const settings = linkSettings.parse(page.settings);
  if (viewer && settings.intro) settings.intro = viewer.translate(settings.intro);
  const sections = view.sections.filter(
    ({ is_visible, content }) => !viewer || (is_visible && planState(content as Content) === 'live'),
  );
  const { background } = settings;
  const ids = [
    ...sections.flatMap(({ content }) => blockImages(content as object)),
    ...(background?.kind === 'image' ? [background.image_media_id] : []),
  ];
  const media = ids.length
    ? await db.media_assets.findMany({ where: { id: { in: ids }, creator_id: page.creator_id } })
    : [];
  const withImage = <T extends object>(item: T) => {
    const { image_media_id: id } = item as { image_media_id?: string };
    return id ? { ...item, image: imageView(env, media.find((m) => m.id === id) ?? null) } : item;
  };
  return {
    ...view,
    settings: { ...settings, ...(background && { background: withImage(background) }) },
    sections: sections.map((section) => {
      const content = section.content as Content;
      const shown = withImage(viewer ? publicContent(section.kind, content, viewer.following) : content);
      return {
        ...section,
        content: {
          ...shown,
          ...(Array.isArray(content.items) && {
            items: content.items.map((item: object) => withImage(item)),
          }),
        },
      };
    }),
  };
}
