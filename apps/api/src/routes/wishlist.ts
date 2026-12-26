import { isDemoCreator } from '@aera/core/demo';
import { WISH_MIN, WISH_MAX } from '@aera/core/goals';
import { z } from 'zod';
import { editing, paidOffersVisible, requireOwnImage } from '../lib/creators';
import { invalidField, notFound, Problem } from '../lib/problem';
import { importWish, productLink } from '../lib/wish-import';
import { wishlist, wishProgress } from '../lib/wishlist';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const text = (limit: number) =>
  z
    .string()
    .trim()
    .max(limit)
    .refine((s) => !s.includes('\0'));
const title = text(80).refine((s) => s.length > 0);
const url = z.string().trim().max(1600).refine(productLink);
const product = z.strictObject({
  id: z.uuid().optional(),
  title,
  description: text(600),
  url: url.nullable(),
  media_id: z.uuid().nullable(),
  target_minor: z.int().min(WISH_MIN).max(WISH_MAX),
  collective: z.boolean(),
  birthday: z.boolean(),
  suggestion_id: z.uuid().optional(),
});
const settings = z.strictObject({
  enabled: z.boolean(),
  suggestions: z.boolean(),
  stream: z.boolean(),
  thanks: text(360),
  birthday: z
    .string()
    .refine((v) => z.iso.date().safeParse('2000-' + v).success)
    .nullable(),
});
const config = { access: 'user' } as const;
const limit = () => new Problem(409, 'wishlist_full', 'Die Wunschliste ist voll');
export async function wishlistRoutes(app: App) {
  const { db, env } = app.ctx;
  const read = async (creatorId: string) =>
    wishlist(db, env, creatorId, true, await paidOffersVisible(db, creatorId));
  app.get('/wishlist', { config }, async (req) => read(requireCreator(req).creatorId));
  app.post(
    '/wishlist/import',
    { config: { ...config, perMinute: 12 }, schema: { body: z.strictObject({ url }) } },
    async (req) => {
      requireCreator(req);
      return importWish(req.body.url);
    },
  );
  app.put('/wishlist/settings', { config, schema: { body: settings } }, async (req) => {
    const id = await editing(req, async (tx, { id: creator_id }) => {
      await tx.wishlist_settings.upsert({
        where: { creator_id },
        create: { creator_id, ...req.body },
        update: req.body,
      });
      return creator_id;
    });
    return read(id);
  });
  app.post('/wishlist/items', { config, schema: { body: product } }, async (req) => {
    const { id, suggestion_id, ...data } = req.body;
    const creatorId = await editing(req, async (tx, { id: creator_id, default_currency: currency }) => {
      if (data.media_id) await requireOwnImage(tx, creator_id, 'media_id', data.media_id);
      if (id) {
        const old = await tx.wishes.findFirst({ where: { id, creator_id } });
        if (!old) throw notFound();
        // Bereits vereinbarte Zwecke und Preise bleiben unverändert.
        const [p] = await wishProgress(tx, creator_id, id);
        if (p && (p.raised || p.reserved))
          throw new Problem(409, 'wish_locked', 'Dieser Wunsch wird bereits finanziert');
        await tx.wishes.update({ where: { id }, data: { ...data, currency } });
      } else {
        if ((await tx.wishes.count({ where: { creator_id, archived: false } })) >= 60) throw limit();
        const { _min } = await tx.wishes.aggregate({ where: { creator_id }, _min: { position: true } });
        await tx.wishes.create({
          data: { creator_id, ...data, currency, position: (_min.position ?? 0) - 1 },
        });
        if (
          suggestion_id &&
          !(await tx.wish_suggestions.deleteMany({ where: { id: suggestion_id, creator_id } })).count
        )
          throw notFound();
      }
      return creator_id;
    });
    return read(creatorId);
  });
  app.post(
    '/wishlist/organize',
    {
      config,
      schema: {
        body: z.strictObject({
          id: z.uuid(),
          action: z.enum(['first', 'up', 'down', 'archive', 'restore', 'delete', 'decline']),
        }),
      },
    },
    async (req) => {
      const { id, action } = req.body;
      const creatorId = await editing(req, async (tx, { id: creator_id }) => {
        if (action === 'decline') {
          await tx.wish_suggestions.deleteMany({ where: { id, creator_id } });
          return creator_id;
        }
        const items = await tx.wishes.findMany({
          where: { creator_id },
          orderBy: [{ position: 'asc' }, { id: 'desc' }],
        });
        const current = items.find((w) => w.id === id);
        if (!current) throw notFound();
        const active = items.filter((w) => !w.archived);
        if (action === 'delete') {
          if (await tx.wish_contributions.count({ where: { wish_id: id } }))
            throw new Problem(409, 'wish_locked', 'Nur Archivieren ist noch möglich');
          await tx.wishes.delete({ where: { id } });
        } else if (action === 'archive' || action === 'restore') {
          if (action === 'restore' && active.length >= 60) throw limit();
          await tx.wishes.update({ where: { id }, data: { archived: action === 'archive' } });
        } else {
          const i = active.indexOf(current);
          if (i < 0) throw notFound();
          const j =
            action === 'first' ? 0 : Math.min(active.length - 1, Math.max(0, i + (action === 'up' ? -1 : 1)));
          active.splice(i, 1);
          active.splice(j, 0, current);
          for (const [position, w] of active.entries())
            if (w.position !== position) await tx.wishes.update({ where: { id: w.id }, data: { position } });
        }
        return creator_id;
      });
      return read(creatorId);
    },
  );
  app.post(
    '/wishlist/suggest',
    {
      config: { ...config, fromPages: true, perMinute: 6 },
      schema: { body: z.strictObject({ creator_id: z.uuid(), title, url: url.nullable() }) },
    },
    async (req, reply) => {
      const user_id = requireAuth(req).userId;
      const { creator_id } = req.body;
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`select id from users where id=${user_id}::uuid for update`;
        const c = await tx.creators.findFirst({
          where: {
            id: creator_id,
            status: 'published',
            wishlist_settings: { enabled: true, suggestions: true },
          },
        });
        if (!c || c.owner_user_id === user_id || isDemoCreator(creator_id)) throw notFound();
        if (
          (await tx.wish_suggestions.count({ where: { creator_id, user_id } })) >= 3 ||
          (await tx.wish_suggestions.count({ where: { creator_id } })) >= 100
        )
          throw limit();
        if (await tx.conversations.count({ where: { creator_id, user_id, blocked_at: { not: null } } }))
          throw invalidField('creator_id', 'invalid', 'Vorschläge sind deaktiviert');
        await tx.wish_suggestions.create({ data: { ...req.body, user_id } });
      });
      return reply.code(201).send({ ok: true });
    },
  );
}
