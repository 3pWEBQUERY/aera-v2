import { z } from 'zod';
import { audit } from '../lib/audit';
import {
  CAPACITY,
  changed,
  day,
  eligible,
  full,
  invalidDate,
  lockPilot,
  pilotOverview,
  snapshot,
} from '../lib/pilot';
import { pilotMilestones } from '../lib/pilot-milestones';
import { Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const admin = { role: 'admin' } as const;
const owner = { access: 'user' } as const;
const params = z.object({ id: z.uuid() });
const enroll = z.strictObject({
  creator_id: z.uuid().toLowerCase(),
  application_id: z.uuid().optional(),
  consent: z.literal(true),
  live: z.boolean(),
  real_creator: z.literal(true),
  next_contact_on: z.iso.date().nullish(),
});
const checkin = z.strictObject({
  revision: z.int().positive(),
  note: z.string().trim().min(1).max(1000),
  blocker: z.string().trim().min(1).max(180).nullable(),
  next_contact_on: z.iso.date().nullable(),
  payout_received_on: z.iso.date().nullable(),
  stop: z.boolean(),
});
function nextContact(date?: string | null) {
  if (date && date < day(new Date())) throw invalidDate();
  return date ? new Date(date) : null;
}
const exists = () => new Problem(409, 'pilot_exists', 'Bereits aufgenommen oder angemeldet');
const ineligible = () =>
  new Problem(409, 'pilot_ineligible', 'Dieses Konto kann nicht in diese Gruppe aufgenommen werden');

export async function pilotRoutes(app: App) {
  const { db, env } = app.ctx;
  const real = () => env.CREATOR_PILOT_MODE === 'real';

  // Die Einwilligung im Studio gehört ausschliesslich dem Inhaber. Nie Notizen oder andere Bewerbungen ausliefern.
  app.get('/studio/pilot', { config: owner }, async (request) => {
    const { creatorId } = requireCreator(request);
    const row = await db.creator_pilot.findUnique({
      where: { creator_id: creatorId },
      select: { id: true, live: true, enrolled_at: true, stopped_at: true },
    });
    if (row)
      return {
        id: row.id,
        live: row.live,
        state: row.stopped_at ? 'stopped' : row.enrolled_at ? 'enrolled' : 'applied',
      };
    const live = real();
    const open = env.CREATOR_PILOT_MODE && (await eligible(db, creatorId, live));
    const occupied = open && (await db.creator_pilot.count({ where: { live, slot: { not: null } } }));
    return {
      id: null,
      live,
      state: !open ? 'unavailable' : occupied && occupied >= CAPACITY ? 'full' : 'open',
    };
  });

  app.post(
    '/studio/pilot',
    { config: owner, schema: { body: z.strictObject({ consent: z.literal(true), live: z.boolean() }) } },
    async (request, reply) => {
      const { creatorId } = requireCreator(request);
      const live = real();
      await db.$transaction(async (tx) => {
        await lockPilot(tx);
        if (!env.CREATOR_PILOT_MODE || request.body.live !== live || !(await eligible(tx, creatorId, live)))
          throw ineligible();
        if (await tx.creator_pilot.findUnique({ where: { creator_id: creatorId } })) throw exists();
        if ((await tx.creator_pilot.count({ where: { live, slot: { not: null } } })) >= CAPACITY)
          throw full();
        await tx.creator_pilot.create({ data: { creator_id: creatorId, live, applied_at: new Date() } });
      });
      return reply.code(204).send();
    },
  );

  app.delete(
    '/studio/pilot',
    { config: owner, schema: { querystring: z.object({ id: z.uuid() }) } },
    async (request, reply) => {
      const { creatorId } = requireCreator(request);
      await db.$transaction(async (tx) => {
        await lockPilot(tx);
        const { count } = await tx.creator_pilot.deleteMany({
          where: { id: request.query.id, creator_id: creatorId },
        });
        if (!count) throw changed();
      });
      return reply.code(204).send();
    },
  );

  app.get('/admin/pilot', { config: admin }, async () => {
    const result = await db.$transaction((tx) => pilotOverview(tx, real()), {
      isolationLevel: 'RepeatableRead',
    });
    return {
      ...result,
      payments_live: !!env.STRIPE_SECRET_KEY?.match(/^(sk|rk)_live_/) && !env.STRIPE_API_URL,
    };
  });

  app.post('/admin/pilot', { config: admin, schema: { body: enroll } }, async (request, reply) => {
    const { creator_id, application_id } = request.body;
    if (request.body.live !== real()) throw changed();
    const live = real();
    await db.$transaction(async (tx) => {
      await lockPilot(tx);
      const entry = await tx.creator_pilot.findUnique({ where: { creator_id } });
      if (entry?.enrolled_at) throw exists();
      if (entry?.id !== application_id || (entry && entry.live !== live)) throw changed();
      if (!(await eligible(tx, creator_id, live))) throw ineligible();
      const occupied = await tx.creator_pilot.findMany({
        where: { live, slot: { not: null } },
        select: { slot: true },
      });
      const slot = Array.from({ length: CAPACITY }, (_, i) => i + 1).find(
        (n) => !occupied.some((row) => row.slot === n),
      );
      if (!slot) throw full();
      const data = {
        slot,
        enrolled_at: new Date(),
        next_contact_on: nextContact(request.body.next_contact_on),
      };
      const row = entry
        ? await tx.creator_pilot.update({ where: { id: entry.id }, data })
        : await tx.creator_pilot.create({ data: { ...data, live, creator_id } });
      await audit(tx, request, {
        action: 'pilot.enroll',
        target_type: 'pilot',
        target_id: row.id,
        details: { live, consent: true, source: entry ? 'studio' : 'personal' },
      });
    });
    return reply.code(204).send();
  });

  app.delete(
    '/admin/pilot/applications/:creatorId',
    {
      config: admin,
      schema: {
        params: z.object({ creatorId: z.uuid() }),
        querystring: z.object({ application_id: z.uuid() }),
      },
    },
    async (request, reply) => {
      await db.$transaction(async (tx) => {
        await lockPilot(tx);
        const id = request.query.application_id;
        const { count } = await tx.creator_pilot.deleteMany({
          where: { id, creator_id: request.params.creatorId, live: real(), enrolled_at: null },
        });
        if (!count) throw changed();
        await audit(tx, request, { action: 'pilot.decline', target_type: 'pilot', target_id: id });
      });
      return reply.code(204).send();
    },
  );

  app.post(
    '/admin/pilot/:id/checkins',
    { config: admin, schema: { params, body: checkin } },
    async (request, reply) => {
      const { id } = request.params;
      const { revision, note, blocker, stop, next_contact_on, payout_received_on } = request.body;
      await db.$transaction(async (tx) => {
        await lockPilot(tx);
        const row = await tx.creator_pilot.findFirst({
          where: { id, live: real(), revision, stopped_at: null, enrolled_at: { not: null } },
        });
        if (!row) throw changed();
        const metrics = (await pilotMilestones(tx, [row.creator_id], row.live)).get(row.creator_id);
        if (!metrics) throw changed();
        const now = new Date();
        if (
          payout_received_on &&
          (!metrics.first_sale_at ||
            payout_received_on < day(metrics.first_sale_at) ||
            payout_received_on > day(now))
        )
          throw invalidDate();
        await tx.creator_pilot.update({
          where: { id },
          data: {
            revision: { increment: 1 },
            blocker,
            next_contact_on: stop ? null : nextContact(next_contact_on),
            payout_received_on: payout_received_on ? new Date(payout_received_on) : null,
            ...(stop && { stopped_at: now, final_metrics: snapshot(metrics) }),
            pilot_checkins: { create: { note } },
          },
        });
        await audit(tx, request, {
          action: stop ? 'pilot.stop' : 'pilot.checkin',
          target_type: 'pilot',
          target_id: id,
        });
      });
      return reply.code(204).send();
    },
  );

  app.delete(
    '/admin/pilot/:id',
    {
      config: admin,
      schema: { params, querystring: z.object({ revision: z.coerce.number().int().positive() }) },
    },
    async (request, reply) => {
      const { id } = request.params;
      await db.$transaction(async (tx) => {
        await lockPilot(tx);
        const { count } = await tx.creator_pilot.deleteMany({
          where: { id, live: real(), revision: request.query.revision, enrolled_at: { not: null } },
        });
        if (!count) throw changed();
        await audit(tx, request, { action: 'pilot.remove', target_type: 'pilot', target_id: id });
      });
      return reply.code(204).send();
    },
  );
}
