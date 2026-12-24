import { REPORT_CATEGORIES, REPORT_TARGETS, REPORT_TEXT_MAX, reportDueAt } from '@aera/core/moderation';
import { z } from 'zod';
import { canOpenThread } from '../lib/forum';
import { findTarget, type Target } from '../lib/moderation';
import { invalidField, mfaRequired, Problem } from '../lib/problem';
import { normalizeEmail } from '../lib/users';
import { needsSecondFactor } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const reportBody = z
  .strictObject({
    target_type: z.enum(REPORT_TARGETS),
    target_id: z.uuid(),
    category: z.enum(REPORT_CATEGORIES),
    description: z.string().trim().min(1).max(REPORT_TEXT_MAX).optional(),
    email: z.email().max(254).optional(),
    copyright_claim: z
      .strictObject({
        rights_holder: z.string().trim().min(1).max(200),
        work_description: z.string().trim().min(1).max(REPORT_TEXT_MAX),
        original_url: z
          .url({ protocol: /^https?$/ })
          .max(2000)
          .optional(),
        // Ohne diese Erklärung ist es keine gültige Meldung einer Urheberrechtsverletzung.
        good_faith_statement: z.literal(true),
        signature: z.string().trim().min(1).max(200),
      })
      .optional(),
  })
  .refine((body) => (body.category === 'copyright') === (body.copyright_claim !== undefined), {
    path: ['copyright_claim'],
    message: 'Diese Angaben gehören zu einer Meldung wegen Urheberrecht',
  });

/** Meldungen von allen, auch ohne Konto (A-3, A-5). */
export async function reportRoutes(app: App) {
  const { db, env } = app.ctx;

  /** Melden lässt sich nur, was diese Person auch sieht. Sonst verriete die Antwort, dass es einen Entwurf gibt. */
  async function isVisible(target: Target, userId: string | null) {
    if (target.type === 'message') {
      if (!userId || target.user_id === userId || target.status !== 'sent') return false;
      const taking_part = { OR: [{ user_id: userId }, { creators: { owner_user_id: userId } }] };
      return (
        (await db.conversations.count({ where: { ...taking_part, messages: { some: { id: target.id } } } })) >
        0
      );
    }
    if (target.creator?.status !== 'published') return false;
    if (target.post_id) {
      const [post] = await db.$queryRaw<{ visible: boolean }[]>`
        select status in ('published', 'archived') and deleted_at is null
          and (status = 'published' and locked_visibility <> 'hidden' or can_access(${userId}::uuid, 'post', id)) as visible
        from posts where id = ${target.post_id}::uuid`;
      if (!post?.visible) return false;
    }
    if (target.thread_id)
      return target.status === 'visible' && (await canOpenThread(db, userId, target.thread_id));
    if (target.type === 'comment') return target.status === 'visible';
    return target.type !== 'product' || target.status === 'published';
  }

  app.post('/reports', { config: { perMinute: 5 }, schema: { body: reportBody } }, async (request, reply) => {
    const { auth } = request;
    if (auth && needsSecondFactor(auth)) throw mfaRequired();
    const { target_type, target_id, category, description, email, copyright_claim } = request.body;
    if (!auth && !email) throw invalidField('email', 'missing', 'Ohne Konto braucht es eine E-Mail-Adresse');
    const target = await findTarget(db, env, target_type, target_id);
    if (!target || !(await isVisible(target, auth?.userId ?? null))) {
      throw invalidField('target_id', 'not_found', 'Diesen Inhalt gibt es nicht');
    }
    if (auth) {
      const known = await db.reports.count({
        where: {
          reporter_user_id: auth.userId,
          target_type,
          target_id,
          category,
          status: { in: ['open', 'in_review'] },
        },
      });
      if (known) throw new Problem(409, 'already_reported', 'Das hast du schon gemeldet');
    }
    const report = await db.reports.create({
      data: {
        creator_id: target.creator?.id,
        reporter_user_id: auth?.userId,
        reporter_email: auth ? undefined : normalizeEmail(email!),
        target_type,
        target_id,
        category,
        description,
        copyright_claim,
        due_at: reportDueAt(category),
      },
    });
    return reply.code(201).send({ id: report.id, status: report.status });
  });
}
