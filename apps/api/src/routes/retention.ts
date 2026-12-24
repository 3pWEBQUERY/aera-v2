import { WELCOME_DELAY_MAX_HOURS, WELCOME_MAX, WELCOME_TEXT_MAX } from '@aera/core/automations';
import type { DbLike } from '@aera/db';
import { actionsOf } from '@aera/db/automations';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { invalidField } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const welcomeBody = z.strictObject({
  enabled: z.boolean(),
  messages: z
    .array(
      z.strictObject({
        delay_hours: z.number().int().min(0).max(WELCOME_DELAY_MAX_HOURS),
        text: z
          .string()
          .transform((v) => v.replaceAll('\0', '').trim())
          .pipe(z.string().min(1).max(WELCOME_TEXT_MAX)),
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

/** Mitglieder halten: Willkommensablauf (B-8) und Angebote (B-4, B-6). */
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
