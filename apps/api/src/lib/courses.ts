import { quizQuestions, type LessonKind, type Quiz } from '@aera/core/courses';
import type { DbLike, Prisma, promo_codes } from '@aera/db';
import type { Env } from '../env';
import { salePrice } from './discount';
import { imageView } from './images';
import { mediaView } from './media';
import { currentPrices, priceView } from './prices';

/** Einzelne Lektion samt Datei. Die Liste eines Kurses braucht Texte und Fragen nicht. */
const outline = {
  modules: {
    orderBy: { position: 'asc' },
    include: {
      lessons: {
        orderBy: { position: 'asc' },
        select: {
          id: true,
          kind: true,
          title: true,
          media_assets: { select: { status: true, duration_ms: true } },
        },
      },
    },
  },
} satisfies Prisma.coursesInclude;
export const courseInclude = {
  ...outline,
  prices: currentPrices,
  media_assets: true,
  course_tiers: { include: { tiers: true }, orderBy: { tiers: { rank: 'asc' } } },
} satisfies Prisma.coursesInclude;
export type CourseRow = Prisma.coursesGetPayload<{ include: typeof courseInclude }>;
type Lesson = CourseRow['modules'][number]['lessons'][number];

const duration = ({ media_assets: media }: Lesson) =>
  media?.duration_ms == null ? null : Number(media.duration_ms);
const lessonsOf = (course: Pick<CourseRow, 'modules'>) => course.modules.flatMap((module) => module.lessons);

/** Was fehlt, damit der Kurs erscheinen kann: Inhalt, und ein Preis oder eine Stufe (K-4). */
export function missingInCourse(course: CourseRow, currency: string) {
  if (!lessonsOf(course).length) return 'lessons';
  const sold = course.prices.some((price) => price.currency === currency);
  return sold || course.course_tiers.length ? null : 'prices';
}

/** Schema `Course`, die Ansicht im Studio. */
export async function courseViews(db: DbLike, env: Env, courses: CourseRow[]) {
  const ids = courses.map((course) => course.id);
  // Der Inhaber sieht sich den eigenen Kurs an, zählt aber nicht als Teilnehmer.
  const people = ids.length
    ? await db.$queryRaw<{ course_id: string; participants: number; completed: number }[]>`
        select p.course_id, count(*)::int as participants,
          (count(*) filter (where p.done >= (select count(*) from lessons l where l.course_id = p.course_id)))::int as completed
        from (
          select g.course_id, g.user_id, count(g.completed_at) as done from lesson_progress g
          join courses k on k.id = g.course_id join creators c on c.id = k.creator_id
          where g.course_id = any(${ids}::uuid[]) and g.user_id <> c.owner_user_id
          group by g.course_id, g.user_id
        ) p group by p.course_id`
    : [];
  return courses.map((course) => {
    const count = people.find((row) => row.course_id === course.id);
    return {
      id: course.id,
      name: course.name,
      slug: course.slug,
      description: course.description,
      cover: imageView(env, course.media_assets),
      status: course.status,
      certificate: course.certificate,
      prices: course.prices.map((price) => priceView(price)),
      tier_ids: course.course_tiers.map((row) => row.tier_id),
      modules: course.modules.map((module) => ({
        id: module.id,
        title: module.title,
        release_days: module.release_days,
        release_at: module.release_at,
        lessons: module.lessons.map((lesson) => ({
          id: lesson.id,
          kind: lesson.kind,
          title: lesson.title,
          duration_ms: duration(lesson),
          media_status: lesson.media_assets?.status ?? null,
        })),
      })),
      participants: count?.participants ?? 0,
      completed: count?.completed ?? 0,
      published_at: course.published_at,
      updated_at: course.updated_at,
    };
  });
}

export const lessonInclude = {
  media_assets: { include: { media_captions: { orderBy: { language: 'asc' } } } },
} satisfies Prisma.lessonsInclude;
export type LessonRow = Prisma.lessonsGetPayload<{ include: typeof lessonInclude }>;

/** Schema `CourseLesson`, samt der Lösung des Quiz und darum nur für den Creator. */
export const lessonView = (lesson: LessonRow) => ({
  id: lesson.id,
  course_id: lesson.course_id,
  module_id: lesson.module_id,
  kind: lesson.kind,
  title: lesson.title,
  blocks: lesson.blocks,
  media: lesson.media_assets && mediaView(lesson.media_assets),
  quiz: lesson.quiz as Quiz | null,
});

/** Welche dieser Kurse die Person gerade öffnen darf. */
export async function openCourses(db: DbLike, userId: string | null, ids: string[]) {
  if (!userId || !ids.length) return new Set<string>();
  const rows = await db.$queryRaw<{ id: string }[]>`
    select id from unnest(${ids}::uuid[]) as id where can_access(${userId}::uuid, 'course', id)`;
  return new Set(rows.map((row) => row.id));
}

type Translate = <T extends string | null>(text: T) => T;
/** Schema `CourseView`: was alle vom Kurs sehen, ohne den Inhalt der Lektionen. */
export async function publicCourseViews(
  db: DbLike,
  env: Env,
  courses: CourseRow[],
  userId: string | null,
  sales: promo_codes[],
  { t, membershipsOn }: { t: Translate; membershipsOn: boolean },
) {
  const owned = await openCourses(
    db,
    userId,
    courses.map((course) => course.id),
  );
  return courses.map((course) => {
    const lessons = lessonsOf(course);
    return {
      id: course.id,
      name: t(course.name),
      slug: course.slug,
      description: t(course.description),
      cover: imageView(env, course.media_assets),
      certificate: course.certificate,
      prices: course.prices.map((price) =>
        priceView(price, salePrice(sales, { kind: 'course', id: course.id }, price)),
      ),
      tiers: course.course_tiers
        .filter((row) => membershipsOn && row.tiers.status === 'published')
        .map(({ tiers }) => ({ id: tiers.id, name: t(tiers.name) })),
      lesson_count: lessons.length,
      video_ms: lessons.reduce((sum, lesson) => sum + (duration(lesson) ?? 0), 0),
      owned: owned.has(course.id),
    };
  });
}

/** Der Aufbau des Kurses für seine Seite. */
export const publicOutline = (course: CourseRow, t: Translate) =>
  course.modules
    .filter((module) => module.lessons.length)
    .map((module) => ({
      title: t(module.title),
      release_days: module.release_days,
      release_at: module.release_at,
      lessons: module.lessons.map((lesson) => ({
        title: t(lesson.title),
        kind: lesson.kind,
        duration_ms: duration(lesson),
      })),
    }));

/** Ein Kurs, wie ihn eine teilnehmende Person sieht. */
export async function learningView(db: DbLike, env: Env, courseId: string, userId: string) {
  const course = await db.courses.findUniqueOrThrow({
    where: { id: courseId },
    include: { ...outline, media_assets: true, creators: true },
  });
  const [progress, certificate, opening] = await Promise.all([
    db.lesson_progress.findMany({
      where: { course_id: courseId, user_id: userId },
      orderBy: { opened_at: 'desc' },
    }),
    db.certificates.findUnique({ where: { user_id_course_id: { user_id: userId, course_id: courseId } } }),
    db.$queryRaw<{ id: string; at: Date | null }[]>`
      select m.id, module_opens_at(${userId}::uuid, m.id) as at from modules m where m.course_id = ${courseId}::uuid`,
  ]);
  const done = new Set(progress.filter((row) => row.completed_at).map((row) => row.lesson_id));
  const own = course.creators.owner_user_id === userId;
  const now = new Date();
  const modules = course.modules
    .filter((module) => module.lessons.length)
    .map((module) => {
      const at = opening.find((row) => row.id === module.id)?.at ?? null;
      return {
        id: module.id,
        title: module.title,
        opens_at: at,
        is_open: own || at === null || at <= now,
        lessons: module.lessons.map((lesson) => ({
          id: lesson.id,
          kind: lesson.kind,
          title: lesson.title,
          duration_ms: duration(lesson),
          completed: done.has(lesson.id),
        })),
      };
    });
  const lessons = modules.flatMap((module) => module.lessons);
  const open = modules.filter((module) => module.is_open).flatMap((module) => module.lessons);
  const last = open.find((lesson) => lesson.id === progress[0]?.lesson_id);
  // Fertiges führt weiter: zur nächsten offenen Lektion danach, sonst zur ersten, die noch fehlt.
  const next =
    last && !last.completed
      ? last
      : (open.slice(last ? open.indexOf(last) + 1 : 0).find((lesson) => !lesson.completed) ??
        open.find((lesson) => !lesson.completed));
  return {
    id: course.id,
    name: course.name,
    slug: course.slug,
    description: course.description,
    cover: imageView(env, course.media_assets),
    creator: { name: course.creators.name, handle: course.creators.handle },
    modules,
    lesson_count: lessons.length,
    completed_count: lessons.filter((lesson) => lesson.completed).length,
    next_lesson_id: next?.id ?? null,
    certificate_enabled: course.certificate,
    certificate: certificate && certificateView(certificate),
  };
}

/** Schema `CourseCertificate`. */
export const certificateView = (row: { number: string; holder_name: string; issued_at: Date }) => ({
  number: row.number,
  holder_name: row.holder_name,
  issued_at: row.issued_at,
});

/** Schema `LearningLesson`: eine Lektion mit dem eigenen Stand, das Quiz ohne Lösung. */
export async function learningLesson(db: DbLike, lesson: LessonRow, user_id: string) {
  const [progress, watched] = await Promise.all([
    db.lesson_progress.findUnique({ where: { user_id_lesson_id: { user_id, lesson_id: lesson.id } } }),
    lesson.media_id
      ? db.content_progress.findUnique({
          where: { user_id_media_id: { user_id, media_id: lesson.media_id } },
        })
      : null,
  ]);
  const quiz = lesson.quiz as Quiz | null;
  return {
    id: lesson.id,
    module_id: lesson.module_id,
    kind: lesson.kind as LessonKind,
    title: lesson.title,
    blocks: lesson.blocks,
    media: lesson.media_assets?.deleted_at === null ? mediaView(lesson.media_assets) : null,
    position_ms: Number(watched?.position_ms ?? 0),
    quiz: quiz && quizQuestions(quiz),
    quiz_score: progress?.quiz_score ?? null,
    quiz_attempts: progress?.quiz_attempts ?? 0,
    completed: Boolean(progress?.completed_at),
  };
}
