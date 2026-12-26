import {
  FEE_KINDS,
  FLAGS,
  MESSAGE_AUDIENCES,
  MESSAGE_SEVERITIES,
  PLANS,
  SYSTEM_MESSAGE_MAX,
} from '@aera/core/flags';
import type { feature_flags, fee_rules } from '@aera/db';
import { z } from 'zod';
import { audit } from '../lib/audit';
import { platformMetrics } from '../lib/metrics';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { currentMessages, messageView } from '../lib/platform';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const MAX_DAYS = 366;
const body = z.string().trim().min(1).max(SYSTEM_MESSAGE_MAX);

/** Schema `FeatureFlag`. */
const flagView = ({ key, description, enabled, rules }: feature_flags) => ({
  key,
  description,
  enabled,
  rules,
});

/** Schema `FeeRule`. */
const feeView = (row: fee_rules & { creators: { name: string } | null }) => ({
  id: row.id,
  plan: row.plan_code,
  item_kind: row.item_kind,
  fee_bps: row.fee_bps,
  creator_id: row.creator_id,
  creator_name: row.creators?.name ?? null,
  valid_from: row.valid_from,
  valid_until: row.valid_until,
});
const withCreator = { creators: { select: { name: true } } } as const;

/** Kennzahlen, Schalter, Gebühren und Systemmeldungen (A-8, A-9, ON-11). */
export async function adminPlatformRoutes(app: App) {
  const { db } = app.ctx;
  const config = { role: 'admin' } as const;

  /** Für alle, auch ohne Anmeldung. */
  app.get('/system-messages', async (request) => ({ items: await currentMessages(db, request) }));

  app.get(
    '/admin/metrics',
    { config, schema: { querystring: z.object({ from: z.iso.date(), to: z.iso.date() }) } },
    async (request) => {
      const { from, to } = request.query;
      const days = (Date.parse(to) - Date.parse(from)) / (24 * 3600 * 1000);
      if (days < 0 || days >= MAX_DAYS) {
        throw new Problem(400, 'bad_request', 'Der Zeitraum umfasst einen Tag bis zu einem Jahr');
      }
      return platformMetrics(db, from, to);
    },
  );

  app.get('/admin/feature-flags', { config }, async () => {
    const rows = await db.feature_flags.findMany({ where: { key: { in: [...FLAGS] } } });
    const at = (key: string) => (FLAGS as readonly string[]).indexOf(key);
    return { items: rows.sort((a, b) => at(a.key) - at(b.key)).map(flagView), next_cursor: null };
  });

  app.put(
    '/admin/feature-flags/:key',
    {
      config,
      schema: {
        params: z.object({ key: z.string().max(100) }),
        body: z.strictObject({ enabled: z.boolean() }),
      },
    },
    async (request) => {
      const { userId } = requireAuth(request);
      const { key } = request.params;
      const { enabled } = request.body;
      return db.$transaction(async (tx) => {
        const [known] = await tx.$queryRaw<{ enabled: boolean }[]>`
          select enabled from feature_flags where key = ${key} for update`;
        if (!known) throw notFound();
        const row = await tx.feature_flags.update({
          where: { key },
          data: { enabled, updated_by: userId, updated_at: new Date() },
        });
        if (known.enabled !== enabled) {
          if (key === 'football' && !enabled) {
            await tx.fm_studios.updateMany({ data: { token_hash: null } });
            await tx.fm_stream.updateMany({ where: { shown_at: null }, data: { shown_at: new Date() } });
          }
          await audit(tx, request, {
            action: `flag.${enabled ? 'on' : 'off'}`,
            target_type: 'feature_flag',
            target_id: key,
            details: { title: row.description },
          });
        }
        return flagView(row);
      });
    },
  );

  /** Mit `current` nur, was heute gilt. */
  app.get(
    '/admin/fee-rules',
    { config, schema: { querystring: pageQuery.extend({ current: z.stringbool().default(false) }) } },
    async (request) => {
      const { current, limit } = request.query;
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.fee_rules.findMany({
        where: { ...where, ...(current && { valid_until: null }) },
        include: withCreator,
        ...args,
      });
      return page(rows, limit, feeView);
    },
  );

  app.post(
    '/admin/fee-rules',
    {
      config,
      schema: {
        body: z.strictObject({
          plan: z.enum(PLANS),
          item_kind: z.enum(FEE_KINDS),
          fee_bps: z.int().min(0).max(10_000),
          creator_id: z.uuid().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { userId: created_by } = requireAuth(request);
      const { plan: plan_code, item_kind, fee_bps, creator_id = null } = request.body;
      const row = await db.$transaction(async (tx) => {
        // Zwei Änderungen zur selben Zeit würden sich sonst gegenseitig für die gültige halten.
        await tx.$executeRaw`select pg_advisory_xact_lock(hashtext('fee_rules'))`;
        if (creator_id && !(await tx.creators.count({ where: { id: creator_id } }))) {
          throw invalidField('creator_id', 'not_found', 'Diesen Creator gibt es nicht');
        }
        const now = new Date();
        const same = { plan_code, item_kind, creator_id, valid_until: null };
        const before = await tx.fee_rules.findFirst({ where: same });
        await tx.fee_rules.updateMany({ where: same, data: { valid_until: now } });
        const made = await tx.fee_rules.create({
          data: { plan_code, item_kind, fee_bps, creator_id, created_by, valid_from: now },
          include: withCreator,
        });
        await audit(tx, request, {
          action: 'fee.change',
          target_type: 'fee_rule',
          target_id: made.id,
          creator_id,
          details: {
            plan: plan_code,
            item_kind,
            fee_bps,
            previous_bps: before?.fee_bps ?? null,
            title: made.creators?.name ?? null,
          },
        });
        return made;
      });
      return reply.code(201).send(feeView(row));
    },
  );

  /** Beendet die Ausnahme für einen Creator. Danach gilt für ihn wieder die allgemeine Regel. */
  app.delete(
    '/admin/fee-rules/:ruleId',
    { config, schema: { params: z.object({ ruleId: z.uuid() }) } },
    async (request, reply) => {
      const { ruleId: id } = request.params;
      await db.$transaction(async (tx) => {
        await tx.$executeRaw`select pg_advisory_xact_lock(hashtext('fee_rules'))`;
        const rule = await tx.fee_rules.findFirst({ where: { id, valid_until: null }, include: withCreator });
        if (!rule) throw notFound();
        if (!rule.creator_id) {
          throw new Problem(409, 'base_rule', 'Ohne allgemeine Regel liesse sich keine Zahlung buchen');
        }
        await tx.fee_rules.update({ where: { id }, data: { valid_until: new Date() } });
        await audit(tx, request, {
          action: 'fee.end',
          target_type: 'fee_rule',
          target_id: id,
          creator_id: rule.creator_id,
          details: {
            plan: rule.plan_code,
            item_kind: rule.item_kind,
            previous_bps: rule.fee_bps,
            title: rule.creators?.name ?? null,
          },
        });
      });
      return reply.code(204).send();
    },
  );

  app.get('/admin/system-messages', { config, schema: { querystring: pageQuery } }, async (request) => {
    const { where, ...args } = pageArgs(request.query);
    const rows = await db.system_messages.findMany({ where, ...args });
    return page(rows, request.query.limit, (row) => messageView(row, request));
  });

  app.post(
    '/admin/system-messages',
    {
      config,
      schema: {
        body: z.strictObject({
          audience: z.enum(MESSAGE_AUDIENCES),
          severity: z.enum(MESSAGE_SEVERITIES),
          body_de: body,
          body_en: body,
          starts_at: z.iso.datetime({ offset: true }).optional(),
          ends_at: z.iso.datetime({ offset: true }).optional(),
        }),
      },
    },
    async (request, reply) => {
      const { userId: created_by } = requireAuth(request);
      const { starts_at, ends_at, ...data } = request.body;
      const from = starts_at ? new Date(starts_at) : new Date();
      const until = ends_at ? new Date(ends_at) : null;
      if (until && (until <= from || until <= new Date())) {
        throw invalidField('ends_at', 'too_early', 'Das Ende liegt vor dem Beginn oder schon zurück');
      }
      const row = await db.$transaction(async (tx) => {
        const made = await tx.system_messages.create({
          data: { ...data, starts_at: from, ends_at: until, created_by },
        });
        await audit(tx, request, {
          action: 'system_message.publish',
          target_type: 'system_message',
          target_id: made.id,
          details: { audience: made.audience, severity: made.severity, note: made.body_de },
        });
        return made;
      });
      return reply.code(201).send(messageView(row, request));
    },
  );

  app.delete(
    '/admin/system-messages/:messageId',
    { config, schema: { params: z.object({ messageId: z.uuid() }) } },
    async (request, reply) => {
      const { messageId: id } = request.params;
      await db.$transaction(async (tx) => {
        const [row] = await tx.$queryRaw<{ ends_at: Date | null; body_de: string }[]>`
          select ends_at, body_de from system_messages where id = ${id}::uuid for update`;
        if (!row) throw notFound();
        if (row.ends_at && row.ends_at <= new Date()) return;
        await tx.system_messages.update({ where: { id }, data: { ends_at: new Date() } });
        await audit(tx, request, {
          action: 'system_message.end',
          target_type: 'system_message',
          target_id: id,
          details: { note: row.body_de },
        });
      });
      return reply.code(204).send();
    },
  );
}
