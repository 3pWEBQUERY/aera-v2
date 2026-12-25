import { randomUUID } from 'node:crypto';
import {
  ALERT_COUNT_MAX,
  ALERT_DESIGN,
  ALERT_EVENTS,
  ALERT_NAME_MAX,
  ALERT_POSITIONS,
  ALERT_PROTOCOL,
  ALERT_REPLAY_MINUTES,
  ALERT_REVOKED,
  ALERT_SECONDS,
  ALERT_TEXT_MAX,
  ALERT_TEXTS,
  ALERT_WIDGETS_MAX,
  alertChannel,
  alertText,
  countText,
  hasCount,
  localeOf,
  type AlertDesign,
  type AlertEventKind,
  type AlertShow,
  type AlertSignal,
} from '@aera/core/alerts';
import { PLATFORM_NAMES, type Platform } from '@aera/core/channels';
import { formatPrice } from '@aera/core/money';
import { PRICE_MAX } from '@aera/core/onboarding';
import { createToken, hashToken } from '@aera/core/tokens';
import { speakable } from '@aera/core/stream';
import type { alert_events, DbLike, Prisma } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { editing, requireOwnImage } from '../lib/creators';
import { imageView } from '../lib/images';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem, unauthorized } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

/** So lange gilt der Link zum Ton. Die Quelle lädt ihn sofort, auch wenn der Alert noch warten muss. */
const SOUND_SECONDS = 5 * 60;
/** Mehr holt eine Quelle nach einem Abbruch nicht nach, sonst laufen minutenlang alte Alerts. */
const REPLAY_MAX = 20;

const plain = (max: number) =>
  z
    .string()
    .transform((v) => v.replaceAll('\0', '').trim())
    .pipe(z.string().min(1).max(max));
const color = z.string().regex(/^#[0-9a-f]{6}$/);
const design = z.strictObject({
  position: z.enum(ALERT_POSITIONS),
  background: color.nullable(),
  color,
  volume: z.number().int().min(0).max(100),
  show_message: z.boolean(),
}) satisfies z.ZodType<AlertDesign>;
const rule = z.strictObject({
  event: z.enum(ALERT_EVENTS),
  enabled: z.boolean(),
  message_template: plain(ALERT_TEXT_MAX),
  sound_media_id: z.uuid().nullable(),
  image_media_id: z.uuid().nullable(),
  duration_ms: z
    .number()
    .int()
    .min(ALERT_SECONDS.min * 1000)
    .max(ALERT_SECONDS.max * 1000),
  min_amounts: z
    .array(
      z.strictObject({
        currency: z.enum(['CHF', 'EUR', 'USD']),
        amount_minor: z.number().int().min(1).max(PRICE_MAX),
      }),
    )
    .refine((list) => new Set(list.map((m) => m.currency)).size === list.length, 'Jede Währung einmal'),
  /** Ab so vielen verschenkten Abos, Bits oder Kicks. */
  min_count: z.number().int().min(1).max(ALERT_COUNT_MAX).default(1),
});
type Rule = z.infer<typeof rule>;
const widgetBody = z.strictObject({
  name: plain(ALERT_NAME_MAX),
  design: design.optional(),
  rules: z
    .array(rule)
    .refine((list) => new Set(list.map((r) => r.event)).size === list.length, 'Jedes Ereignis einmal')
    .optional(),
});
const params = z.object({ widgetId: z.uuid() });

const widgetInclude = {
  alert_rules: {
    include: {
      media_assets_alert_rules_creator_id_image_media_idTomedia_assets: true,
      media_assets_alert_rules_creator_id_sound_media_idTomedia_assets: true,
    },
  },
  creators: true,
} satisfies Prisma.alert_widgetsInclude;

const minimum = (value: Prisma.JsonValue) => value as Record<string, number>;
const designOf = (value: Prisma.JsonValue): AlertDesign => ({ ...ALERT_DESIGN, ...(value as object) });

/** Stream-Alerts für OBS und Streamlabs (SW-1). */
export async function alertRoutes(app: App) {
  const { db, env, redis, storage } = app.ctx;
  const send = (channel: string, signal: AlertSignal) =>
    redis.publish(alertChannel(channel), JSON.stringify(signal));

  /** Wie viele Quellen im Moment offen sind, über alle Prozesse der API hinweg. */
  async function connected(ids: string[]) {
    if (!ids.length) return new Set<string>();
    const counts = (await redis.pubsub('NUMSUB', ...ids.map(alertChannel))) as (string | number)[];
    return new Set(ids.filter((_, i) => Number(counts[i * 2 + 1]) > 0));
  }

  async function widgetViews(tx: DbLike, where: Prisma.alert_widgetsWhereInput) {
    const rows = await tx.alert_widgets.findMany({
      where,
      include: { alert_rules: true },
      orderBy: { id: 'desc' },
    });
    const open = await connected(rows.map((row) => row.id));
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      design: designOf(row.design),
      rules: ALERT_EVENTS.flatMap((event) => row.alert_rules.filter((r) => r.event === event)).map((r) => ({
        event: r.event,
        enabled: r.enabled,
        message_template: r.message_template,
        sound_media_id: r.sound_media_id,
        image_media_id: r.image_media_id,
        duration_ms: r.duration_ms,
        min_amounts: Object.entries(minimum(r.min_amounts)).map(([currency, amount_minor]) => ({
          currency,
          amount_minor,
        })),
        min_count: r.min_count,
      })),
      last_shown_at: row.last_shown_at,
      connected: open.has(row.id),
    }));
  }
  const widgetView = async (tx: DbLike, id: string) => (await widgetViews(tx, { id }))[0]!;

  /** Das Token steht hinter dem Rautezeichen. So landet es in keinem Protokoll eines Servers. */
  const sourceUrl = (token: string) => `${env.WEB_ORIGIN}/stream-alerts#${token}`;

  async function requireOwnWidget(tx: DbLike, creator_id: string, id: string) {
    if (!(await tx.alert_widgets.count({ where: { id, creator_id } }))) throw notFound();
  }

  async function saveRules(tx: DbLike, creator_id: string, widget_id: string, rules: Rule[]) {
    for (const { image_media_id, sound_media_id } of rules) {
      if (image_media_id) await requireOwnImage(tx, creator_id, 'image_media_id', image_media_id);
      const sound = sound_media_id && {
        id: sound_media_id,
        creator_id,
        purpose: 'alert_sound',
        status: 'ready',
        deleted_at: null,
      };
      if (sound && !(await tx.media_assets.count({ where: sound }))) {
        throw invalidField('sound_media_id', 'not_found', 'Diesen Ton gibt es nicht');
      }
    }
    await tx.alert_rules.deleteMany({ where: { widget_id } });
    await tx.alert_rules.createMany({
      data: rules.map(({ min_amounts, ...values }) => ({
        ...values,
        creator_id,
        widget_id,
        min_amounts: Object.fromEntries(min_amounts.map((m) => [m.currency, m.amount_minor])),
      })),
    });
  }

  app.get(
    '/alert-widgets',
    { config: { access: 'user' }, schema: { querystring: pageQuery } },
    async (request) => {
      const { where, take } = pageArgs(request.query);
      const views = await widgetViews(db, { ...where, creator_id: requireCreator(request).creatorId });
      return page(views.slice(0, take), request.query.limit, (view) => view);
    },
  );

  app.post(
    '/alert-widgets',
    { config: { access: 'user' }, schema: { body: widgetBody } },
    async (request, reply) => {
      const token = createToken();
      const widget = await editing(request, async (tx, { id: creator_id, locale }) => {
        if ((await tx.alert_widgets.count({ where: { creator_id } })) >= ALERT_WIDGETS_MAX) {
          throw invalidField('name', 'too_many', `Höchstens ${ALERT_WIDGETS_MAX} Quellen`);
        }
        const { name, design = ALERT_DESIGN, rules } = request.body;
        const { id } = await tx.alert_widgets.create({
          data: { creator_id, name, design: { ...design }, token_hash: hashToken(token) },
        });
        const start = ALERT_EVENTS.map((event) => ({
          event,
          enabled: true,
          message_template: ALERT_TEXTS[localeOf(locale)][event],
          sound_media_id: null,
          image_media_id: null,
          duration_ms: ALERT_SECONDS.start * 1000,
          min_amounts: [],
          min_count: 1,
        }));
        await saveRules(tx, creator_id, id, rules ?? start);
        return widgetView(tx, id);
      });
      return reply.code(201).send({ widget, source_url: sourceUrl(token) });
    },
  );

  app.put(
    '/alert-widgets/:widgetId',
    { config: { access: 'user' }, schema: { params, body: widgetBody } },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        const id = request.params.widgetId;
        await requireOwnWidget(tx, creator_id, id);
        const { name, design, rules } = request.body;
        await tx.alert_widgets.update({
          where: { id },
          data: { name, design: design && { ...design }, updated_at: new Date() },
        });
        if (rules) await saveRules(tx, creator_id, id, rules);
        return widgetView(tx, id);
      }),
  );

  app.delete(
    '/alert-widgets/:widgetId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const id = request.params.widgetId;
      const { count } = await db.alert_widgets.deleteMany({
        where: { id, creator_id: requireCreator(request).creatorId },
      });
      if (!count) throw notFound();
      await send(id, { type: 'revoked' });
      return reply.code(204).send();
    },
  );

  app.post(
    '/alert-widgets/:widgetId/rotate-token',
    { config: { access: 'user' }, schema: { params } },
    async (request) => {
      const id = request.params.widgetId;
      const token = createToken();
      await editing(request, async (tx, { id: creator_id }) => {
        await requireOwnWidget(tx, creator_id, id);
        await tx.alert_widgets.update({ where: { id }, data: { token_hash: hashToken(token) } });
      });
      await send(id, { type: 'revoked' });
      return { widget: await widgetView(db, id), source_url: sourceUrl(token) };
    },
  );

  const offline = () => new Problem(409, 'alert_offline', 'Keine Quelle ist verbunden');

  app.post(
    '/alert-widgets/:widgetId/test',
    {
      config: { access: 'user' },
      schema: { params, body: z.strictObject({ event: z.enum(ALERT_EVENTS) }) },
    },
    async (request, reply) => {
      const { userId, creatorId } = requireCreator(request);
      const id = request.params.widgetId;
      await requireOwnWidget(db, creatorId, id);
      await rateLimit(redis, `alert:${userId}`, 60, 600);
      if (!(await send(id, { type: 'test', event: request.body.event }))) throw offline();
      return reply.code(202).send();
    },
  );

  app.get(
    '/alert-events',
    { config: { access: 'user' }, schema: { querystring: pageQuery } },
    async (request) => {
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.alert_events.findMany({
        // Was auf eine Freigabe wartet, steht noch nicht hier (SW-3).
        where: { ...where, creator_id: requireCreator(request).creatorId, released_at: { not: null } },
        ...args,
      });
      return page(rows, request.query.limit, (row) => ({
        id: row.id,
        event: row.event,
        display_name: row.display_name,
        amount:
          row.amount_minor !== null && row.currency
            ? { amount_minor: Number(row.amount_minor), currency: row.currency }
            : null,
        platform: row.platform,
        quantity: row.quantity,
        message: row.message,
        is_test: row.is_test,
        created_at: row.created_at,
      }));
    },
  );

  app.post(
    '/alert-events/:eventId/repeat',
    { config: { access: 'user' }, schema: { params: z.object({ eventId: z.uuid() }) } },
    async (request, reply) => {
      const { userId, creatorId } = requireCreator(request);
      const id = request.params.eventId;
      if (
        !(await db.alert_events.count({ where: { id, creator_id: creatorId, released_at: { not: null } } }))
      )
        throw notFound();
      await rateLimit(redis, `alert:${userId}`, 60, 600);
      if (!(await send(creatorId, { type: 'event', event_id: id, repeat: true }))) throw offline();
      return reply.code(202).send();
    },
  );

  const findWidget = async (request: FastifyRequest) => {
    const protocols = String(request.headers['sec-websocket-protocol'] ?? '').split(/\s*,\s*/);
    const token = protocols.find((value) => value !== ALERT_PROTOCOL);
    return protocols.includes(ALERT_PROTOCOL) && token
      ? db.alert_widgets.findUnique({ where: { token_hash: hashToken(token) } })
      : null;
  };
  type Alert = Pick<
    alert_events,
    'id' | 'event' | 'display_name' | 'amount_minor' | 'currency' | 'message' | 'platform' | 'quantity'
  > & { stream_messages?: { read_aloud: boolean } | null };

  /** Was die Quelle zeigen soll. `force` zeigt den Alert auch, wenn die Regel ihn sonst auslässt. */
  async function show(widgetId: string, event: Alert, force: boolean): Promise<AlertShow | null> {
    // Jedes Mal frisch, damit Änderungen im Studio auch in einer offenen Quelle gelten.
    const widget = await db.alert_widgets.findUnique({ where: { id: widgetId }, include: widgetInclude });
    const rule = widget?.alert_rules.find((r) => r.event === event.event);
    if (!widget || !rule) return null;
    const least = event.currency ? minimum(rule.min_amounts)[event.currency] : undefined;
    const few =
      event.quantity !== null && hasCount(rule.event as AlertEventKind) && event.quantity < rule.min_count;
    if (!force && (!rule.enabled || few || (least && Number(event.amount_minor ?? 0) < least))) return null;
    const design = designOf(widget.design);
    const image = imageView(env, rule.media_assets_alert_rules_creator_id_image_media_idTomedia_assets);
    const sound = rule.media_assets_alert_rules_creator_id_sound_media_idTomedia_assets;
    const amount =
      event.amount_minor !== null && event.currency
        ? formatPrice(Number(event.amount_minor), event.currency)
        : undefined;
    const locale = localeOf(widget.creators.locale);
    const { platform, quantity } = event;
    const message = design.show_message ? event.message : null;
    // Stumme Quellen lesen auch nicht vor.
    const spoken = message && design.volume && event.stream_messages?.read_aloud ? speakable(message) : '';
    return {
      id: event.id,
      again: force,
      text: alertText(rule.message_template, locale, {
        name: event.display_name,
        amount,
        ...(platform && {
          platform: PLATFORM_NAMES[platform as Platform],
          count: countText(event.event, quantity ?? 1, platform, locale),
        }),
      }),
      message,
      image_url: image?.url ?? null,
      sound_url: sound?.storage_key
        ? await storage.downloadUrl({
            key: sound.storage_key,
            type: sound.mime_type,
            expiresIn: SOUND_SECONDS,
          })
        : null,
      duration_ms: rule.duration_ms,
      design,
      speech: spoken
        ? {
            text: spoken,
            locale,
            audio: (await app.ctx.speak(spoken, locale))?.toString('base64') ?? null,
          }
        : null,
    };
  }
  const greetings = {
    de: 'Toller Stream!',
    en: 'Great stream!',
    es: '¡Qué buena transmisión!',
    fr: 'Super live !',
    it: 'Che bella diretta!',
    nl: 'Geweldige stream!',
    pt: 'Que ótima transmissão!',
  };
  const EXAMPLE_COUNT: Partial<Record<AlertEventKind, number>> = { channel_gift: 5, channel_cheer: 100 };
  const example = (event: AlertEventKind, locale: string, currency: string): Alert => ({
    id: randomUUID(),
    event,
    display_name: 'Noa',
    ...(event.startsWith('channel_')
      ? { amount_minor: null, currency: null, platform: 'twitch', quantity: EXAMPLE_COUNT[event] ?? 1 }
      : { amount_minor: 500n, currency, platform: null, quantity: null }),
    message: event !== 'tip' && event !== 'channel_cheer' ? null : greetings[localeOf(locale)],
  });

  app.get(
    '/alert-stream',
    {
      websocket: true,
      preValidation: async (request) => {
        if (!(await findWidget(request))) throw unauthorized();
      },
    },
    async (socket, request) => {
      // Der Browser kann schon schreiben, während die API noch liest.
      const early: string[] = [];
      let read = (data: string) => void early.push(data);
      socket.on('message', (data) => read(String(data)));

      const widget = await findWidget(request);
      if (!widget) return socket.close(ALERT_REVOKED);
      const { id, creator_id } = widget;
      const creator = await db.creators.findUniqueOrThrow({
        where: { id: creator_id },
      });
      const sent = new Set<string>();
      const push = async (event: Alert, force = false) => {
        if (!force && sent.has(event.id)) return;
        sent.add(event.id);
        const alert = await show(id, event, force);
        if (alert && socket.readyState === socket.OPEN) socket.send(JSON.stringify(alert));
      };
      // Der Reihe nach, sonst überholt ein Alert ohne Bild den davor.
      let line = Promise.resolve();
      const queue = (task: () => Promise<unknown>) => {
        line = line.then(task).then(
          () => {},
          (err) => request.log.error({ err }, 'Alert liess sich nicht zeigen'),
        );
      };

      // Die Quelle meldet jeden Alert, den sie gezeigt hat.
      read = (data) => {
        const shown = z.uuid().safeParse(data);
        if (!shown.success) return;
        queue(async () => {
          const now = new Date();
          await db.alert_events.updateMany({
            where: { id: shown.data, creator_id, shown_at: null },
            data: { shown_at: now },
          });
          await db.alert_widgets.updateMany({ where: { id }, data: { last_shown_at: now } });
        });
      };
      early.forEach(read);

      await app.relay(socket, [alertChannel(creator_id), alertChannel(id)], (message) => {
        const signal = JSON.parse(message) as AlertSignal;
        if (signal.type === 'revoked') return socket.close(ALERT_REVOKED);
        queue(async () => {
          if (signal.type === 'test') {
            const settings = await db.stream_message_settings.findUnique({ where: { creator_id } });
            const stream_messages = signal.event === 'tip' ? settings : null;
            const test = example(signal.event, creator.locale, creator.default_currency);
            return push({ ...test, stream_messages }, true);
          }
          const event = await db.alert_events.findFirst({
            where: { id: signal.event_id, creator_id, released_at: { not: null } },
            include: { stream_messages: true },
          });
          if (event) await push(event, signal.repeat);
        });
      });
      queue(async () => {
        const missed = await db.alert_events.findMany({
          where: {
            creator_id,
            shown_at: null,
            released_at: { gt: new Date(Date.now() - ALERT_REPLAY_MINUTES * 60_000) },
          },
          include: { stream_messages: true },
          orderBy: { released_at: 'desc' },
          take: REPLAY_MAX,
        });
        for (const event of missed.reverse()) await push(event);
      });
    },
  );
}
