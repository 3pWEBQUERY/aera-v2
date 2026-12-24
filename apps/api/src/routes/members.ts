import { memberFilter, NOTE_MAX, SEGMENT_NAME_MAX, SEGMENTS_MAX } from '@aera/core/members';
import type { DbLike, member_notes, member_segments } from '@aera/db';
import { loyaltyBadges } from '@aera/db/loyalty';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { countMembers, entitlementView, findMember, listMembers, memberAccess } from '../lib/members';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { paymentInclude, paymentView } from '../lib/payments';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ userId: z.uuid() });
const noteParams = params.extend({ noteId: z.uuid() });
const note = z.strictObject({ body: z.string().trim().min(1).max(NOTE_MAX) });
const segmentParams = z.object({ segmentId: z.uuid() });
const segment = z.strictObject({
  name: z.string().trim().min(1).max(SEGMENT_NAME_MAX),
  filter: memberFilter
    .strict()
    .refine((filter) => Object.values(filter).some(Boolean), { message: 'Die Auswahl ist leer' }),
});
/** Die Akte eines Mitglieds zeigt das Neuste; ältere Zahlungen stehen bei den Einnahmen. */
const RECENT = 50;

/** Mitglieder, Notizen, Zugang von Hand und Segmente (ST-4). */
export async function memberRoutes(app: App) {
  const { db } = app.ctx;

  const readSegment = async (tx: DbLike, creator_id: string, id: string) => {
    const row = await tx.member_segments.findFirst({ where: { id, creator_id } });
    if (!row) throw notFound();
    return memberFilter.parse(row.filter);
  };
  const segmentView = async (tx: DbLike, row: member_segments) => {
    const filter = memberFilter.parse(row.filter);
    return {
      id: row.id,
      name: row.name,
      filter,
      member_count: await countMembers(tx, row.creator_id, filter),
    };
  };
  const requireMember = async (tx: DbLike, creatorId: string, userId: string) => {
    const member = await findMember(tx, creatorId, userId);
    if (!member) throw notFound();
    return member;
  };
  const noteView = async (tx: DbLike, row: member_notes, fallback: string) => {
    const author = await tx.users.findUnique({
      where: { id: row.author_user_id },
      select: { display_name: true },
    });
    return {
      id: row.id,
      body: row.body,
      author_name: author?.display_name ?? fallback,
      created_at: row.created_at,
    };
  };

  app.get(
    '/members',
    {
      config: { access: 'second_factor' },
      schema: { querystring: pageQuery.extend({ ...memberFilter.shape, segment_id: z.uuid().optional() }) },
    },
    async (request) => {
      const { creatorId } = requireCreator(request);
      const { cursor, limit, segment_id, ...filter } = request.query;
      const saved = segment_id ? await readSegment(db, creatorId, segment_id) : {};
      const given = Object.fromEntries(Object.entries(filter).filter(([, value]) => value));
      return listMembers(db, creatorId, { ...saved, ...given }, { cursor, limit });
    },
  );

  app.get(
    '/members/:userId',
    { config: { access: 'second_factor' }, schema: { params } },
    async (request) => {
      const { creatorId: creator_id } = requireCreator(request);
      const { userId: user_id } = request.params;
      const member = await requireMember(db, creator_id, user_id);
      const [notes, payments, events, access, badges, creator] = await Promise.all([
        db.member_notes.findMany({ where: { creator_id, user_id }, orderBy: { id: 'desc' } }),
        db.payments.findMany({
          where: { creator_id, user_id },
          include: paymentInclude,
          orderBy: [{ paid_at: { sort: 'desc', nulls: 'first' } }, { id: 'desc' }],
          take: RECENT,
        }),
        db.subscription_events.findMany({
          where: { creator_id, subscriptions: { user_id } },
          orderBy: [{ occurred_at: 'desc' }, { id: 'desc' }],
          take: RECENT,
        }),
        memberAccess(db, creator_id, user_id),
        loyaltyBadges(db, [creator_id], [user_id]),
        db.creators.findUniqueOrThrow({ where: { id: creator_id }, select: { name: true } }),
      ]);
      return {
        member,
        notes: await Promise.all(notes.map((row) => noteView(db, row, creator.name))),
        payments: payments.map(paymentView),
        events: events.map(({ type, occurred_at, data }) => ({ type, occurred_at, data })),
        access,
        badges: badges(creator_id, user_id),
      };
    },
  );

  app.post(
    '/members/:userId/notes',
    { config: { access: 'user' }, schema: { params, body: note } },
    async (request, reply) => {
      const view = await editing(request, async (tx, creator, auth) => {
        const { userId: user_id } = request.params;
        await requireMember(tx, creator.id, user_id);
        const row = await tx.member_notes.create({
          data: { creator_id: creator.id, user_id, author_user_id: auth.userId, body: request.body.body },
        });
        return noteView(tx, row, creator.name);
      });
      return reply.code(201).send(view);
    },
  );

  app.patch(
    '/members/:userId/notes/:noteId',
    { config: { access: 'user' }, schema: { params: noteParams, body: note } },
    (request) =>
      editing(request, async (tx, creator) => {
        const { userId: user_id, noteId: id } = request.params;
        const [row] = await tx.member_notes.updateManyAndReturn({
          where: { id, user_id, creator_id: creator.id },
          data: { body: request.body.body, updated_at: new Date() },
        });
        if (!row) throw notFound();
        return noteView(tx, row, creator.name);
      }),
  );

  app.delete(
    '/members/:userId/notes/:noteId',
    { config: { access: 'user' }, schema: { params: noteParams } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        const { userId: user_id, noteId: id } = request.params;
        const { count } = await tx.member_notes.deleteMany({
          where: { id, user_id, creator_id: creator.id },
        });
        if (!count) throw notFound();
      });
      return reply.code(204).send();
    },
  );

  app.post(
    '/members/:userId/access',
    {
      config: { access: 'user' },
      schema: {
        params,
        body: z.strictObject({
          resource_type: z.enum(['tier', 'post', 'product']),
          resource_id: z.uuid(),
          ends_at: z.iso.datetime({ offset: true }).nullable().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { resource_type, resource_id } = request.body;
      const ends_at = request.body.ends_at ? new Date(request.body.ends_at) : null;
      if (ends_at && ends_at <= new Date())
        throw invalidField('ends_at', 'in_past', 'Dieser Zeitpunkt ist schon vorbei');
      const row = await editing(request, async (tx, { id: creator_id }) => {
        const { userId: user_id } = request.params;
        await requireMember(tx, creator_id, user_id);
        const where = { id: resource_id, creator_id, status: 'published' };
        const found = await {
          tier: () => tx.tiers.count({ where }),
          post: () => tx.posts.count({ where: { ...where, deleted_at: null } }),
          product: () => tx.products.count({ where: { ...where, deleted_at: null } }),
        }[resource_type]();
        if (!found)
          throw invalidField('resource_id', 'not_found', 'Das gibt es nicht oder ist nicht öffentlich');
        const known = await tx.entitlements.count({
          where: {
            creator_id,
            user_id,
            resource_type,
            resource_id,
            source_type: 'manual',
            revoked_at: null,
            OR: [{ ends_at: null }, { ends_at: { gt: new Date() } }],
          },
        });
        if (known) throw new Problem(409, 'access_exists', 'Diesen Zugang gibt es schon');
        return tx.entitlements.create({
          data: { creator_id, user_id, resource_type, resource_id, source_type: 'manual', ends_at },
        });
      });
      return reply.code(201).send(entitlementView(row));
    },
  );

  app.delete(
    '/members/:userId/access/:entitlementId',
    { config: { access: 'user' }, schema: { params: params.extend({ entitlementId: z.uuid() }) } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        const { userId: user_id, entitlementId: id } = request.params;
        // Gekauftes und Mitgliedschaften enden nur über Rückerstattung oder Kündigung.
        const { count } = await tx.entitlements.updateMany({
          where: { id, user_id, creator_id: creator.id, source_type: 'manual', revoked_at: null },
          data: { revoked_at: new Date(), revoke_reason: 'manual' },
        });
        if (!count) throw notFound();
      });
      return reply.code(204).send();
    },
  );

  async function requireFreeName(tx: DbLike, creator_id: string, name: string, id?: string) {
    const taken = await tx.member_segments.count({
      where: { creator_id, name: { equals: name, mode: 'insensitive' }, id: { not: id } },
    });
    if (taken) throw new Problem(409, 'segment_name_taken', 'Ein Segment mit diesem Namen gibt es schon');
  }

  app.get(
    '/segments',
    { config: { access: 'user' }, schema: { querystring: pageQuery } },
    async (request) => {
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.member_segments.findMany({
        where: { ...where, creator_id: requireCreator(request).creatorId },
        ...args,
      });
      const { items, next_cursor } = page(rows, request.query.limit, (row) => row);
      return { items: await Promise.all(items.map((row) => segmentView(db, row))), next_cursor };
    },
  );

  app.post('/segments', { config: { access: 'user' }, schema: { body: segment } }, async (request, reply) => {
    const view = await editing(request, async (tx, { id: creator_id }) => {
      await requireFreeName(tx, creator_id, request.body.name);
      if ((await tx.member_segments.count({ where: { creator_id } })) >= SEGMENTS_MAX)
        throw invalidField('name', 'too_many', `Höchstens ${SEGMENTS_MAX} Segmente`);
      return segmentView(tx, await tx.member_segments.create({ data: { creator_id, ...request.body } }));
    });
    return reply.code(201).send(view);
  });

  app.put(
    '/segments/:segmentId',
    { config: { access: 'user' }, schema: { params: segmentParams, body: segment } },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        const { segmentId: id } = request.params;
        await requireFreeName(tx, creator_id, request.body.name, id);
        const [row] = await tx.member_segments.updateManyAndReturn({
          where: { id, creator_id },
          data: { ...request.body, updated_at: new Date() },
        });
        if (!row) throw notFound();
        return segmentView(tx, row);
      }),
  );

  app.delete(
    '/segments/:segmentId',
    { config: { access: 'user' }, schema: { params: segmentParams } },
    async (request, reply) => {
      await editing(request, async (tx, { id: creator_id }) => {
        const { count } = await tx.member_segments.deleteMany({
          where: { id: request.params.segmentId, creator_id },
        });
        if (!count) throw notFound();
      });
      return reply.code(204).send();
    },
  );
}
