import { BADGE_MAX, LOYALTY_MONTHS_MAX, LOYALTY_RULES_MAX } from '@aera/core/loyalty';
import { WELCOME_DELAY_MAX_HOURS, WELCOME_MAX, WELCOME_TEXT_MAX } from '@aera/core/automations';
import type { DbLike } from '@aera/db';
import { actionsOf } from '@aera/db/automations';
import { countLoyal } from '@aera/db/loyalty';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const text = (max: number) =>
  z
    .string()
    .transform((v) => v.replaceAll('\0', '').trim())
    .pipe(z.string().min(1).max(max));

const welcomeBody = z.strictObject({
  enabled: z.boolean(),
  messages: z
    .array(
      z.strictObject({
        delay_hours: z.number().int().min(0).max(WELCOME_DELAY_MAX_HOURS),
        text: text(WELCOME_TEXT_MAX),
      }),
    )
    .max(WELCOME_MAX),
});

async function welcomeFlow(db: DbLike, creator_id: string) {
  const row = await db.automations.findFirst({ where: { creator_id, kind: 'welcome' } });
  return {
    enabled: row?.enabled ?? false,
    messages: row ? actionsOf(row).map(({ delay_hours, text }) => ({ delay_hours, text })) : [],
  };
}

const winBackBody = z.strictObject({
  steps: z
    .array(
      z.strictObject({
        days: z.literal([30, 60, 90]),
        percent: z.number().int().min(1).max(50),
        months: z.number().int().min(1).max(12),
      }),
    )
    .refine((steps) => new Set(steps.map((s) => s.days)).size === steps.length, 'Jeder Zeitpunkt einmal'),
});
const winBack = async (db: DbLike, creator_id: string) => {
  const steps = await db.win_back_steps.findMany({ where: { creator_id }, orderBy: { days: 'asc' } });
  return {
    steps: steps.map((s) => ({ days: s.days, percent: s.percent_off / 100, months: s.duration_months })),
  };
};

const offers = async (db: DbLike, id: string) => {
  const { annual_offer } = await db.creators.findUniqueOrThrow({ where: { id } });
  return { annual: annual_offer };
};

const months = z.number().int().min(1).max(LOYALTY_MONTHS_MAX);
const loyaltyBody = z.strictObject({
  months,
  message: text(WELCOME_TEXT_MAX).nullable(),
  reward: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('badge'), badge: text(BADGE_MAX) }),
    z.strictObject({ type: z.literal('post'), post_id: z.uuid() }),
    z.strictObject({ type: z.literal('product'), product_id: z.uuid() }),
    z.strictObject({
      type: z.literal('discount'),
      percent: z.number().int().min(1).max(50),
      months: z.number().int().min(1).max(12),
    }),
  ]),
});
type LoyaltyInput = z.infer<typeof loyaltyBody>;

const loyaltyRules = async (db: DbLike, creator_id: string) => {
  const rows = await db.loyalty_rules.findMany({
    where: { creator_id, archived_at: null },
    include: { posts: true, products: true, _count: { select: { loyalty_grants: true } } },
    orderBy: [{ months: 'asc' }, { id: 'asc' }],
  });
  return {
    rules: rows.map((row) => ({
      id: row.id,
      months: row.months,
      message: row.message,
      reward: {
        type: row.reward,
        ...(row.badge && { badge: row.badge }),
        ...(row.post_id && { post_id: row.post_id }),
        ...(row.product_id && { product_id: row.product_id }),
        ...(row.percent_off && { percent: row.percent_off / 100, months: row.duration_months! }),
      },
      title: row.posts?.title ?? row.products?.name ?? row.badge,
      granted: row._count.loyalty_grants,
    })),
  };
};

/** Was verschenkt wird, muss öffentlich sein. Lizenzschlüssel gehen nicht: Sie hängen an einer Bestellung. */
async function loyaltyData(tx: DbLike, creator_id: string, { months, message, reward }: LoyaltyInput) {
  const where = { creator_id, status: 'published', deleted_at: null };
  const found =
    reward.type === 'post'
      ? await tx.posts.count({ where: { ...where, id: reward.post_id } })
      : reward.type === 'product'
        ? await tx.products.count({
            where: { ...where, id: reward.product_id, kind: { in: ['file', 'file_bundle'] } },
          })
        : 1;
  if (!found)
    throw invalidField('reward', 'not_found', 'Das gibt es nicht oder lässt sich nicht verschenken');
  return {
    months,
    message,
    reward: reward.type,
    post_id: reward.type === 'post' ? reward.post_id : null,
    product_id: reward.type === 'product' ? reward.product_id : null,
    badge: reward.type === 'badge' ? reward.badge : null,
    percent_off: reward.type === 'discount' ? reward.percent * 100 : null,
    duration_months: reward.type === 'discount' ? reward.months : null,
  };
}

/** Mitglieder halten: Willkommensablauf (B-8), Treue-Belohnungen (B-5) und Angebote (B-4, B-6). */
export async function retentionRoutes(app: App) {
  const { db } = app.ctx;

  app.get('/retention/welcome', { config: { access: 'user' } }, (request) =>
    welcomeFlow(db, requireCreator(request).creatorId),
  );

  app.put('/retention/welcome', { config: { access: 'user' }, schema: { body: welcomeBody } }, (request) =>
    editing(request, async (tx, { id: creator_id }) => {
      const { enabled, messages } = request.body;
      if (enabled && !messages.length) {
        throw invalidField('messages', 'required', 'Es braucht mindestens eine Nachricht');
      }
      const data = {
        enabled,
        actions: messages
          .toSorted((a, b) => a.delay_hours - b.delay_hours)
          .map((message) => ({ type: 'message', ...message })),
      };
      const known = await tx.automations.findFirst({ where: { creator_id, kind: 'welcome' } });
      if (known) {
        await tx.automations.update({ where: { id: known.id }, data: { ...data, updated_at: new Date() } });
      } else {
        await tx.automations.create({
          data: {
            ...data,
            creator_id,
            kind: 'welcome',
            name: 'Willkommen',
            trigger: 'member_started',
            // Wer zurückkommt, kennt die Begrüssung schon.
            conditions: { once: true },
          },
        });
      }
      return welcomeFlow(tx, creator_id);
    }),
  );

  app.get('/retention/loyalty', { config: { access: 'user' } }, (request) =>
    loyaltyRules(db, requireCreator(request).creatorId),
  );

  app.get(
    '/retention/loyalty/reach',
    {
      config: { access: 'user' },
      schema: { querystring: z.strictObject({ months: z.coerce.number().pipe(months) }) },
    },
    async (request) => ({
      members: await countLoyal(db, requireCreator(request).creatorId, request.query.months),
    }),
  );

  app.post(
    '/retention/loyalty',
    { config: { access: 'user' }, schema: { body: loyaltyBody } },
    async (request, reply) => {
      const rules = await editing(request, async (tx, { id: creator_id }) => {
        if ((await tx.loyalty_rules.count({ where: { creator_id, archived_at: null } })) >= LOYALTY_RULES_MAX)
          throw new Problem(409, 'too_many', `Mehr als ${LOYALTY_RULES_MAX} Belohnungen gehen nicht`);
        await tx.loyalty_rules.create({
          data: { creator_id, ...(await loyaltyData(tx, creator_id, request.body)) },
        });
        return loyaltyRules(tx, creator_id);
      });
      return reply.code(201).send(rules);
    },
  );

  const rule = { params: z.object({ loyaltyRuleId: z.uuid() }) };
  app.put(
    '/retention/loyalty/:loyaltyRuleId',
    { config: { access: 'user' }, schema: { ...rule, body: loyaltyBody } },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        const { count } = await tx.loyalty_rules.updateMany({
          where: { id: request.params.loyaltyRuleId, creator_id, archived_at: null },
          data: { ...(await loyaltyData(tx, creator_id, request.body)), updated_at: new Date() },
        });
        if (!count) throw notFound();
        return loyaltyRules(tx, creator_id);
      }),
  );

  // Was schon vergeben ist, bleibt; nur Abzeichen verschwinden.
  app.delete(
    '/retention/loyalty/:loyaltyRuleId',
    { config: { access: 'user' }, schema: rule },
    async (request, reply) => {
      await editing(request, async (tx, { id: creator_id }) => {
        const { count } = await tx.loyalty_rules.updateMany({
          where: { id: request.params.loyaltyRuleId, creator_id, archived_at: null },
          data: { archived_at: new Date() },
        });
        if (!count) throw notFound();
      });
      return reply.code(204).send();
    },
  );

  app.get('/retention/win-back', { config: { access: 'user' } }, (request) =>
    winBack(db, requireCreator(request).creatorId),
  );

  app.put('/retention/win-back', { config: { access: 'user' }, schema: { body: winBackBody } }, (request) =>
    editing(request, async (tx, { id: creator_id }) => {
      await tx.win_back_steps.deleteMany({ where: { creator_id } });
      await tx.win_back_steps.createMany({
        data: request.body.steps.map(({ days, percent, months }) => ({
          creator_id,
          days,
          percent_off: percent * 100,
          duration_months: months,
        })),
      });
      return winBack(tx, creator_id);
    }),
  );

  app.get('/retention/offers', { config: { access: 'user' } }, (request) =>
    offers(db, requireCreator(request).creatorId),
  );

  app.put(
    '/retention/offers',
    { config: { access: 'user' }, schema: { body: z.strictObject({ annual: z.boolean() }) } },
    (request) =>
      editing(request, async (tx, { id }) => {
        await tx.creators.update({ where: { id }, data: { annual_offer: request.body.annual } });
        return offers(tx, id);
      }),
  );
}
