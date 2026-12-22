import { isMark, lockBlocks, LOCK_MESSAGE_MAX, POST_TEXT_MAX, POST_TITLE_MAX, toSlug } from '@aera/core/page';
import type { creators, DbLike } from '@aera/db';
import { z } from 'zod';
import { editing, requireOwnImage } from '../lib/creators';
import { enableFeature } from '../lib/page';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { draftView, postInclude, wasSold, type PostRow } from '../lib/posts';
import { postPrices, setPrices } from '../lib/prices';
import { invalidField, notFound, Problem } from '../lib/problem';
import { uniqueSlug } from '../lib/slug';
import { requireCreator, type Auth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const RESTORE_DAYS = 30;
const DAY = 24 * 3600 * 1000;
/** So weit im Voraus lässt sich ein Beitrag planen. */
const PLAN_DAYS = 366;

const textOf = (block: { content: unknown }) => (block.content as { text?: string }).text ?? '';

/**
 * Beiträge aus Text und Bild, für alle, Follower, Stufen oder einzeln zu kaufen. Video, Audio, Dateien, Umfragen und
 * der Versand per E-Mail folgen.
 */
const fields = {
  type: z.enum(['text', 'image']),
  title: z.string().trim().max(POST_TITLE_MAX),
  blocks: z
    .array(
      z.discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('paragraph'),
          content: z.strictObject({ text: z.string().trim().min(1).max(POST_TEXT_MAX) }),
          is_locked: z.boolean().optional(),
        }),
        z.strictObject({
          kind: z.literal(['paywall_start', 'paywall_end']),
          content: z.strictObject({}),
          is_locked: z.boolean().optional(),
        }),
      ]),
    )
    .max(500)
    .refine((blocks) => blocks.reduce((sum, b) => sum + textOf(b).length, 0) <= POST_TEXT_MAX, {
      message: 'Der Text ist zu lang',
    }),
  media: z.array(z.strictObject({ media_id: z.uuid(), is_locked: z.boolean() })).max(20),
  access: z
    .array(
      z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal(['public', 'follower', 'purchase']), tier_id: z.null().optional() }),
        z.strictObject({ kind: z.literal('tier'), tier_id: z.uuid() }),
      ]),
    )
    .min(1)
    .max(50),
  prices: postPrices,
  locked_visibility: z.enum(['blurred', 'title_only', 'hidden']),
  lock_message: z.string().trim().max(LOCK_MESSAGE_MAX).nullable(),
};
const createBody = z.strictObject(fields).partial().required({ type: true, title: true });
const updateBody = z.strictObject(fields).partial();
const params = z.object({ postId: z.uuid() });
type Access = z.infer<typeof fields.access>;

async function findPost(db: DbLike, creator_id: string, id: string): Promise<PostRow> {
  const post = await db.posts.findFirst({
    where: { id, creator_id, deleted_at: null },
    include: postInclude,
  });
  if (!post) throw notFound();
  return post;
}

const isPublic = (access: { kind: string }[]) => access.some((rule) => rule.kind === 'public');

async function setAccess(db: DbLike, creator: creators, auth: Auth, post: PostRow, access: Access) {
  // «Alle» schliesst jede engere Regel ein.
  const rules = isPublic(access)
    ? [{ kind: 'public', tier_id: null }]
    : access.map((rule) => ({ kind: rule.kind, tier_id: rule.tier_id ?? null }));
  const text = (list: { kind: string; tier_id: string | null }[]) =>
    [...new Set(list.map((r) => r.tier_id ?? r.kind))].sort();
  const before = text(post.post_access_rules);
  const after = text(rules);
  if (before.join() === after.join()) return;

  const added = rules.flatMap((r) => (r.tier_id && !before.includes(r.tier_id) ? [r.tier_id] : []));
  const usable = await db.tiers.count({
    where: { id: { in: added }, creator_id: creator.id, status: { not: 'archived' } },
  });
  if (usable !== new Set(added).size) throw invalidField('access', 'not_found', 'Diese Stufe gibt es nicht');

  await db.post_access_rules.deleteMany({ where: { post_id: post.id } });
  await db.post_access_rules.createMany({
    data: rules
      .filter((r, i) => rules.findIndex((x) => x.kind === r.kind && x.tier_id === r.tier_id) === i)
      .map((rule) => ({ creator_id: creator.id, post_id: post.id, ...rule })),
  });
  await db.sales_settings_log.create({
    data: {
      creator_id: creator.id,
      target_type: 'post',
      target_id: post.id,
      changed_by: auth.userId,
      before: { access: before },
      after: { access: after },
    },
  });
}

/** Schreibt Inhalt und Zugang und hält fest, welche Teile gesperrt und welche Texte durchsuchbar sind. */
async function save(
  db: DbLike,
  creator: creators,
  auth: Auth,
  id: string,
  { blocks, media, access, prices, ...data }: z.infer<typeof updateBody>,
) {
  const known = await findPost(db, creator.id, id);
  if (access) await setAccess(db, creator, auth, known, access);
  const rules = access ?? known.post_access_rules;
  const open = isPublic(rules);
  // Ein Preis gilt nur, solange der Beitrag einzeln zu kaufen ist.
  const single = !open && rules.some((rule) => rule.kind === 'purchase');
  if (prices || !single)
    await setPrices(db, creator, auth, { type: 'post', id }, single ? (prices ?? []) : []);
  if (blocks) {
    await db.post_blocks.deleteMany({ where: { post_id: id } });
    await db.post_blocks.createMany({
      data: lockBlocks(blocks, open).map((block, position) => ({
        creator_id: creator.id,
        post_id: id,
        position,
        kind: block.kind,
        content: block.content,
        is_locked: block.is_locked,
        char_count: textOf(block).length,
      })),
    });
  } else if (access) {
    for (const block of lockBlocks(known.post_blocks, open))
      await db.post_blocks.update({ where: { id: block.id }, data: { is_locked: block.is_locked } });
  }
  if (media) {
    const attached = new Set(known.post_media.map((m) => m.media_id));
    for (const { media_id } of media)
      if (!attached.has(media_id)) await requireOwnImage(db, creator.id, 'media', media_id, 'content');
    if (new Set(media.map((m) => m.media_id)).size !== media.length) {
      throw invalidField('media', 'duplicate', 'Jedes Bild kommt nur einmal vor');
    }
    await db.post_media.deleteMany({ where: { post_id: id } });
    await db.post_media.createMany({
      data: media.map((m, position) => ({
        creator_id: creator.id,
        post_id: id,
        position,
        ...m,
        is_locked: !open && m.is_locked,
      })),
    });
  } else if (access && open !== isPublic(known.post_access_rules)) {
    // Wird ein Beitrag geschlossen, sind zuerst alle Bilder gesperrt.
    await db.post_media.updateMany({ where: { post_id: id }, data: { is_locked: !open } });
  }
  const post = await findPost(db, creator.id, id);
  // Durchsuchbar ist nur, was alle lesen dürfen.
  const free = post.post_blocks.filter((b) => !b.is_locked && !isMark(b)).map(textOf);
  // Die Adresse folgt dem Titel, bis der Beitrag erscheint. Danach bleibt sie, damit geteilte Links gelten.
  const slug =
    data.title !== undefined && data.title !== known.title && known.published_at === null
      ? await uniqueSlug(toSlug(data.title) || 'beitrag', (startsWith) =>
          db.posts.findMany({
            where: { creator_id: creator.id, slug: { startsWith }, id: { not: id } },
            select: { slug: true },
          }),
        )
      : undefined;
  await db.posts.update({
    where: { id },
    data: { ...data, slug, search_text: free.join('\n') },
  });
  const saved = await findPost(db, creator.id, id);
  if (['published', 'scheduled'].includes(saved.status)) requireComplete(saved);
  return draftView(saved);
}

function requireComplete(post: PostRow) {
  if (!post.title) throw invalidField('title', 'missing', 'Ein Beitrag braucht einen Titel');
  if (post.type === 'image' && !post.post_media.length) {
    throw invalidField('media', 'missing', 'Ein Bildbeitrag braucht ein Bild');
  }
  const texts = post.post_blocks.filter((b) => !isMark(b));
  if (!texts.length && !post.post_media.length) {
    throw invalidField('blocks', 'missing', 'Ein Beitrag braucht Text oder ein Bild');
  }
  if (post.post_access_rules.some((r) => r.kind === 'purchase') && !post.prices.length) {
    throw invalidField('prices', 'missing', 'Ein einzeln verkaufter Beitrag braucht einen Preis');
  }
  if (!isPublic(post.post_access_rules) && ![...texts, ...post.post_media].some((part) => part.is_locked)) {
    throw invalidField('blocks', 'nothing_locked', 'Vom Beitrag ist nichts gesperrt');
  }
}

export async function postRoutes(app: App) {
  const { db } = app.ctx;

  app.get(
    '/posts',
    {
      config: { access: 'user' },
      schema: {
        querystring: pageQuery.extend({
          status: z.enum(['draft', 'scheduled', 'published', 'archived']).optional(),
          query: z.string().trim().max(POST_TITLE_MAX).optional(),
          from: z.iso.datetime({ offset: true }).optional(),
          to: z.iso.datetime({ offset: true }).optional(),
        }),
      },
    },
    async (request) => {
      const { where, ...args } = pageArgs(request.query);
      const { status = { not: 'archived' }, query, from, to } = request.query;
      const time = { gte: from, lt: to };
      const rows = await db.posts.findMany({
        where: {
          ...where,
          creator_id: requireCreator(request).creatorId,
          status,
          deleted_at: null,
          // «%» und «_» wären für die Datenbank Platzhalter.
          ...(query && { title: { contains: query.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } }),
          ...((from || to) && {
            OR: [{ published_at: time }, { status: 'scheduled', publish_at: time }],
          }),
        },
        include: postInclude,
        ...args,
      });
      return page(rows, request.query.limit, draftView);
    },
  );

  app.get('/posts/:postId/draft', { config: { access: 'user' }, schema: { params } }, async (request) =>
    draftView(await findPost(db, requireCreator(request).creatorId, request.params.postId)),
  );

  app.post('/posts', { config: { access: 'user' }, schema: { body: createBody } }, async (request, reply) => {
    const { access = [{ kind: 'public' }], ...content } = request.body;
    const view = await editing(request, async (tx, creator, auth) => {
      const { id } = await tx.posts.create({
        // Die vorläufige Adresse ersetzt save durch eine aus dem Titel.
        data: { creator_id: creator.id, type: content.type, title: '\n', slug: crypto.randomUUID() },
      });
      await enableFeature(tx, creator.id, 'posts');
      return save(tx, creator, auth, id, { ...content, access });
    });
    return reply.code(201).send(view);
  });

  app.patch(
    '/posts/:postId',
    { config: { access: 'user' }, schema: { params, body: updateBody } },
    (request) =>
      editing(request, (tx, creator, auth) => save(tx, creator, auth, request.params.postId, request.body)),
  );

  app.post(
    '/posts/:postId/publish',
    {
      config: { access: 'user' },
      schema: {
        params,
        body: z.strictObject({
          publish_at: z.iso.datetime({ offset: true }).nullable().optional(),
          send_as_email: z.literal(false).optional(),
        }),
      },
    },
    (request) =>
      editing(request, async (tx, creator) => {
        const post = await findPost(tx, creator.id, request.params.postId);
        const { publish_at } = request.body;
        if (post.status === 'published' && !publish_at) return draftView(post);
        if (post.status === 'blocked' || (publish_at && ['published', 'archived'].includes(post.status))) {
          throw new Problem(409, 'post_not_draft', 'Dieser Beitrag lässt sich nicht veröffentlichen');
        }
        requireComplete(post);
        const now = new Date();
        if (publish_at) {
          const time = new Date(publish_at);
          if (time <= now) throw invalidField('publish_at', 'past', 'Der Zeitpunkt ist schon vorbei');
          if (time.getTime() > now.getTime() + PLAN_DAYS * DAY) {
            throw invalidField('publish_at', 'too_late', 'Höchstens ein Jahr im Voraus');
          }
          await tx.posts.update({ where: { id: post.id }, data: { status: 'scheduled', publish_at: time } });
        } else {
          await tx.posts.update({
            where: { id: post.id },
            // Aus dem Archiv kehrt ein Beitrag an seinen alten Platz zurück.
            data: { status: 'published', publish_at: null, published_at: post.published_at ?? now },
          });
        }
        return draftView(await findPost(tx, creator.id, post.id));
      }),
  );

  app.post('/posts/:postId/unschedule', { config: { access: 'user' }, schema: { params } }, (request) =>
    editing(request, async (tx, creator) => {
      const post = await findPost(tx, creator.id, request.params.postId);
      // Der Worker kann schneller gewesen sein, darum zählt der Stand in der Datenbank.
      const { count } = await tx.posts.updateMany({
        where: { id: post.id, status: 'scheduled' },
        data: { status: 'draft', publish_at: null },
      });
      if (!count) throw new Problem(409, 'post_not_scheduled', 'Dieser Beitrag ist nicht geplant');
      return draftView(await findPost(tx, creator.id, post.id));
    }),
  );

  app.post('/posts/:postId/archive', { config: { access: 'user' }, schema: { params } }, (request) =>
    editing(request, async (tx, creator) => {
      const post = await findPost(tx, creator.id, request.params.postId);
      if (post.status === 'archived') return draftView(post);
      if (post.status !== 'published') {
        throw new Problem(409, 'post_not_published', 'Nur veröffentlichte Beiträge kommen ins Archiv');
      }
      await tx.posts.update({ where: { id: post.id }, data: { status: 'archived', pinned_at: null } });
      return draftView(await findPost(tx, creator.id, post.id));
    }),
  );

  app.put(
    '/posts/:postId/pin',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        const post = await findPost(tx, creator.id, request.params.postId);
        if (post.status !== 'published') {
          throw new Problem(409, 'post_not_published', 'Nur veröffentlichte Beiträge lassen sich anpinnen');
        }
        await tx.posts.updateMany({
          where: { creator_id: creator.id, pinned_at: { not: null }, id: { not: post.id } },
          data: { pinned_at: null },
        });
        if (!post.pinned_at)
          await tx.posts.update({ where: { id: post.id }, data: { pinned_at: new Date() } });
      });
      return reply.code(204).send();
    },
  );

  app.delete(
    '/posts/:postId/pin',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        const post = await findPost(tx, creator.id, request.params.postId);
        await tx.posts.update({ where: { id: post.id }, data: { pinned_at: null } });
      });
      return reply.code(204).send();
    },
  );

  app.delete('/posts/:postId', { config: { access: 'user' }, schema: { params } }, async (request, reply) => {
    await editing(request, async (tx, creator) => {
      const post = await findPost(tx, creator.id, request.params.postId);
      if (await wasSold(tx, post)) {
        throw new Problem(409, 'already_sold', 'Verkaufte Beiträge lassen sich nur archivieren');
      }
      await tx.posts.update({ where: { id: post.id }, data: { deleted_at: new Date(), pinned_at: null } });
    });
    return reply.code(204).send();
  });

  app.post('/posts/:postId/restore', { config: { access: 'user' }, schema: { params } }, (request) =>
    editing(request, async (tx, creator) => {
      const { count } = await tx.posts.updateMany({
        where: {
          id: request.params.postId,
          creator_id: creator.id,
          deleted_at: { gt: new Date(Date.now() - RESTORE_DAYS * DAY) },
        },
        data: { deleted_at: null },
      });
      if (!count) throw notFound();
      return draftView(await findPost(tx, creator.id, request.params.postId));
    }),
  );
}
