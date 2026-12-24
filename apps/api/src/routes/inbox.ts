import {
  MESSAGE_MAX,
  MESSAGE_TEMPLATE_TITLE_MAX,
  MESSAGE_TEMPLATES_MAX,
  WHO_CAN_WRITE,
} from '@aera/core/inbox';
import { PRICE_MAX, PRICE_MIN } from '@aera/core/onboarding';
import type { message_templates } from '@aera/db';
import { z } from 'zod';
import { isMinor } from '../lib/birth-date';
import { editing } from '../lib/creators';
import { inboxSettings } from '../lib/inbox';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const settingsBody = z.strictObject({
  who_can_write: z.enum(WHO_CAN_WRITE),
  paid_messages_enabled: z.boolean(),
  reply_deadline_days: z.number().int().min(1).max(30),
  prices: z
    .array(
      z.strictObject({
        currency: z.enum(['CHF', 'EUR', 'USD']),
        amount_minor: z.number().int().min(PRICE_MIN).max(PRICE_MAX),
      }),
    )
    .max(3)
    .refine((list) => new Set(list.map((p) => p.currency)).size === list.length, 'Jede Währung einmal'),
});
const plain = (max: number) =>
  z
    .string()
    .transform((v) => v.replaceAll('\0', '').trim())
    .pipe(z.string().min(1).max(max));
const templateBody = z.strictObject({
  kind: z.enum(['template', 'quick_reply']),
  title: plain(MESSAGE_TEMPLATE_TITLE_MAX),
  body: plain(MESSAGE_MAX),
  position: z.number().int().min(0).max(1000).optional(),
});
const params = z.object({ templateId: z.uuid() });

const templateView = ({ id, kind, title, body, position }: message_templates) => ({
  id,
  kind,
  title,
  body,
  position,
});

/** Regeln des Postfachs (D-1, D-2) sowie Vorlagen und Schnellantworten (D-4). */
export async function inboxRoutes(app: App) {
  const { db } = app.ctx;

  app.get('/inbox/settings', { config: { access: 'user', team: ['inbox'] } }, (request) =>
    inboxSettings(db, requireCreator(request).creatorId),
  );

  app.put('/inbox/settings', { config: { access: 'user' }, schema: { body: settingsBody } }, (request) =>
    editing(request, async (tx, creator, auth) => {
      const { prices, ...rules } = request.body;
      if (rules.paid_messages_enabled) {
        const owner = await tx.users.findUniqueOrThrow({ where: { id: auth.userId } });
        if (isMinor(owner.birth_date)) {
          throw new Problem(403, 'age_restricted', 'Bezahlte Nachrichten gibt es erst ab 18 Jahren');
        }
        if (!prices.some((p) => p.currency === creator.default_currency)) {
          throw invalidField('prices', 'required', 'Eine bezahlte Nachricht braucht einen Preis');
        }
      } else if (rules.who_can_write === 'paid_only') {
        throw invalidField(
          'who_can_write',
          'invalid',
          'Dafür müssen bezahlte Nachrichten eingeschaltet sein',
        );
      }
      const creator_id = creator.id;
      await tx.inbox_settings.upsert({
        where: { creator_id },
        create: { creator_id, ...rules },
        update: { ...rules, updated_at: new Date() },
      });
      await tx.inbox_prices.deleteMany({ where: { creator_id } });
      await tx.inbox_prices.createMany({ data: prices.map((price) => ({ creator_id, ...price })) });
      return inboxSettings(tx, creator_id);
    }),
  );

  app.get(
    '/inbox/templates',
    { config: { access: 'user', team: ['inbox'] }, schema: { querystring: pageQuery } },
    async (request) => {
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.message_templates.findMany({
        where: { ...where, creator_id: requireCreator(request).creatorId },
        ...args,
      });
      return page(rows, request.query.limit, templateView);
    },
  );

  app.post(
    '/inbox/templates',
    { config: { access: 'user', team: ['inbox'] }, schema: { body: templateBody } },
    async (request, reply) => {
      const row = await editing(request, async (tx, { id: creator_id }) => {
        const all = await tx.message_templates.findMany({ where: { creator_id } });
        if (all.length >= MESSAGE_TEMPLATES_MAX) {
          throw invalidField('title', 'too_many', `Höchstens ${MESSAGE_TEMPLATES_MAX} Vorlagen`);
        }
        const position = Math.max(-1, ...all.map((t) => t.position)) + 1;
        return tx.message_templates.create({ data: { creator_id, position, ...request.body } });
      });
      return reply.code(201).send(templateView(row));
    },
  );

  app.put(
    '/inbox/templates/:templateId',
    { config: { access: 'user', team: ['inbox'] }, schema: { params, body: templateBody } },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        const where = { id: request.params.templateId };
        if (!(await tx.message_templates.count({ where: { ...where, creator_id } }))) throw notFound();
        return templateView(
          await tx.message_templates.update({ where, data: { ...request.body, updated_at: new Date() } }),
        );
      }),
  );

  app.delete(
    '/inbox/templates/:templateId',
    { config: { access: 'user', team: ['inbox'] }, schema: { params } },
    async (request, reply) => {
      const { count } = await db.message_templates.deleteMany({
        where: { id: request.params.templateId, creator_id: requireCreator(request).creatorId },
      });
      if (!count) throw notFound();
      return reply.code(204).send();
    },
  );
}
