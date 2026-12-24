import {
  GOAL_COUNTS,
  GOAL_TARGET_MAX,
  GOAL_TARGET_MIN,
  GOAL_TEXT_MAX,
  GOAL_TITLE_MAX,
  GOALS_MAX,
  goalState,
} from '@aera/core/goals';
import type { DbLike } from '@aera/db';
import { openGoal } from '@aera/db/goals';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { goalView } from '../lib/goals';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const text = (max: number, min = 0) =>
  z
    .string()
    .transform((v) => v.replaceAll('\0', '').trim())
    .pipe(z.string().min(min).max(max));
const fields = {
  title: text(GOAL_TITLE_MAX, 1),
  text: text(GOAL_TEXT_MAX),
  target_minor: z.number().int().min(GOAL_TARGET_MIN).max(GOAL_TARGET_MAX),
  counts: z.enum(GOAL_COUNTS),
  ends_at: z.iso
    .datetime({ offset: true })
    .transform((at) => new Date(at))
    .nullable(),
};
const createInput = z.strictObject({
  ...fields,
  text: fields.text.default(''),
  counts: fields.counts.default('tips'),
  ends_at: fields.ends_at.default(null),
});
const updateInput = z.strictObject({ ...fields, closed: z.boolean() }).partial();
const params = z.object({ goalId: z.uuid() });

const requireFuture = (at: Date | null | undefined) => {
  if (at && at <= new Date())
    throw invalidField('ends_at', 'too_early', 'Das Ende liegt in der Vergangenheit');
};

/** Platz für ein neues offenes Ziel. Eines, dessen Zeit um ist, schliesst sich dafür von selbst. */
async function makeRoom(tx: DbLike, creator_id: string) {
  const open = await openGoal(tx, creator_id);
  if (!open) return;
  if (goalState(open) === 'running') throw new Problem(409, 'goal_running', 'Es läuft schon ein Ziel');
  await tx.funding_goals.update({
    where: { id: open.id },
    data: { closed_at: new Date(), updated_at: new Date() },
  });
}

/** Finanzierungsziel mit Zielbetrag und Fortschritt (E-11). */
export async function goalRoutes(app: App) {
  const { db } = app.ctx;

  app.get('/funding-goals', { config: { access: 'user' } }, async (request) => {
    const rows = await db.funding_goals.findMany({
      where: { creator_id: requireCreator(request).creatorId },
      orderBy: { id: 'desc' },
    });
    return { items: await Promise.all(rows.map((row) => goalView(db, row))) };
  });

  app.post(
    '/funding-goals',
    { config: { access: 'user' }, schema: { body: createInput } },
    async (request, reply) => {
      const row = await editing(request, async (tx, { id: creator_id, default_currency: currency }) => {
        requireFuture(request.body.ends_at);
        await makeRoom(tx, creator_id);
        if ((await tx.funding_goals.count({ where: { creator_id } })) >= GOALS_MAX)
          throw new Problem(409, 'too_many_goals', `Höchstens ${GOALS_MAX} Ziele`);
        return tx.funding_goals.create({ data: { ...request.body, creator_id, currency } });
      });
      return reply.code(201).send(await goalView(db, row));
    },
  );

  /** Ändert ein Ziel, beendet es (`closed`) oder öffnet es wieder. */
  app.patch(
    '/funding-goals/:goalId',
    { config: { access: 'user' }, schema: { params, body: updateInput } },
    async (request) => {
      const { closed, ...data } = request.body;
      const { goalId: id } = request.params;
      const row = await editing(request, async (tx, { id: creator_id }) => {
        const goal = await tx.funding_goals.findFirst({ where: { id, creator_id } });
        if (!goal) throw notFound();
        // Wer nur den Text eines abgelaufenen Ziels ändert, schickt das alte Ende wieder mit.
        if (data.ends_at?.getTime() !== goal.ends_at?.getTime()) requireFuture(data.ends_at);
        if (closed === false && goal.closed_at) await makeRoom(tx, creator_id);
        return tx.funding_goals.update({
          where: { id },
          data: {
            ...data,
            ...(closed !== undefined && { closed_at: closed ? (goal.closed_at ?? new Date()) : null }),
            updated_at: new Date(),
          },
        });
      });
      return goalView(db, row);
    },
  );

  /** Löscht nur das Ziel; die Zahlungen dazu bleiben, wie sie sind. */
  app.delete(
    '/funding-goals/:goalId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const { count } = await db.funding_goals.deleteMany({
        where: { id: request.params.goalId, creator_id: requireCreator(request).creatorId },
      });
      if (!count) throw notFound();
      return reply.code(204).send();
    },
  );
}
