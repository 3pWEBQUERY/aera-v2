import {
  gradeQuiz,
  HOLDER_NAME_MAX,
  QUIZ_ANSWERS_MAX,
  QUIZ_QUESTIONS_MAX,
  type Quiz,
} from '@aera/core/courses';
import type { DbLike } from '@aera/db';
import { giftCode } from '@aera/db/gifts';
import { recordActivity } from '@aera/db/members';
import { z } from 'zod';
import { renderCertificate } from '../lib/certificate';
import { certificateView, learningLesson, learningView, lessonInclude, openCourses } from '../lib/courses';
import { notFound, Problem } from '../lib/problem';
import { requestPageLocale } from '../lib/users';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const fileLabel = {
  de: 'zertifikat',
  en: 'certificate',
  es: 'certificado',
  fr: 'certificat',
  it: 'certificato',
  nl: 'certificaat',
  pt: 'certificado',
};

const params = z.object({ courseId: z.uuid() });
const lessonParams = params.extend({ lessonId: z.uuid() });

/** Kurs aus der Bibliothek ansehen: Fortschritt, Quiz und Zertifikat (K-2). */
export async function learningRoutes(app: App) {
  const { db, env } = app.ctx;
  const config = { access: 'user', guests: true } as const;

  async function requireCourse(tx: DbLike, userId: string, courseId: string) {
    if (!(await openCourses(tx, userId, [courseId])).size) throw notFound();
  }

  /** Lektionen eines Moduls, das noch nicht offen ist, gibt es für diese Person noch nicht (K-3). */
  async function requireLesson(
    tx: DbLike,
    userId: string,
    { courseId, lessonId }: z.infer<typeof lessonParams>,
  ) {
    const [row] = await tx.$queryRaw<{ allowed: boolean }[]>`
      select can_access(${userId}::uuid, 'lesson', ${lessonId}::uuid) as allowed`;
    const lesson = row?.allowed
      ? await tx.lessons.findFirst({ where: { id: lessonId, course_id: courseId }, include: lessonInclude })
      : null;
    if (!lesson) throw notFound();
    return lesson;
  }

  app.get('/library/courses/:courseId', { config, schema: { params } }, async (request) => {
    const { userId } = requireAuth(request);
    const { courseId } = request.params;
    await requireCourse(db, userId, courseId);
    return learningView(db, env, courseId, userId);
  });

  app.get(
    '/library/courses/:courseId/lessons/:lessonId',
    { config, schema: { params: lessonParams } },
    async (request) => {
      const { userId } = requireAuth(request);
      return learningLesson(db, await requireLesson(db, userId, request.params), userId);
    },
  );

  /** Hält fest, dass jemand die Lektion geöffnet oder abgeschlossen hat. Ein Quiz schliesst nur ab, wer es besteht. */
  app.put(
    '/library/courses/:courseId/lessons/:lessonId/progress',
    {
      config,
      schema: { params: lessonParams, body: z.strictObject({ completed: z.boolean().optional() }) },
    },
    async (request) => {
      const { userId: user_id } = requireAuth(request);
      const { completed } = request.body;
      const lesson = await requireLesson(db, user_id, request.params);
      if (completed !== undefined && lesson.kind === 'quiz')
        throw new Problem(409, 'quiz_required', 'Das Quiz schliesst ab, wer es besteht');
      const now = new Date();
      const { id: lesson_id, course_id, creator_id } = lesson;
      const completed_at = completed === undefined ? undefined : completed ? now : null;
      await db.lesson_progress.upsert({
        where: { user_id_lesson_id: { user_id, lesson_id } },
        create: { user_id, lesson_id, course_id, creator_id, completed_at },
        update: { opened_at: now, completed_at },
      });
      await recordActivity(db, creator_id, user_id);
      return learningView(db, env, course_id, user_id);
    },
  );

  app.post(
    '/library/courses/:courseId/lessons/:lessonId/quiz',
    {
      config,
      schema: {
        params: lessonParams,
        body: z.strictObject({
          /** Je Frage die Stellen der gewählten Antworten. */
          answers: z
            .array(
              z
                .array(
                  z
                    .int()
                    .min(0)
                    .max(QUIZ_ANSWERS_MAX - 1),
                )
                .max(QUIZ_ANSWERS_MAX),
            )
            .max(QUIZ_QUESTIONS_MAX),
        }),
      },
    },
    async (request) => {
      const { userId } = requireAuth(request);
      const lesson = await requireLesson(db, userId, request.params);
      if (lesson.kind !== 'quiz') throw notFound();
      const quiz = lesson.quiz as Quiz;
      const { answers } = request.body;
      if (answers.length !== quiz.questions.length)
        throw new Problem(409, 'quiz_changed', 'Das Quiz hat sich geändert');
      const { correct, score, passed } = gradeQuiz(quiz, answers);
      // In einer Anweisung, damit zwei Versuche zugleich beide zählen und das beste Ergebnis bleibt.
      await db.$executeRaw`
        insert into lesson_progress as p (user_id, lesson_id, course_id, creator_id, quiz_attempts, quiz_score, completed_at)
        values (${userId}::uuid, ${lesson.id}::uuid, ${lesson.course_id}::uuid, ${lesson.creator_id}::uuid, 1, ${score},
          case when ${passed} then now() end)
        on conflict (user_id, lesson_id) do update set opened_at = now(), quiz_attempts = p.quiz_attempts + 1,
          quiz_score = greatest(p.quiz_score, excluded.quiz_score), completed_at = coalesce(p.completed_at, excluded.completed_at)`;
      return { correct, score, passed };
    },
  );

  /** Stellt das Zertifikat aus, einmal je Person und Kurs. Der Name darauf steht danach fest. */
  app.post(
    '/library/courses/:courseId/certificate',
    {
      config,
      schema: {
        params,
        body: z.strictObject({ holder_name: z.string().trim().min(1).max(HOLDER_NAME_MAX) }),
      },
    },
    async (request, reply) => {
      const { userId: user_id } = requireAuth(request);
      const { courseId: course_id } = request.params;
      const row = await db.$transaction(async (tx) => {
        await requireCourse(tx, user_id, course_id);
        const course = await tx.courses.findUniqueOrThrow({
          where: { id: course_id },
          include: { creators: true },
        });
        const [left] = await tx.$queryRaw<{ total: number; open: number }[]>`
          select count(*)::int as total, (count(*) filter (where p.completed_at is null))::int as open
          from lessons l left join lesson_progress p on p.lesson_id = l.id and p.user_id = ${user_id}::uuid
          where l.course_id = ${course_id}::uuid`;
        if (!course.certificate || !left?.total || left.open)
          throw new Problem(409, 'course_incomplete', 'Das Zertifikat gibt es nach der letzten Lektion');
        return tx.certificates.upsert({
          where: { user_id_course_id: { user_id, course_id } },
          create: {
            // Die Jahreszahl hilft beim Ablegen, der Rest lässt sich nicht erraten.
            number: `${new Date().getUTCFullYear()}-${giftCode()}`,
            user_id,
            course_id,
            creator_id: course.creator_id,
            holder_name: request.body.holder_name,
            course_name: course.name,
            creator_name: course.creators.name,
          },
          update: {},
        });
      });
      return reply.code(201).send(certificateView(row));
    },
  );

  /** Das PDF bleibt der Person, auch wenn ihr Zugang zum Kurs endet. */
  app.get(
    '/library/courses/:courseId/certificate',
    { config, schema: { params } },
    async (request, reply) => {
      const { userId: user_id } = requireAuth(request);
      const row = await db.certificates.findUnique({
        where: { user_id_course_id: { user_id, course_id: request.params.courseId } },
        include: { users: true, courses: { include: { creators: { include: { themes: true } } } } },
      });
      if (!row) throw notFound();
      const locale = requestPageLocale(request);
      const pdf = await renderCertificate({
        locale,
        number: row.number,
        holder: row.holder_name,
        course: row.course_name,
        creator: row.creator_name,
        issuedAt: row.issued_at,
        timeZone: row.users.time_zone,
        color: row.courses.creators.themes?.accent_color ?? '#15181e',
        platform: new URL(env.WEB_ORIGIN).host,
      });
      return reply
        .type('application/pdf')
        .header('cache-control', 'private, no-store')
        .header('content-disposition', `attachment; filename="${fileLabel[locale]}-${row.number}.pdf"`)
        .send(pdf);
    },
  );
}
