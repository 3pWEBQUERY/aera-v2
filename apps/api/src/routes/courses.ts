import {
  COURSE_LESSONS_MAX,
  COURSE_MODULES_MAX,
  COURSE_NAME_MAX,
  COURSE_TEXT_MAX,
  COURSE_TITLE_MAX,
  LESSON_KINDS,
  lessonBlocks,
  quizInput,
  RELEASE_DAYS_MAX,
} from '@aera/core/courses';
import { toSlug } from '@aera/core/page';
import type { creators, DbLike } from '@aera/db';
import { z } from 'zod';
import { courseInclude, courseViews, lessonInclude, lessonView, missingInCourse } from '../lib/courses';
import { editing, requireOwnContent, requireOwnImage } from '../lib/creators';
import { enableFeature } from '../lib/page';
import { namedPageArgs, page, searchPageQuery } from '../lib/pagination';
import { oncePrices, setPrices } from '../lib/prices';
import { invalidField, notFound } from '../lib/problem';
import { uniqueSlug } from '../lib/slug';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const fields = {
  name: z.string().trim().min(1).max(COURSE_NAME_MAX),
  description: z.string().trim().max(COURSE_TEXT_MAX).nullable(),
  cover_media_id: z.uuid().nullable(),
  status: z.enum(['draft', 'published', 'archived']),
  certificate: z.boolean(),
  prices: oncePrices,
  /** Stufen, die den Kurs enthalten (K-4). */
  tier_ids: z
    .array(z.uuid())
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, 'Jede Stufe nur einmal'),
};
const createBody = z.strictObject(fields).partial().required({ name: true });
const updateBody = z.strictObject(fields).partial();

const title = z.string().trim().min(1).max(COURSE_TITLE_MAX);
/** Freischaltung (K-3): ohne Angabe sofort, sonst nach Tagen oder an einem festen Tag. */
const schedule = {
  release_days: z.int().min(1).max(RELEASE_DAYS_MAX).nullable().optional(),
  release_at: z.iso.datetime({ offset: true }).nullable().optional(),
};
const oneSchedule = (body: { release_days?: number | null; release_at?: string | null }) =>
  !body.release_days || !body.release_at;
const onlyOne = { path: ['release_at'], message: 'Entweder nach Tagen oder an einem festen Tag' };
const createModule = z.strictObject({ title, ...schedule }).refine(oneSchedule, onlyOne);
const updateModule = z.strictObject({ title: title.optional(), ...schedule }).refine(oneSchedule, onlyOne);

const lessonFields = {
  title,
  blocks: lessonBlocks,
  media_id: z.uuid(),
  quiz: quizInput,
};
const createLesson = z
  .strictObject({ module_id: z.uuid(), kind: z.enum(LESSON_KINDS), ...lessonFields })
  .partial()
  .required({ module_id: true, kind: true, title: true });
const updateLesson = z.strictObject(lessonFields).partial();
const orderBody = z.strictObject({
  modules: z
    .array(z.strictObject({ id: z.uuid(), lesson_ids: z.array(z.uuid()).max(COURSE_LESSONS_MAX) }))
    .max(COURSE_MODULES_MAX),
});

const params = z.object({ courseId: z.uuid() });
const moduleParams = params.extend({ moduleId: z.uuid() });
const lessonParams = params.extend({ lessonId: z.uuid() });

async function findCourse(db: DbLike, creator_id: string, id: string) {
  const course = await db.courses.findFirst({ where: { id, creator_id }, include: courseInclude });
  if (!course) throw notFound();
  return course;
}

const freeSlug = (db: DbLike, creator_id: string, name: string, own?: string) =>
  uniqueSlug(toSlug(name) || 'kurs', (startsWith) =>
    db.courses.findMany({
      where: { creator_id, slug: { startsWith }, id: { not: own } },
      select: { slug: true },
    }),
  );

/** Kurse aus Modulen und Lektionen (K-1), ihr Zeitplan (K-3) und ihr Verkauf einzeln oder in einer Stufe (K-4). */
export async function courseRoutes(app: App) {
  const { db, env } = app.ctx;
  const config = { access: 'user' } as const;

  /** Fans sehen einen Kurs erst mit Inhalt und einem Weg hinein. */
  async function checked(tx: DbLike, creator: creators, id: string) {
    const course = await findCourse(tx, creator.id, id);
    const missing = course.status === 'published' && missingInCourse(course, creator.default_currency);
    if (missing) throw invalidField(missing, 'missing', 'Damit der Kurs erscheint, fehlt noch etwas');
    return (await courseViews(tx, env, [course]))[0]!;
  }

  async function setTiers(tx: DbLike, creator_id: string, course_id: string, ids: string[]) {
    // Eine archivierte Stufe bleibt für ihre bisherigen Mitglieder dabei, neu wählen lässt sie sich nicht.
    const known = await tx.course_tiers.findMany({ where: { course_id } });
    const added = ids.filter((id) => !known.some((row) => row.tier_id === id));
    const usable = await tx.tiers.count({
      where: { id: { in: added }, creator_id, status: { not: 'archived' } },
    });
    if (usable !== added.length) throw invalidField('tier_ids', 'not_found', 'Diese Stufe gibt es nicht');
    await tx.course_tiers.deleteMany({ where: { course_id, tier_id: { notIn: ids } } });
    await tx.course_tiers.createMany({ data: added.map((tier_id) => ({ creator_id, course_id, tier_id })) });
  }

  app.get('/courses', { config, schema: { querystring: searchPageQuery } }, async (request) => {
    const { where, ...args } = namedPageArgs(request.query);
    const rows = await db.courses.findMany({
      where: { ...where, creator_id: requireCreator(request).creatorId, status: { not: 'archived' } },
      include: courseInclude,
      ...args,
    });
    const views = new Map((await courseViews(db, env, rows)).map((view) => [view.id, view]));
    return page(rows, request.query.limit, (row) => views.get(row.id));
  });

  app.post('/courses', { config, schema: { body: createBody } }, async (request, reply) => {
    const { prices = [], tier_ids = [], ...data } = request.body;
    const view = await editing(request, async (tx, creator, auth) => {
      if (data.cover_media_id) await requireOwnImage(tx, creator.id, 'cover_media_id', data.cover_media_id);
      const { id } = await tx.courses.create({
        data: {
          ...data,
          slug: await freeSlug(tx, creator.id, data.name),
          creator_id: creator.id,
          published_at: data.status === 'published' ? new Date() : null,
        },
      });
      await setTiers(tx, creator.id, id, tier_ids);
      await setPrices(tx, creator, auth, { type: 'course', id }, prices);
      await enableFeature(tx, creator.id, 'courses');
      return checked(tx, creator, id);
    });
    return reply.code(201).send(view);
  });

  app.get('/courses/:courseId', { config, schema: { params } }, async (request) => {
    const course = await findCourse(db, requireCreator(request).creatorId, request.params.courseId);
    return (await courseViews(db, env, [course]))[0];
  });

  app.patch('/courses/:courseId', { config, schema: { params, body: updateBody } }, (request) =>
    editing(request, async (tx, creator, auth) => {
      const { prices, tier_ids, ...data } = request.body;
      const { id, ...course } = await findCourse(tx, creator.id, request.params.courseId);
      if (data.cover_media_id && data.cover_media_id !== course.cover_media_id)
        await requireOwnImage(tx, creator.id, 'cover_media_id', data.cover_media_id);
      // Solange niemand die Adresse kennt, folgt sie dem Namen.
      const slug =
        !course.published_at && data.name && data.name !== course.name
          ? await freeSlug(tx, creator.id, data.name, id)
          : undefined;
      const published_at =
        data.status === 'published' ? (course.published_at ?? new Date()) : course.published_at;
      await tx.courses.update({ where: { id }, data: { ...data, slug, published_at } });
      if (tier_ids) await setTiers(tx, creator.id, id, tier_ids);
      if (prices) await setPrices(tx, creator, auth, { type: 'course', id }, prices);
      return checked(tx, creator, id);
    }),
  );

  /** Käufer behalten den Kurs. Wer ihn über eine Stufe hatte, verliert ihn. */
  app.delete('/courses/:courseId', { config, schema: { params } }, async (request, reply) => {
    await editing(request, async (tx, creator) => {
      const { id } = await findCourse(tx, creator.id, request.params.courseId);
      await tx.courses.update({ where: { id }, data: { status: 'archived' } });
    });
    return reply.code(204).send();
  });

  app.post(
    '/courses/:courseId/modules',
    { config, schema: { params, body: createModule } },
    async (request, reply) => {
      const view = await editing(request, async (tx, creator) => {
        const course = await findCourse(tx, creator.id, request.params.courseId);
        if (course.modules.length >= COURSE_MODULES_MAX)
          throw invalidField('title', 'too_many', `Ein Kurs hat höchstens ${COURSE_MODULES_MAX} Module`);
        await tx.modules.create({
          data: {
            ...request.body,
            creator_id: creator.id,
            course_id: course.id,
            position: Math.max(-1, ...course.modules.map((module) => module.position)) + 1,
          },
        });
        return checked(tx, creator, course.id);
      });
      return reply.code(201).send(view);
    },
  );

  app.patch(
    '/courses/:courseId/modules/:moduleId',
    { config, schema: { params: moduleParams, body: updateModule } },
    (request) =>
      editing(request, async (tx, creator) => {
        const { courseId: course_id, moduleId: id } = request.params;
        const { release_days, release_at, ...data } = request.body;
        // Die eine Art löst die andere ab.
        const release = release_days
          ? { release_days, release_at: null }
          : release_at
            ? { release_at, release_days: null }
            : { release_days, release_at };
        const { count } = await tx.modules.updateMany({
          where: { id, course_id, creator_id: creator.id },
          data: { ...data, ...release },
        });
        if (!count) throw notFound();
        return checked(tx, creator, course_id);
      }),
  );

  app.delete(
    '/courses/:courseId/modules/:moduleId',
    { config, schema: { params: moduleParams } },
    (request) =>
      editing(request, async (tx, creator) => {
        const { courseId: course_id, moduleId: id } = request.params;
        const { count } = await tx.modules.deleteMany({ where: { id, course_id, creator_id: creator.id } });
        if (!count) throw notFound();
        return checked(tx, creator, course_id);
      }),
  );

  /** Ordnet Module und Lektionen neu; eine Lektion darf dabei in ein anderes Modul. */
  app.put('/courses/:courseId/order', { config, schema: { params, body: orderBody } }, (request) =>
    editing(request, async (tx, creator) => {
      const course = await findCourse(tx, creator.id, request.params.courseId);
      const { modules } = request.body;
      const same = (wanted: string[], known: { id: string }[]) =>
        wanted.length === known.length &&
        new Set(wanted).size === known.length &&
        known.every(({ id }) => wanted.includes(id));
      const complete =
        same(
          modules.map((module) => module.id),
          course.modules,
        ) &&
        same(
          modules.flatMap((module) => module.lesson_ids),
          course.modules.flatMap((module) => module.lessons),
        );
      if (!complete) throw invalidField('modules', 'incomplete', 'Die Reihenfolge nennt nicht alles einmal');
      await tx.$executeRaw`
        update modules m set position = o.position - 1
        from unnest(${modules.map((module) => module.id)}::uuid[]) with ordinality as o (id, position)
        where m.id = o.id and m.course_id = ${course.id}::uuid`;
      const lessons = modules.flatMap((module) =>
        module.lesson_ids.map((id, position) => ({ id, module_id: module.id, position })),
      );
      await tx.$executeRaw`
        update lessons l set module_id = o.module_id, position = o.position
        from jsonb_to_recordset(${JSON.stringify(lessons)}::jsonb) as o (id uuid, module_id uuid, position int)
        where l.id = o.id and l.course_id = ${course.id}::uuid`;
      return checked(tx, creator, course.id);
    }),
  );

  /** Ohne Video, Datei oder Fragen gibt es die Lektion nicht. */
  async function requireContent(
    tx: DbLike,
    creator_id: string,
    kind: string,
    { media_id, quiz }: { media_id?: string; quiz?: unknown },
    creating: boolean,
  ) {
    const wantsMedia = kind === 'video' || kind === 'file';
    if (media_id && !wantsMedia) throw invalidField('media_id', 'not_allowed', 'Diese Art hat keine Datei');
    if (quiz && kind !== 'quiz') throw invalidField('quiz', 'not_allowed', 'Diese Art hat keine Fragen');
    if (creating && wantsMedia && !media_id) throw invalidField('media_id', 'missing', 'Die Datei fehlt');
    if (creating && kind === 'quiz' && !quiz) throw invalidField('quiz', 'missing', 'Die Fragen fehlen');
    if (media_id) await requireOwnContent(tx, creator_id, media_id, kind, 'media_id');
  }
  const readLesson = async (tx: DbLike, creator_id: string, course_id: string, id: string) => {
    const lesson = await tx.lessons.findFirst({
      where: { id, course_id, creator_id },
      include: lessonInclude,
    });
    if (!lesson) throw notFound();
    return lesson;
  };

  app.post(
    '/courses/:courseId/lessons',
    { config, schema: { params, body: createLesson } },
    async (request, reply) => {
      const view = await editing(request, async (tx, creator) => {
        const course = await findCourse(tx, creator.id, request.params.courseId);
        const { kind, module_id } = request.body;
        const module = course.modules.find(({ id }) => id === module_id);
        if (!module) throw invalidField('module_id', 'not_found', 'Dieses Modul gibt es nicht');
        if (course.modules.flatMap(({ lessons }) => lessons).length >= COURSE_LESSONS_MAX)
          throw invalidField('title', 'too_many', `Ein Kurs hat höchstens ${COURSE_LESSONS_MAX} Lektionen`);
        await requireContent(tx, creator.id, kind, request.body, true);
        const { _max } = await tx.lessons.aggregate({ where: { module_id }, _max: { position: true } });
        const { id } = await tx.lessons.create({
          data: {
            ...request.body,
            creator_id: creator.id,
            course_id: course.id,
            position: (_max.position ?? -1) + 1,
          },
        });
        return lessonView(await readLesson(tx, creator.id, course.id, id));
      });
      return reply.code(201).send(view);
    },
  );

  app.get(
    '/courses/:courseId/lessons/:lessonId',
    { config, schema: { params: lessonParams } },
    async (request) => {
      const { courseId, lessonId } = request.params;
      return lessonView(await readLesson(db, requireCreator(request).creatorId, courseId, lessonId));
    },
  );

  app.patch(
    '/courses/:courseId/lessons/:lessonId',
    { config, schema: { params: lessonParams, body: updateLesson } },
    (request) =>
      editing(request, async (tx, creator) => {
        const { courseId, lessonId } = request.params;
        const { media_id, ...data } = request.body;
        const lesson = await readLesson(tx, creator.id, courseId, lessonId);
        const changed = media_id === lesson.media_id ? undefined : media_id;
        await requireContent(tx, creator.id, lesson.kind, { media_id: changed, quiz: data.quiz }, false);
        await tx.lessons.update({ where: { id: lessonId }, data: { ...data, media_id: changed } });
        return lessonView(await readLesson(tx, creator.id, courseId, lessonId));
      }),
  );

  app.delete(
    '/courses/:courseId/lessons/:lessonId',
    { config, schema: { params: lessonParams } },
    (request) =>
      editing(request, async (tx, creator) => {
        const { courseId, lessonId } = request.params;
        await readLesson(tx, creator.id, courseId, lessonId);
        await tx.lessons.delete({ where: { id: lessonId } });
        return checked(tx, creator, courseId);
      }),
  );
}
