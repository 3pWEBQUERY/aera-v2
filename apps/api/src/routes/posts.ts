import { isDeepStrictEqual } from 'node:util';
import {
  isMark,
  lockBlocks,
  opensLater,
  LOCK_MESSAGE_MAX,
  POST_TEXT_MAX,
  POST_TITLE_MAX,
  toSlug,
  TAG_MAX,
  TAGS_MAX,
} from '@aera/core/page';
import { richContent } from '@aera/core/rich-text';
import { MEDIA_TITLE_MAX, POLL_OPTION_MAX, POLL_OPTIONS_MAX, POLL_QUESTION_MAX } from '@aera/core/uploads';
import { rulesOf } from '@aera/core/sales-rules';
import { Prisma, type creators, type DbLike } from '@aera/db';
import { z } from 'zod';
import { postCounts } from '../lib/analytics';
import { setCollections, setTags } from '../lib/collections';
import { editing, requireOwnContent } from '../lib/creators';
import { enableFeature } from '../lib/page';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { draftView, isClosed, pollView, postInclude, wasSold, type PostRow } from '../lib/posts';
import { alignRelease, checkedRules, isRelease } from '../lib/post-rules';
import { setPrices } from '../lib/prices';
import { invalidField, notFound, Problem } from '../lib/problem';
import {
  findTemplate,
  previewSettings,
  requireTiers,
  postAccess,
  salesRules,
  salesSettings,
  tierIds,
  type PostAccess,
} from '../lib/sales';
import { uniqueSlug } from '../lib/slug';
import { requireAuth, requireCreator, type Auth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const RESTORE_DAYS = 30;
const DAY = 24 * 3600 * 1000;
/** So weit im Voraus lässt sich ein Beitrag planen. */
const PLAN_DAYS = 366;

const textOf = (block: { content: unknown }) => (block.content as { text?: string }).text ?? '';

/**
 * Beiträge für alle, Follower, Stufen oder einzeln zu kaufen.
 */
const fields = {
  type: z.enum(['text', 'image', 'video', 'audio', 'file', 'poll', 'link']),
  title: z.string().trim().max(POST_TITLE_MAX),
  blocks: z
    .array(
      z.discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('paragraph'),
          content: richContent.paragraph,
          is_locked: z.boolean().optional(),
        }),
        z.strictObject({
          kind: z.literal('heading'),
          content: richContent.heading,
          is_locked: z.boolean().optional(),
        }),
        z.strictObject({
          kind: z.literal('list'),
          content: richContent.list,
          is_locked: z.boolean().optional(),
        }),
        z.strictObject({
          kind: z.literal('quote'),
          content: richContent.quote,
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
  media: z
    .array(
      z.strictObject({
        media_id: z.uuid(),
        is_locked: z.boolean(),
        show_file_details: z.boolean().optional(),
        title: z.string().trim().min(1).max(MEDIA_TITLE_MAX).nullable().optional(),
        cover_media_id: z.uuid().nullable().optional(),
      }),
    )
    .max(30),
  link_url: z
    .url({ protocol: /^https?$/ })
    .max(2000)
    .nullable(),
  poll: z
    .strictObject({
      question: z.string().trim().min(1).max(POLL_QUESTION_MAX),
      options: z
        .array(z.string().trim().min(1).max(POLL_OPTION_MAX))
        .min(2)
        .max(POLL_OPTIONS_MAX)
        .refine((list) => new Set(list).size === list.length, { message: 'Antworten sind doppelt' }),
      multiple_choice: z.boolean(),
      closes_at: z.iso.datetime({ offset: true }).nullable().optional(),
    })
    .nullable(),
  ...salesSettings,
  access: postAccess,
  sales_rules: salesRules,
  preview_settings: previewSettings.nullable(),
  tags: z.array(z.string().trim().min(1).max(TAG_MAX)).max(TAGS_MAX * 2),
  collection_ids: z.array(z.uuid()).max(100),
  lock_message: z.string().trim().max(LOCK_MESSAGE_MAX).nullable(),
  send_as_email: z.boolean(),
  comments_enabled: z.boolean(),
};
const createBody = z.strictObject(fields).partial().required({ type: true, title: true });
const updateBody = z.strictObject(fields).partial();
/** Höchstens eine volle Seite der Liste. */
const bulkBody = z
  .strictObject({
    post_ids: z
      .array(z.uuid())
      .min(1)
      .max(100)
      .transform((ids) => [...new Set(ids)]),
    ...salesSettings,
    access: postAccess,
    sales_rules: salesRules,
    pricing_template_id: z.uuid(),
    preview_settings: previewSettings,
  })
  .partial()
  .required({ post_ids: true });
const params = z.object({ postId: z.uuid() });

async function findPost(db: DbLike, creator_id: string, id: string): Promise<PostRow> {
  const post = await db.posts.findFirst({
    where: { id, creator_id, deleted_at: null },
    include: postInclude,
  });
  if (!post) throw notFound();
  return post;
}

interface Rule {
  kind: string;
  tier_id?: string | null;
  available_from?: Date | string | null;
}
const isPublic = (access: Rule[]) => access.some((rule) => rule.kind === 'public' && !opensLater(rule));

async function setAccess(db: DbLike, creator: creators, auth: Auth, post: PostRow, access: PostAccess) {
  // «Alle» schliesst jede engere Regel ein.
  const rules = isPublic(access)
    ? [{ kind: 'public', tier_id: null, available_from: null }]
    : access.map((rule) => ({
        kind: rule.kind,
        tier_id: rule.tier_id ?? null,
        // Ein Datum in der Vergangenheit sagt nichts mehr.
        available_from: opensLater(rule) ? new Date(rule.available_from!) : null,
      }));
  const text = (list: Rule[]) =>
    [
      ...new Set(
        list.map((r) => {
          const way = r.tier_id ?? r.kind;
          return opensLater(r) ? `${way} ab ${new Date(r.available_from!).toISOString()}` : way;
        }),
      ),
    ].sort();
  const before = text(post.post_access_rules);
  const after = text(rules);
  if (before.join() === after.join()) return;

  const known = post.post_access_rules.map((r) => r.tier_id);
  const added = rules.flatMap((r) => (r.tier_id && !known.includes(r.tier_id) ? [r.tier_id] : []));
  await requireTiers(db, creator, added);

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

type PollInput = NonNullable<z.infer<typeof fields.poll>>;
/** Sobald jemand abgestimmt hat, bleiben Frage und Antworten. Sonst zählten Stimmen für etwas anderes. */
async function setPoll(db: DbLike, creator: creators, post: PostRow, poll: PollInput | null) {
  const old = post.polls;
  const same =
    old &&
    poll &&
    old.question === poll.question &&
    old.multiple_choice === poll.multiple_choice &&
    old.poll_options.map((o) => o.label).join('\n') === poll.options.join('\n');
  const closes_at = poll?.closes_at ? new Date(poll.closes_at) : null;
  if (same) {
    await db.polls.update({ where: { post_id: post.id }, data: { closes_at } });
    return;
  }
  if (old?.poll_options.some((o) => o._count.poll_votes)) {
    throw new Problem(409, 'poll_has_votes', 'In dieser Umfrage wurde schon abgestimmt');
  }
  if (old) await db.polls.delete({ where: { post_id: post.id } });
  if (!poll) return;
  await db.polls.create({
    data: {
      post_id: post.id,
      creator_id: creator.id,
      question: poll.question,
      multiple_choice: poll.multiple_choice,
      closes_at,
      poll_options: { create: poll.options.map((label, position) => ({ label, position })) },
    },
  });
}

/** Schreibt Inhalt und Zugang und hält fest, welche Teile gesperrt und welche Texte durchsuchbar sind. */
async function save(
  db: DbLike,
  creator: creators,
  auth: Auth,
  id: string,
  {
    blocks,
    media,
    access,
    prices,
    poll,
    tags,
    collection_ids,
    preview_settings,
    sales_rules,
    ...data
  }: z.infer<typeof updateBody>,
) {
  const row = await findPost(db, creator.id, id);
  // Die Freigabe nach N Tagen kommt am Schluss wieder dazu.
  const known = { ...row, post_access_rules: row.post_access_rules.filter((rule) => !isRelease(row, rule)) };
  requireLink(data.type ?? known.type, data.link_url === undefined ? known.link_url : data.link_url);
  requireEmailChoice(known, data.send_as_email);
  const release = sales_rules ? sales_rules.free_after_days : rulesOf(known).free_after_days;
  // «Nach N Tagen für alle» und «ab einem Datum für alle» wären dieselbe Regel doppelt.
  const wanted = access?.filter((rule) => release === null || rule.kind !== 'public' || !opensLater(rule));
  if (sales_rules && release === null && rulesOf(known).free_after_days !== null)
    await db.post_access_rules.deleteMany({
      where: { post_id: id, kind: 'public', available_from: { not: null } },
    });
  if (wanted) await setAccess(db, creator, auth, known, wanted);
  if (poll !== undefined) await setPoll(db, creator, known, poll);
  if (tags) await setTags(db, known, tags);
  if (collection_ids) await setCollections(db, known, collection_ids);
  const rules = wanted ?? known.post_access_rules;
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
      if (!attached.has(media_id)) await requireOwnContent(db, creator.id, media_id);
    const covers = new Set(known.post_media.map((m) => m.cover_media_id));
    for (const { cover_media_id } of media)
      if (cover_media_id && !covers.has(cover_media_id))
        await requireOwnContent(db, creator.id, cover_media_id, 'image');
    if (new Set(media.map((m) => m.media_id)).size !== media.length) {
      throw invalidField('media', 'duplicate', 'Jede Datei kommt nur einmal vor');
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
  let post = await findPost(db, creator.id, id);
  if (sales_rules || prices || access) {
    const before = rulesOf(known);
    const after = await checkedRules(db, creator, post, sales_rules ?? before, { open, single });
    if (!isDeepStrictEqual(after, before)) {
      await db.posts.update({ where: { id }, data: { sales_rules: { ...after } } });
      await db.sales_settings_log.create({
        data: {
          creator_id: creator.id,
          target_type: 'post',
          target_id: id,
          changed_by: auth.userId,
          before: { sales_rules: { ...before } },
          after: { sales_rules: { ...after } },
        },
      });
    }
    await alignRelease(db, { ...post, sales_rules: { ...after } });
    post = await findPost(db, creator.id, id);
  }
  if (post.post_media.some((m) => m.cover_media_id && !['audio', 'video'].includes(m.media_assets.kind)))
    throw invalidField('media', 'unsupported', 'Ein Cover gibt es nur für Audio und Video');
  // Durchsuchbar ist nur, was alle lesen dürfen. Bei «Nur Titel» verriete ein Treffer sonst den Anriss.
  const teaser = open || (data.locked_visibility ?? post.locked_visibility) === 'blurred';
  const free = (teaser ? post.post_blocks : []).filter((b) => !b.is_locked && !isMark(b)).map(textOf);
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
    data: {
      ...data,
      slug,
      search_text: free.join('\n'),
      preview_settings: preview_settings === null ? Prisma.DbNull : preview_settings,
    },
  });
  const saved = await findPost(db, creator.id, id);
  if (['published', 'scheduled'].includes(saved.status)) requireComplete(saved);
  return draftView(saved);
}

/** Der Versand gehört zum Erscheinen. Danach ist er unterwegs oder die Gelegenheit vorbei. */
function requireEmailChoice(post: PostRow, wish: boolean | undefined) {
  if (post.published_at && wish !== undefined && wish !== post.send_as_email)
    throw invalidField('send_as_email', 'too_late', 'Dieser Beitrag ist schon erschienen');
}

/** Das verlangt schon die Datenbank, auch von einem Entwurf. */
function requireLink(type: string, url: string | null | undefined) {
  if (type === 'link' && !url) throw invalidField('link_url', 'missing', 'Die Adresse des Links fehlt');
}

function requireComplete(post: PostRow) {
  if (!post.title) throw invalidField('title', 'missing', 'Ein Beitrag braucht einen Titel');
  const has = (kind: string) => post.post_media.some((m) => m.media_assets.kind === kind);
  if (['image', 'video', 'audio', 'file'].includes(post.type) && !has(post.type)) {
    throw invalidField('media', 'missing', 'Zu diesem Beitrag gehört eine Datei');
  }
  if (post.post_media.some((m) => m.media_assets.status === 'failed'))
    throw invalidField('media', 'failed', 'Ein Video liess sich nicht umwandeln');
  if (post.type === 'poll' && !post.polls) throw invalidField('poll', 'missing', 'Die Umfrage fehlt');
  const texts = post.post_blocks.filter((b) => !isMark(b));
  const whole = Boolean(post.polls || post.link_url);
  if (!texts.length && !post.post_media.length && !whole) {
    throw invalidField('blocks', 'missing', 'Ein Beitrag braucht Text oder ein Bild');
  }
  if (post.post_access_rules.some((r) => r.kind === 'purchase') && !post.prices.length) {
    throw invalidField('prices', 'missing', 'Ein einzeln verkaufter Beitrag braucht einen Preis');
  }
  // Umfrage und Link sind immer ganz gesperrt.
  if (
    !isPublic(post.post_access_rules) &&
    !whole &&
    ![...texts, ...post.post_media].some((part) => part.is_locked)
  ) {
    throw invalidField('blocks', 'nothing_locked', 'Vom Beitrag ist nichts gesperrt');
  }
}

/** «%» und «_» wären für die Datenbank Platzhalter. */
const has = (query: string) => ({
  contains: query.replace(/[\\%_]/g, '\\$&'),
  mode: 'insensitive' as const,
});

export async function postRoutes(app: App) {
  const { db } = app.ctx;

  app.get(
    '/posts',
    {
      config: { access: 'user', team: ['editorial'] },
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
          AND: [
            ...(query
              ? [{ OR: [{ title: has(query) }, { post_tags: { some: { tags: { name: has(query) } } } }] }]
              : []),
            ...(from || to
              ? [{ OR: [{ published_at: time }, { status: 'scheduled', publish_at: time }] }]
              : []),
          ],
        },
        include: postInclude,
        ...args,
      });
      const appeared = (post: PostRow) =>
        post.published_at !== null && !['draft', 'scheduled'].includes(post.status);
      const counts = await postCounts(
        db,
        rows.filter(appeared).map((r) => r.id),
      );
      return page(rows, request.query.limit, (post) => ({
        ...draftView(post),
        counts: appeared(post) ? counts(post.id) : null,
      }));
    },
  );

  app.get(
    '/posts/:postId/draft',
    { config: { access: 'user', team: ['editorial'] }, schema: { params } },
    async (request) =>
      draftView(await findPost(db, requireCreator(request).creatorId, request.params.postId)),
  );

  app.post(
    '/posts',
    { config: { access: 'user', team: ['editorial'] }, schema: { body: createBody } },
    async (request, reply) => {
      const { access = [{ kind: 'public' }], ...content } = request.body;
      requireLink(content.type, content.link_url);
      const view = await editing(request, async (tx, creator, auth) => {
        const { id } = await tx.posts.create({
          // Die vorläufige Adresse ersetzt save durch eine aus dem Titel.
          data: {
            creator_id: creator.id,
            type: content.type,
            link_url: content.link_url,
            title: '\n',
            slug: crypto.randomUUID(),
          },
        });
        await enableFeature(tx, creator.id, 'posts');
        return save(tx, creator, auth, id, { ...content, access });
      });
      return reply.code(201).send(view);
    },
  );

  app.patch(
    '/posts',
    { config: { access: 'user', team: ['editorial'] }, schema: { body: bulkBody } },
    async (request) => {
      const { post_ids, pricing_template_id, ...own } = request.body;
      const changes = await editing(request, async (tx, creator) => {
        const template =
          pricing_template_id && (await findTemplate(tx, creator.id, pricing_template_id)).settings;
        const all = {
          ...(template && {
            access: template.access,
            prices: template.prices,
            sales_rules: template.sales_rules,
            locked_visibility: template.locked_visibility ?? undefined,
          }),
          ...own,
        };
        if (all.access) await requireTiers(tx, creator, tierIds(all.access));
        return all;
      });
      // Jeder Beitrag für sich: Scheitert einer, bleibt er ganz unverändert und die übrigen gelten trotzdem.
      const failed: { id: string; code: string }[] = [];
      for (const id of post_ids) {
        try {
          await editing(request, (tx, creator, auth) => save(tx, creator, auth, id, changes));
        } catch (err) {
          if (!(err instanceof Problem)) throw err;
          failed.push({ id, code: err.errors?.[0]?.code ?? err.code });
        }
      }
      return { updated: post_ids.length - failed.length, failed };
    },
  );

  app.patch(
    '/posts/:postId',
    { config: { access: 'user', team: ['editorial'] }, schema: { params, body: updateBody } },
    (request) =>
      editing(request, (tx, creator, auth) => save(tx, creator, auth, request.params.postId, request.body)),
  );

  app.post(
    '/posts/:postId/publish',
    {
      config: { access: 'user', team: ['editorial'] },
      schema: {
        params,
        body: z.strictObject({
          publish_at: z.iso.datetime({ offset: true }).nullable().optional(),
          send_as_email: z.boolean().optional(),
        }),
      },
    },
    (request) =>
      editing(request, async (tx, creator) => {
        const post = await findPost(tx, creator.id, request.params.postId);
        const { publish_at, send_as_email } = request.body;
        requireEmailChoice(post, send_as_email);
        if (post.status === 'published' && !publish_at) return draftView(post);
        if (post.status === 'blocked' || (publish_at && ['published', 'archived'].includes(post.status))) {
          throw new Problem(409, 'post_not_draft', 'Dieser Beitrag lässt sich nicht veröffentlichen');
        }
        requireComplete(post);
        const now = new Date();
        const waiting = post.post_media.some((m) => m.media_assets.status === 'processing');
        if (publish_at) {
          const time = new Date(publish_at);
          if (time <= now) throw invalidField('publish_at', 'past', 'Der Zeitpunkt ist schon vorbei');
          if (time.getTime() > now.getTime() + PLAN_DAYS * DAY) {
            throw invalidField('publish_at', 'too_late', 'Höchstens ein Jahr im Voraus');
          }
          await tx.posts.update({
            where: { id: post.id },
            data: { status: 'scheduled', publish_at: time, send_as_email },
          });
        } else if (waiting && !post.published_at) {
          // Der Worker veröffentlicht ihn, sobald das Video umgewandelt ist.
          await tx.posts.update({
            where: { id: post.id },
            data: { status: 'scheduled', publish_at: now, send_as_email },
          });
        } else {
          await tx.posts.update({
            where: { id: post.id },
            // Aus dem Archiv kehrt ein Beitrag an seinen alten Platz zurück.
            data: {
              status: 'published',
              publish_at: null,
              published_at: post.published_at ?? now,
              send_as_email,
            },
          });
        }
        await alignRelease(tx, await findPost(tx, creator.id, post.id));
        return draftView(await findPost(tx, creator.id, post.id));
      }),
  );

  app.put(
    '/posts/:postId/vote',
    {
      config: { access: 'user', fromPages: true },
      schema: { params, body: z.strictObject({ option_ids: z.array(z.uuid()).max(POLL_OPTIONS_MAX) }) },
    },
    async (request) => {
      const { postId: post_id } = request.params;
      const { userId: user_id } = requireAuth(request);
      const chosen = [...new Set(request.body.option_ids)];
      return db.$transaction(async (tx) => {
        // Zwei Klicks zugleich ergäben sonst zwei Stimmen.
        await tx.$executeRaw`select pg_advisory_xact_lock(hashtextextended(${post_id + user_id}, 0))`;
        const [access] = await tx.$queryRaw<{ ok: boolean }[]>`
          select can_access(${user_id}::uuid, 'post', ${post_id}::uuid) as ok`;
        const read = () =>
          tx.posts.findFirst({
            where: { id: post_id, status: 'published', deleted_at: null },
            include: postInclude,
          });
        const post = access?.ok ? await read() : null;
        if (!post?.polls) throw notFound();
        if (isClosed(post.polls)) throw new Problem(409, 'poll_closed', 'Die Umfrage ist beendet');
        const known = post.polls.poll_options.map((o) => o.id);
        if (chosen.some((id) => !known.includes(id)))
          throw invalidField('option_ids', 'not_found', 'Diese Antwort gibt es nicht');
        if (chosen.length > 1 && !post.polls.multiple_choice)
          throw invalidField('option_ids', 'too_many', 'Nur eine Antwort ist möglich');
        await tx.poll_votes.deleteMany({ where: { post_id, user_id } });
        await tx.poll_votes.createMany({
          data: chosen.map((option_id) => ({ post_id, option_id, user_id })),
        });
        return pollView((await read())!.polls, chosen);
      });
    },
  );

  app.post(
    '/posts/:postId/unschedule',
    { config: { access: 'user', team: ['editorial'] }, schema: { params } },
    (request) =>
      editing(request, async (tx, creator) => {
        const post = await findPost(tx, creator.id, request.params.postId);
        // Der Worker kann schneller gewesen sein, darum zählt der Stand in der Datenbank.
        const { count } = await tx.posts.updateMany({
          where: { id: post.id, status: 'scheduled' },
          data: { status: 'draft', publish_at: null },
        });
        if (!count) throw new Problem(409, 'post_not_scheduled', 'Dieser Beitrag ist nicht geplant');
        await alignRelease(tx, await findPost(tx, creator.id, post.id));
        return draftView(await findPost(tx, creator.id, post.id));
      }),
  );

  app.post(
    '/posts/:postId/archive',
    { config: { access: 'user', team: ['editorial'] }, schema: { params } },
    (request) =>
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
    { config: { access: 'user', team: ['editorial'] }, schema: { params } },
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
    { config: { access: 'user', team: ['editorial'] }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        const post = await findPost(tx, creator.id, request.params.postId);
        await tx.posts.update({ where: { id: post.id }, data: { pinned_at: null } });
      });
      return reply.code(204).send();
    },
  );

  app.delete(
    '/posts/:postId',
    { config: { access: 'user', team: ['editorial'] }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        const post = await findPost(tx, creator.id, request.params.postId);
        if (await wasSold(tx, post)) {
          throw new Problem(409, 'already_sold', 'Verkaufte Beiträge lassen sich nur archivieren');
        }
        await tx.posts.update({ where: { id: post.id }, data: { deleted_at: new Date(), pinned_at: null } });
      });
      return reply.code(204).send();
    },
  );

  app.post(
    '/posts/:postId/restore',
    { config: { access: 'user', team: ['editorial'] }, schema: { params } },
    (request) =>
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
