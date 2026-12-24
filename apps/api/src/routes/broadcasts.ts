import { BROADCASTS_PER_DAY } from '@aera/core/inbox';
import { memberFilter, type MemberFilter } from '@aera/core/members';
import { Prisma, type DbLike } from '@aera/db';
import { countAudience } from '@aera/db/broadcasts';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { money } from '../lib/fan-views';
import { messageContent, requireMessageFiles, requirePaidContact } from '../lib/inbox';
import { mediaView } from '../lib/media';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ broadcastId: z.uuid() });
const DAY = 24 * 3600 * 1000;
const broadcastBody = messageContent({
  filter: memberFilter.strict().default({}),
  send_as_email: z.boolean().default(true),
  send_at: z.iso.datetime({ offset: true }).nullable().default(null),
});
type Body = z.infer<typeof broadcastBody>;

const include = {
  broadcast_attachments: { include: { media_assets: true }, orderBy: { position: 'asc' } },
} satisfies Prisma.broadcastsInclude;
type Row = Prisma.broadcastsGetPayload<{ include: typeof include }>;

/** Solange sie nicht unterwegs ist, lässt sie sich ändern oder löschen. */
const open = { in: ['scheduled', 'failed'] };
const alreadySent = () => new Problem(409, 'broadcast_sent', 'Diese Rundnachricht ist schon unterwegs');

/** Schema `Broadcast`. */
async function views(db: DbLike, rows: Row[]) {
  const ids = rows.map((row) => row.id);
  const stats = ids.length
    ? await db.$queryRaw<{ id: string; recipients: number; read: number; sales: number; revenue: bigint }[]>`
        select m.broadcast_id as id, count(*)::int as recipients,
          (count(*) filter (where t.user_read_at >= m.created_at))::int as read,
          count(s.amount_minor)::int as sales, coalesce(sum(s.amount_minor), 0)::bigint as revenue
        from messages m join conversations t on t.id = m.conversation_id
        left join message_unlocks u on u.message_id = m.id
        left join lateral (
          select i.amount_minor from order_items i join orders o on o.id = i.order_id
          where i.message_unlock_id = u.id and o.status in ('paid', 'partially_refunded') limit 1
        ) s on true
        where m.broadcast_id = any(${ids}::uuid[]) group by m.broadcast_id`
    : [];
  return rows.map((row) => {
    const { recipients = 0, read = 0, sales = 0, revenue = 0 } = stats.find((s) => s.id === row.id) ?? {};
    return {
      id: row.id,
      body: row.body,
      filter: memberFilter.parse(row.filter),
      attachments: row.broadcast_attachments.map(({ media_assets }) => mediaView(media_assets)),
      unlock_price: row.currency && money(row.amount_minor!, row.currency),
      send_as_email: row.send_as_email,
      status: row.status,
      send_at: row.send_at,
      sent_at: row.sent_at,
      created_at: row.created_at,
      stats: { recipients, read, sales, revenue: row.currency && money(revenue, row.currency) },
    };
  });
}

/** Rundnachrichten an einen Teil der Follower und Mitglieder (D-5). Der Worker verschickt sie. */
export async function broadcastRoutes(app: App) {
  const { db } = app.ctx;

  app.get(
    '/broadcasts',
    { config: { access: 'user', team: ['inbox'] }, schema: { querystring: pageQuery } },
    async (request) => {
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.broadcasts.findMany({
        where: { ...where, creator_id: requireCreator(request).creatorId },
        include,
        ...args,
      });
      const { items, next_cursor } = page(rows, request.query.limit, (row) => row);
      return { items: await views(db, items), next_cursor };
    },
  );

  app.get(
    '/broadcasts/audience',
    { config: { access: 'user', team: ['inbox'] }, schema: { querystring: memberFilter } },
    (request) => countAudience(db, requireCreator(request).creatorId, request.query),
  );

  app.get(
    '/broadcasts/:broadcastId',
    { config: { access: 'user', team: ['inbox'] }, schema: { params } },
    async (request) => {
      const row = await db.broadcasts.findFirst({
        where: { id: request.params.broadcastId, creator_id: requireCreator(request).creatorId },
        include,
      });
      if (!row) throw notFound();
      return (await views(db, [row]))[0];
    },
  );

  async function requireFilter(tx: DbLike, creator_id: string, { tier_id, product_id }: MemberFilter) {
    if (tier_id && !(await tx.tiers.count({ where: { id: tier_id, creator_id } })))
      throw invalidField('filter', 'not_found', 'Diese Stufe gibt es nicht');
    if (product_id && !(await tx.products.count({ where: { id: product_id, creator_id } })))
      throw invalidField('filter', 'not_found', 'Dieses Produkt gibt es nicht');
  }

  const save = (request: Parameters<typeof editing>[0], given: Body, id?: string) =>
    editing(request, async (tx, creator, auth) => {
      const { body = null, media_ids, unlock_price, filter, send_as_email } = given;
      const creator_id = creator.id;
      if (creator.status === 'suspended')
        throw new Problem(403, 'creator_suspended', 'Diese Seite ist gesperrt');
      if (creator.status !== 'published')
        throw new Problem(409, 'page_not_published', 'Zuerst muss die Seite online sein');
      const now = new Date();
      const send_at = given.send_at ? new Date(given.send_at) : now;
      if (send_at < new Date(now.getTime() - 60_000))
        throw invalidField('send_at', 'in_past', 'Dieser Zeitpunkt ist schon vorbei');
      await requireFilter(tx, creator_id, filter);
      if (unlock_price) await requirePaidContact(tx, creator);
      await requireMessageFiles(tx, { creator_id }, media_ids);
      const near = await tx.broadcasts.count({
        where: {
          creator_id,
          id: { not: id },
          status: { not: 'failed' },
          send_at: { gt: new Date(send_at.getTime() - DAY), lt: new Date(send_at.getTime() + DAY) },
        },
      });
      if (near >= BROADCASTS_PER_DAY)
        throw new Problem(409, 'broadcast_limit', `Höchstens ${BROADCASTS_PER_DAY} in 24 Stunden`);
      const data = {
        body,
        filter,
        currency: unlock_price?.currency ?? null,
        amount_minor: unlock_price?.amount_minor ?? null,
        send_as_email,
        send_at,
        status: 'scheduled',
      };
      if (id) {
        if (!(await tx.broadcasts.count({ where: { id, creator_id } }))) throw notFound();
        const { count } = await tx.broadcasts.updateMany({ where: { id, status: open }, data });
        if (!count) throw alreadySent();
        await tx.broadcast_attachments.deleteMany({ where: { broadcast_id: id } });
      }
      const row = id
        ? { id }
        : await tx.broadcasts.create({ data: { ...data, creator_id, created_by: auth.userId } });
      await tx.broadcast_attachments.createMany({
        data: media_ids.map((media_id, position) => ({
          creator_id,
          broadcast_id: row.id,
          media_id,
          position,
        })),
      });
      return (
        await views(tx, [await tx.broadcasts.findUniqueOrThrow({ where: { id: row.id }, include })])
      )[0];
    });

  app.post(
    '/broadcasts',
    { config: { access: 'user', team: ['inbox'] }, schema: { body: broadcastBody } },
    async (request, reply) => reply.code(201).send(await save(request, request.body)),
  );

  app.put(
    '/broadcasts/:broadcastId',
    { config: { access: 'user', team: ['inbox'] }, schema: { params, body: broadcastBody } },
    (request) => save(request, request.body, request.params.broadcastId),
  );

  app.delete(
    '/broadcasts/:broadcastId',
    { config: { access: 'user', team: ['inbox'] }, schema: { params } },
    async (request, reply) => {
      const where = { id: request.params.broadcastId, creator_id: requireCreator(request).creatorId };
      if (!(await db.broadcasts.count({ where }))) throw notFound();
      const { count } = await db.broadcasts.deleteMany({ where: { ...where, status: open } });
      if (!count) throw alreadySent();
      return reply.code(204).send();
    },
  );
}
