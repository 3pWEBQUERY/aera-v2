import { RECOMMENDATION_NOTE_MAX, RECOMMENDATION_REQUESTS_MAX, RECOMMENDATIONS_MAX } from '@aera/core/growth';
import { handleOf } from '@aera/core/page';
import type { DbLike } from '@aera/db';
import { z } from 'zod';
import { editing } from '../lib/creators';
import { invalidField, notFound, Problem } from '../lib/problem';
import { recommendedCreator } from '../lib/recommendations';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const note = z
  .string()
  .trim()
  .max(RECOMMENDATION_NOTE_MAX)
  .nullish()
  .transform((text) => text || null);
const params = z.object({ recommendationId: z.uuid() });
const live = { in: ['pending', 'active'] };

/** Zwei Creator empfehlen sich gegenseitig. Sichtbar wird es erst, wenn beide zugesagt haben (W-5). */
export async function recommendationRoutes(app: App) {
  const { db, env } = app.ctx;

  async function views(creatorId: string, id?: string) {
    const rows = await db.creator_recommendations.findMany({
      where: { id, status: live, OR: [{ creator_id: creatorId }, { partner_id: creatorId }] },
      include: {
        creators_creator_recommendations_partner_idTocreators: true,
        creators_creator_recommendations_creator_idTocreators: true,
      },
      orderBy: { created_at: 'desc' },
    });
    return Promise.all(
      rows.map(async (row) => {
        const asked = row.creator_id === creatorId;
        const partner = asked
          ? row.creators_creator_recommendations_partner_idTocreators
          : row.creators_creator_recommendations_creator_idTocreators;
        return {
          id: row.id,
          status: row.status,
          direction: asked ? 'sent' : 'received',
          partner: await recommendedCreator(db, env, partner),
          note: asked ? row.creator_note : row.partner_note,
          partner_note: asked ? row.partner_note : row.creator_note,
          created_at: row.created_at,
        };
      }),
    );
  }

  /** Sperrt eine laufende Empfehlung, an der der Creator beteiligt ist. */
  async function own(tx: DbLike, creatorId: string, id: string) {
    await tx.$queryRaw`select id from creator_recommendations where id = ${id}::uuid for update`;
    const row = await tx.creator_recommendations.findFirst({
      where: { id, status: live, OR: [{ creator_id: creatorId }, { partner_id: creatorId }] },
    });
    if (!row) throw notFound();
    return row;
  }

  async function requireRoom(tx: DbLike, creatorId: string) {
    const active = await tx.creator_recommendations.count({
      where: { status: 'active', OR: [{ creator_id: creatorId }, { partner_id: creatorId }] },
    });
    if (active >= RECOMMENDATIONS_MAX)
      throw new Problem(
        409,
        'too_many_recommendations',
        `Höchstens ${RECOMMENDATIONS_MAX} Empfehlungen auf einmal`,
      );
  }

  app.get('/recommendations', { config: { access: 'user' } }, async (request) => ({
    items: await views(requireCreator(request).creatorId),
  }));

  app.post(
    '/recommendations',
    {
      config: { access: 'user', perMinute: 10 },
      schema: { body: z.strictObject({ address: z.string().trim().min(1).max(200), note }) },
    },
    async (request, reply) => {
      const row = await editing(request, async (tx, creator) => {
        if (creator.status !== 'published')
          throw new Problem(409, 'page_not_published', 'Zuerst muss die Seite online sein');
        const { address } = request.body;
        const handle = handleOf(env.WEB_ORIGIN, address);
        const host = address
          .toLowerCase()
          .replace(/^https?:\/\//, '')
          .replace(/\/.*$/, '');
        const partner = await tx.creators.findFirst({
          where: {
            status: 'published',
            review_status: { not: 'rejected' },
            OR: [...(handle ? [{ handle }] : []), { custom_domains: { hostname: host, status: 'active' } }],
          },
        });
        if (!partner) throw invalidField('address', 'not_found', 'Diese Seite gibt es nicht');
        if (partner.id === creator.id) throw invalidField('address', 'own_page', 'Das ist die eigene Seite');
        const known = await tx.creator_recommendations.findFirst({
          where: {
            status: live,
            OR: [
              { creator_id: creator.id, partner_id: partner.id },
              { creator_id: partner.id, partner_id: creator.id },
            ],
          },
        });
        if (known) throw new Problem(409, 'already_recommended', 'Mit dieser Seite läuft schon etwas');
        // Wer abgelehnt hat, soll nicht nochmals gefragt werden, kann aber selbst anfragen.
        const refused = await tx.creator_recommendations.count({
          where: { creator_id: creator.id, partner_id: partner.id, status: 'declined' },
        });
        if (refused) throw new Problem(409, 'recommendation_declined', 'Diese Seite möchte das nicht');
        // Zurückgezogene zählen einen Tag lang mit, sonst ginge an eine Seite E-Mail um E-Mail.
        const open = await tx.creator_recommendations.count({
          where: {
            creator_id: creator.id,
            OR: [{ status: 'pending' }, { created_at: { gt: new Date(Date.now() - 24 * 3600_000) } }],
          },
        });
        if (open >= RECOMMENDATION_REQUESTS_MAX)
          throw new Problem(
            409,
            'too_many_requests_open',
            `Höchstens ${RECOMMENDATION_REQUESTS_MAX} offene Anfragen auf einmal`,
          );
        await requireRoom(tx, creator.id);
        // Fragt die andere Seite im selben Moment an, lässt der Index nur eine Zeile zu.
        const { count } = await tx.creator_recommendations.createMany({
          data: { creator_id: creator.id, partner_id: partner.id, creator_note: request.body.note },
          skipDuplicates: true,
        });
        if (!count) throw new Problem(409, 'already_recommended', 'Mit dieser Seite läuft schon etwas');
        return tx.creator_recommendations.findFirstOrThrow({
          where: { creator_id: creator.id, partner_id: partner.id, status: 'pending' },
        });
      });
      await app.ctx.sendRecommendationEmail({ id: row.id });
      return reply.code(201).send((await views(row.creator_id, row.id))[0]);
    },
  );

  app.post(
    '/recommendations/:recommendationId/accept',
    { config: { access: 'user' }, schema: { params, body: z.strictObject({ note }) } },
    async (request) => {
      const { creatorId } = requireCreator(request);
      const { recommendationId: id } = request.params;
      await editing(request, async (tx, creator) => {
        const row = await own(tx, creator.id, id);
        if (row.partner_id !== creator.id || row.status !== 'pending') throw notFound();
        if (creator.status !== 'published')
          throw new Problem(409, 'page_not_published', 'Zuerst muss die Seite online sein');
        await requireRoom(tx, creator.id);
        await requireRoom(tx, row.creator_id);
        await tx.creator_recommendations.update({
          where: { id },
          data: { status: 'active', answered_at: new Date(), partner_note: request.body.note },
        });
      });
      return (await views(creatorId, id))[0];
    },
  );

  app.patch(
    '/recommendations/:recommendationId',
    { config: { access: 'user' }, schema: { params, body: z.strictObject({ note }) } },
    async (request) => {
      const { creatorId } = requireCreator(request);
      const { recommendationId: id } = request.params;
      await editing(request, async (tx, creator) => {
        const row = await own(tx, creator.id, id);
        await tx.creator_recommendations.update({
          where: { id },
          data: { [row.creator_id === creator.id ? 'creator_note' : 'partner_note']: request.body.note },
        });
      });
      return (await views(creatorId, id))[0];
    },
  );

  /** Ablehnen, zurückziehen oder beenden. Danach verschwinden beide Empfehlungen. */
  app.delete(
    '/recommendations/:recommendationId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      await editing(request, async (tx, creator) => {
        const row = await own(tx, creator.id, request.params.recommendationId);
        const declined = row.status === 'pending' && row.partner_id === creator.id;
        await tx.creator_recommendations.update({
          where: { id: row.id },
          data: {
            status: declined ? 'declined' : 'ended',
            ended_at: new Date(),
            ...(declined && { answered_at: new Date() }),
          },
        });
      });
      return reply.code(204).send();
    },
  );
}
