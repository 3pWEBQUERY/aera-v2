import { isLocale } from '@aera/core/translation';
import { ALERT_NAME_MAX, notifyAlert } from '@aera/core/alerts';
import { goalPercent } from '@aera/core/goals';
import { PRICE_MAX } from '@aera/core/onboarding';
import {
  MODERATION_TOKEN_HEADER,
  OVERLAY_DESIGN,
  OVERLAY_ITEMS_MAX,
  OVERLAY_KINDS,
  OVERLAY_PERIODS,
  OVERLAY_TOKEN_HEADER,
  OVERLAYS_MAX,
  type OverlayDesign,
  type OverlayKind,
  type OverlayPeriod,
  type OverlayShow,
} from '@aera/core/stream';
import { createToken, hashToken } from '@aera/core/tokens';
import type { DbLike, overlay_widgets, Prisma } from '@aera/db';
import { decideMessage, recentSupporters, topSupporters } from '@aera/db/stream';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { publicOpenGoal } from '../lib/goals';
import { invalidField, notFound, Problem, unauthorized } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** So viele wartende Nachrichten zeigt eine Liste, die älteste zuerst. */
const PENDING_MAX = 50;

const color = z.string().regex(/^#[0-9a-f]{6}$/);
const overlayBody = z.strictObject({
  kind: z.enum(OVERLAY_KINDS),
  name: z
    .string()
    .transform((v) => v.replaceAll('\0', '').trim())
    .pipe(z.string().min(1).max(ALERT_NAME_MAX)),
  item_count: z.number().int().min(1).max(OVERLAY_ITEMS_MAX).default(5),
  period: z.enum(OVERLAY_PERIODS).default('month'),
  design: z
    .strictObject({ background: color.nullable(), color, show_amount: z.boolean() })
    .default(OVERLAY_DESIGN) satisfies z.ZodType<OverlayDesign>,
});
const overlayParams = z.object({ overlayId: z.uuid() });
const settingsBody = z.strictObject({
  approval: z.boolean(),
  read_aloud: z.boolean(),
  min_amounts: z
    .array(
      z.strictObject({
        currency: z.enum(['CHF', 'EUR', 'USD']),
        amount_minor: z.number().int().min(1).max(PRICE_MAX),
      }),
    )
    .refine((list) => new Set(list.map((m) => m.currency)).size === list.length, 'Jede Währung einmal'),
});
const decision = {
  params: z.object({ streamMessageId: z.uuid() }),
  body: z.strictObject({ approve: z.boolean() }),
};

/** Das Token steht hinter dem Rautezeichen und reist im Kopf der Anfrage, nie in einer Adresse. */
const tokenIn = (request: FastifyRequest, header: string) => {
  const value = request.headers[header];
  return typeof value === 'string' && value ? hashToken(value) : null;
};

/** Overlays für letzte Unterstützer, Bestenliste und Finanzierungsziel (SW-2, E-11), Freigabe bezahlter Nachrichten im Stream (SW-3). */
export async function streamRoutes(app: App) {
  const { db, env, redis } = app.ctx;

  // ---------------------------------------------------------------- Overlays

  const design = (row: overlay_widgets): OverlayDesign => ({ ...OVERLAY_DESIGN, ...(row.design as object) });
  const overlayView = (row: overlay_widgets) => ({
    id: row.id,
    kind: row.kind,
    name: row.name,
    item_count: row.item_count,
    period: row.period,
    design: design(row),
    created_at: row.created_at,
  });
  const overlayUrl = (token: string) => `${env.WEB_ORIGIN}/stream-overlay#${token}`;

  app.get('/overlay-widgets', { config: { access: 'user' } }, async (request) => {
    const rows = await db.overlay_widgets.findMany({
      where: { creator_id: requireCreator(request).creatorId },
      orderBy: { id: 'desc' },
    });
    return { items: rows.map(overlayView) };
  });

  app.post(
    '/overlay-widgets',
    { config: { access: 'user' }, schema: { body: overlayBody } },
    async (request, reply) => {
      const token = createToken();
      const row = await editing(request, async (tx, { id: creator_id }) => {
        if ((await tx.overlay_widgets.count({ where: { creator_id } })) >= OVERLAYS_MAX)
          throw invalidField('name', 'too_many', `Höchstens ${OVERLAYS_MAX} Overlays`);
        const { design, ...values } = request.body;
        return tx.overlay_widgets.create({
          data: { ...values, creator_id, design: { ...design }, token_hash: hashToken(token) },
        });
      });
      return reply.code(201).send({ overlay: overlayView(row), source_url: overlayUrl(token) });
    },
  );

  const change = async (request: FastifyRequest, id: string, data: Prisma.overlay_widgetsUpdateInput) =>
    editing(request, async (tx, { id: creator_id }) => {
      if (!(await tx.overlay_widgets.count({ where: { id, creator_id } }))) throw notFound();
      return tx.overlay_widgets.update({ where: { id }, data: { ...data, updated_at: new Date() } });
    });

  app.put(
    '/overlay-widgets/:overlayId',
    { config: { access: 'user' }, schema: { params: overlayParams, body: overlayBody } },
    async (request) => {
      const { design, ...values } = request.body;
      return overlayView(
        await change(request, request.params.overlayId, { ...values, design: { ...design } }),
      );
    },
  );

  app.post(
    '/overlay-widgets/:overlayId/rotate-token',
    { config: { access: 'user' }, schema: { params: overlayParams } },
    async (request) => {
      const token = createToken();
      const row = await change(request, request.params.overlayId, { token_hash: hashToken(token) });
      return { overlay: overlayView(row), source_url: overlayUrl(token) };
    },
  );

  app.delete(
    '/overlay-widgets/:overlayId',
    { config: { access: 'user' }, schema: { params: overlayParams } },
    async (request, reply) => {
      const { count } = await db.overlay_widgets.deleteMany({
        where: { id: request.params.overlayId, creator_id: requireCreator(request).creatorId },
      });
      if (!count) throw notFound();
      return reply.code(204).send();
    },
  );

  /** Was die Quelle in OBS zeigt. Sie fragt alle paar Sekunden nach. */
  app.get('/stream-overlay', { config: { perMinute: 240 } }, async (request, reply): Promise<OverlayShow> => {
    const token_hash = tokenIn(request, OVERLAY_TOKEN_HEADER);
    const row =
      token_hash &&
      (await db.overlay_widgets.findUnique({
        where: { token_hash },
        include: { creators: { include: { creator_features: true } } },
      }));
    if (!row) throw unauthorized();
    reply.header('cache-control', 'no-store');
    const { creators: creator, creator_id, item_count: count } = row;
    const period = row.period as OverlayPeriod;
    const on = creator.creator_features.some((f) => f.feature === 'stream_tools' && f.enabled);
    const goal = on && row.kind === 'goal' ? await publicOpenGoal(db, creator_id) : null;
    const list =
      !on || row.kind === 'goal'
        ? []
        : row.kind === 'top'
          ? await topSupporters(db, creator_id, { count, period, currency: creator.default_currency })
          : await recentSupporters(db, creator_id, count);
    const look = design(row);
    return {
      kind: row.kind as OverlayKind,
      period,
      design: look,
      locale: isLocale(creator.locale) ? creator.locale : 'de',
      items: list.map(({ name, amount_minor, currency }) => ({
        name,
        amount: look.show_amount ? { amount_minor: Number(amount_minor), currency } : null,
      })),
      goal: goal && {
        title: goal.title,
        percent: goalPercent(goal),
        supporters: goal.supporters,
        state: goal.state,
        amounts: look.show_amount
          ? { raised_minor: goal.raised_minor, target_minor: goal.target_minor, currency: goal.currency }
          : null,
      },
    };
  });

  // --------------------------------------------------- Bezahlte Nachrichten

  const pending = async (tx: DbLike, creator_id: string) =>
    (
      await tx.stream_messages.findMany({
        where: { creator_id, status: 'pending', alert_events: { message: { not: null } } },
        include: { alert_events: true },
        orderBy: { id: 'asc' },
        take: PENDING_MAX,
      })
    ).map(({ id, created_at, alert_events: alert }) => ({
      id,
      display_name: alert.display_name,
      message: alert.message!,
      amount: { amount_minor: Number(alert.amount_minor), currency: alert.currency! },
      created_at,
    }));
  const overview = async (tx: DbLike, creator_id: string) => {
    const row = await tx.stream_message_settings.findUnique({ where: { creator_id } });
    return {
      settings: {
        approval: row?.approval ?? false,
        read_aloud: row?.read_aloud ?? false,
        min_amounts: Object.entries((row?.min_amounts ?? {}) as Record<string, number>).map(
          ([currency, amount_minor]) => ({ currency, amount_minor }),
        ),
        moderator_link: Boolean(row?.moderator_token_hash),
      },
      pending: await pending(tx, creator_id),
    };
  };
  async function decide(creator_id: string, id: string, approve: boolean, by: 'creator' | 'moderator') {
    if (!(await db.stream_messages.count({ where: { id, creator_id } }))) throw notFound();
    const alert = await decideMessage(db, { id, creator_id, approve, by });
    if (!alert) throw new Problem(409, 'already_decided', 'Darüber ist schon entschieden');
    await notifyAlert(redis, creator_id, alert);
  }

  app.get('/stream-messages', { config: { access: 'user' } }, (request) =>
    overview(db, requireCreator(request).creatorId),
  );

  app.put(
    '/stream-messages/settings',
    { config: { access: 'user' }, schema: { body: settingsBody } },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        const { min_amounts, ...switches } = request.body;
        const data = {
          ...switches,
          min_amounts: Object.fromEntries(min_amounts.map((m) => [m.currency, m.amount_minor])),
          updated_at: new Date(),
        };
        await tx.stream_message_settings.upsert({
          where: { creator_id },
          create: { ...data, creator_id },
          update: data,
        });
        return overview(tx, creator_id);
      }),
  );

  /** Neuer Link für die Moderation; der alte gilt sofort nicht mehr. */
  app.post('/stream-messages/moderator-link', { config: { access: 'user' } }, async (request) => {
    const token = createToken();
    const moderator_token_hash = hashToken(token);
    await editing(request, (tx, { id: creator_id }) =>
      tx.stream_message_settings.upsert({
        where: { creator_id },
        create: { creator_id, moderator_token_hash },
        update: { moderator_token_hash },
      }),
    );
    return { url: `${env.WEB_ORIGIN}/stream-freigabe#${token}` };
  });

  app.delete('/stream-messages/moderator-link', { config: { access: 'user' } }, async (request, reply) => {
    await db.stream_message_settings.updateMany({
      where: { creator_id: requireCreator(request).creatorId },
      data: { moderator_token_hash: null },
    });
    return reply.code(204).send();
  });

  app.post(
    '/stream-messages/:streamMessageId/decision',
    { config: { access: 'user' }, schema: decision },
    async (request, reply) => {
      const { creatorId } = requireCreator(request);
      await decide(creatorId, request.params.streamMessageId, request.body.approve, 'creator');
      return reply.code(204).send();
    },
  );

  /** Moderation über den geheimen Link, ohne Konto. Sie sieht nur, was gerade wartet. */
  const moderated = async (request: FastifyRequest) => {
    const moderator_token_hash = tokenIn(request, MODERATION_TOKEN_HEADER);
    const row =
      moderator_token_hash &&
      (await db.stream_message_settings.findUnique({
        where: { moderator_token_hash },
        include: { creators: { select: { name: true } } },
      }));
    if (!row) throw unauthorized();
    return row;
  };
  app.get('/stream-moderation', { config: { perMinute: 120 } }, async (request, reply) => {
    const { creator_id, creators } = await moderated(request);
    reply.header('cache-control', 'no-store');
    return { creator_name: creators.name, pending: await pending(db, creator_id) };
  });
  app.post(
    '/stream-moderation/:streamMessageId/decision',
    { config: { perMinute: 120 }, schema: decision },
    async (request, reply) => {
      const { creator_id } = await moderated(request);
      await decide(creator_id, request.params.streamMessageId, request.body.approve, 'moderator');
      return reply.code(204).send();
    },
  );
}
