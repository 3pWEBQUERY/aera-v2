import {
  AUTOMATION_ACCESS_MAX_DAYS,
  AUTOMATION_DELAY_MAX_HOURS,
  AUTOMATION_NAME_MAX,
  AUTOMATION_STEPS_MAX,
  AUTOMATIONS_MAX,
  forTiers,
  TRIGGERS,
  type Trigger,
} from '@aera/core/automations';
import { MESSAGE_MAX } from '@aera/core/inbox';
import type { automations, DbLike, Prisma } from '@aera/db';
import { isOffered, type AccessKind } from '@aera/db/access';
import { actionsOf, type Conditions } from '@aera/db/automations';
import { z } from 'zod';
import { automationTargets } from '../lib/studio-choices';
import { editing } from '../lib/creators';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const text = (max: number) =>
  z
    .string()
    .transform((v) => v.replaceAll('\0', '').trim())
    .pipe(z.string().min(1).max(max));
const delay_hours = z.number().int().min(0).max(AUTOMATION_DELAY_MAX_HOURS);
const ids = z.array(z.uuid()).max(100);

const body = z
  .strictObject({
    name: text(AUTOMATION_NAME_MAX),
    trigger: z.enum(TRIGGERS),
    tier_ids: ids,
    item_ids: ids,
    once: z.boolean(),
    enabled: z.boolean(),
    steps: z
      .array(
        z.discriminatedUnion('type', [
          z.strictObject({ type: z.literal('message'), delay_hours, text: text(MESSAGE_MAX) }),
          z.strictObject({
            type: z.literal('access'),
            delay_hours,
            resource_type: z.enum(['tier', 'post', 'product']),
            resource_id: z.uuid(),
            days: z.number().int().min(1).max(AUTOMATION_ACCESS_MAX_DAYS).nullable(),
          }),
        ]),
      )
      .min(1)
      .max(AUTOMATION_STEPS_MAX),
  })
  .refine(({ trigger, tier_ids }) => !tier_ids.length || forTiers(trigger), {
    path: ['tier_ids'],
    message: 'Stufen gibt es nur bei Mitgliedschaften',
  })
  .refine(({ trigger, item_ids }) => !item_ids.length || trigger === 'purchased', {
    path: ['item_ids'],
    message: 'Angebote gibt es nur bei Käufen',
  });
type Body = z.infer<typeof body>;
const params = z.object({ automationId: z.uuid() });

/** Was eine eingeschaltete Automation nennt, muss es geben. Ausschalten geht immer. */
async function requireTargets(tx: DbLike, creator_id: string, { enabled, ...rule }: Body) {
  if (!enabled) return;
  const tiers = await tx.tiers.count({ where: { creator_id, id: { in: rule.tier_ids } } });
  if (tiers !== new Set(rule.tier_ids).size)
    throw invalidField('tier_ids', 'not_found', 'Diese Stufe gibt es nicht');
  const where = { creator_id, id: { in: rule.item_ids }, deleted_at: null };
  const items = (await tx.posts.count({ where })) + (await tx.products.count({ where }));
  if (items !== new Set(rule.item_ids).size)
    throw invalidField('item_ids', 'not_found', 'Dieses Angebot gibt es nicht');
  for (const [i, step] of rule.steps.entries()) {
    if (step.type === 'access' && !(await isOffered(tx, creator_id, step)))
      throw invalidField(
        `steps.${i}.resource_id`,
        'not_found',
        'Das gibt es nicht oder ist nicht öffentlich',
      );
  }
}

const dataOf = ({ name, trigger, enabled, tier_ids, item_ids, once, steps }: Body) => ({
  name,
  trigger,
  enabled,
  conditions: { tier_ids, item_ids, once } satisfies Conditions,
  actions: steps.toSorted((a, b) => a.delay_hours - b.delay_hours) as Prisma.InputJsonArray,
});

async function views(db: DbLike, rows: automations[]) {
  const counts = await db.automation_runs.groupBy({
    by: ['automation_id', 'status'],
    where: { automation_id: { in: rows.map((row) => row.id) } },
    _count: true,
  });
  return rows.map((row) => {
    const { tier_ids = [], item_ids = [], once = false } = row.conditions as Conditions;
    const count = (status: string) =>
      counts.find((c) => c.automation_id === row.id && c.status === status)?._count ?? 0;
    return {
      id: row.id,
      name: row.name,
      trigger: row.trigger as Trigger,
      tier_ids,
      item_ids,
      once,
      enabled: row.enabled,
      steps: actionsOf(row) as unknown as (Body['steps'][number] & { resource_type?: AccessKind })[],
      runs: { done: count('done'), waiting: count('waiting'), failed: count('failed') },
      created_at: row.created_at,
    };
  });
}

/** Eigene Automationen nach dem Muster Wenn–Dann (ST-8). Der Willkommensablauf steht unter /retention. */
export async function automationRoutes(app: App) {
  const { db } = app.ctx;
  const config = { access: 'user' } as const;
  const kind = 'custom';

  app.get('/automations', { config }, async (request) => {
    const { creatorId: creator_id } = requireCreator(request);
    const rows = await db.automations.findMany({
      where: { creator_id, kind },
      orderBy: { created_at: 'asc' },
    });
    const items = await views(db, rows);
    const ids = new Set(
      items.flatMap(({ tier_ids, item_ids, steps }) => [
        ...tier_ids,
        ...item_ids,
        ...steps.flatMap((step) => (step.type === 'access' ? [step.resource_id] : [])),
      ]),
    );
    return {
      items,
      limit: AUTOMATIONS_MAX,
      ...(ids.size && { targets: await automationTargets(db, creator_id, [...ids]) }),
    };
  });

  app.post('/automations', { config, schema: { body } }, async (request, reply) => {
    const [view] = await editing(request, async (tx, { id: creator_id }) => {
      if ((await tx.automations.count({ where: { creator_id, kind } })) >= AUTOMATIONS_MAX) {
        throw new Problem(409, 'automation_limit', `Mehr als ${AUTOMATIONS_MAX} Automationen gehen nicht`);
      }
      await requireTargets(tx, creator_id, request.body);
      return views(tx, [
        await tx.automations.create({ data: { creator_id, kind, ...dataOf(request.body) } }),
      ]);
    });
    return reply.code(201).send(view);
  });

  app.put('/automations/:automationId', { config, schema: { params, body } }, (request) =>
    editing(request, async (tx, { id: creator_id }) => {
      const { automationId: id } = request.params;
      const known = await tx.automations.findFirst({ where: { id, creator_id, kind } });
      if (!known) throw notFound();
      await requireTargets(tx, creator_id, request.body);
      // Geplantes gehört zum alten Anlass und passt nicht mehr.
      if (known.trigger !== request.body.trigger) {
        await tx.automation_runs.deleteMany({ where: { automation_id: id, status: 'waiting' } });
      }
      const row = await tx.automations.update({
        where: { id },
        data: { ...dataOf(request.body), updated_at: new Date() },
      });
      return (await views(tx, [row]))[0];
    }),
  );

  app.delete('/automations/:automationId', { config, schema: { params } }, async (request, reply) => {
    await editing(request, async (tx, { id: creator_id }) => {
      const { count } = await tx.automations.deleteMany({
        where: { id: request.params.automationId, creator_id, kind },
      });
      if (!count) throw notFound();
    });
    return reply.code(204).send();
  });
}
