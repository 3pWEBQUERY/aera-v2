import { handleOf } from '@aera/core/page';
import {
  GUEST_NOTE_MAX,
  GUEST_POST_LIMIT,
  GUEST_TOPIC_MAX,
  SPLIT_MAX_BPS,
  SPLIT_MIN_BPS,
} from '@aera/core/splits';
import { type DbLike } from '@aera/db';
import { z } from 'zod';
import { audit } from '../lib/audit';
import { editing } from '../lib/creators';
import { copyPost, guestPostInclude, guestPostView } from '../lib/guest-posts';
import { postInclude } from '../lib/posts';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ guestPostId: z.uuid() });
const inviteBody = z.strictObject({
  /** Adresse der Seite des Gasts. */
  to: z.string().trim().min(1).max(254),
  /** 0 heisst: ohne Anteil. */
  share_bps: z.union([z.literal(0), z.int().min(SPLIT_MIN_BPS).max(SPLIT_MAX_BPS)]),
  topic: z
    .string()
    .trim()
    .max(GUEST_TOPIC_MAX)
    .nullish()
    .transform((text) => text || null),
});
const returnBody = z.strictObject({ note: z.string().trim().min(1).max(GUEST_NOTE_MAX) });
const submitBody = z.strictObject({ post_id: z.uuid() });

/** So lange steht eine Absage noch in der Liste. */
const DECLINED_DAYS = 30;

/**
 * Gast-Beiträge (P-4). Der Gast schreibt den Beitrag bei sich und reicht ihn ein. Dabei entsteht auf der anderen Seite
 * eine Kopie als Entwurf, und der abgemachte Anteil gilt ab dann. Veröffentlichen kann nur jene Seite.
 */
export async function guestPostRoutes(app: App) {
  const { db, env, redis, processFile, sendGuestPostEmail } = app.ctx;

  const find = async (tx: DbLike, where: { creator_id: string } | { guest_id: string }, id: string) => {
    const row = await tx.guest_posts.findFirst({ where: { ...where, id }, include: guestPostInclude });
    if (!row) throw notFound();
    return row;
  };
  const lock = (tx: DbLike, creatorId: string) =>
    tx.$queryRaw`select id from creators where id = ${creatorId}::uuid for update`;

  /** Nimmt den eingereichten Entwurf wieder von der Seite. Ist er schon erschienen, bleibt er. */
  async function takeBack(tx: DbLike, row: { post_id: string | null; split_id: string | null }) {
    const now = new Date();
    const { count } = await tx.posts.updateMany({
      where: { id: row.post_id!, published_at: null },
      // Der Name in der Adresse wird frei für die nächste Fassung.
      data: { slug: row.post_id!, deleted_at: now, status: 'draft', publish_at: null },
    });
    if (!count) throw new Problem(409, 'already_published', 'Der Beitrag ist schon erschienen');
    if (row.split_id)
      await tx.splits.updateMany({
        where: { id: row.split_id, status: 'active' },
        data: { status: 'ended', ended_at: now },
      });
  }

  app.get('/guest-posts', { config: { access: 'user' } }, async (request) => {
    const { creatorId: creator_id } = requireCreator(request);
    const rows = await db.guest_posts.findMany({
      where: {
        creator_id,
        OR: [
          { status: { in: ['invited', 'submitted'] } },
          { status: 'declined', ended_at: { gt: new Date(Date.now() - DECLINED_DAYS * 24 * 3600_000) } },
        ],
      },
      include: guestPostInclude,
      orderBy: { id: 'desc' },
      take: 100,
    });
    return { items: await Promise.all(rows.map((row) => guestPostView(db, env, row, 'host'))) };
  });

  app.post(
    '/guest-posts',
    { config: { access: 'second_factor' }, schema: { body: inviteBody } },
    async (request, reply) => {
      await rateLimit(redis, `guest-invite:${requireCreator(request).creatorId}`, 30, 24 * 3600);
      const { to, share_bps, topic } = request.body;
      const row = await editing(request, async (tx, { id: creator_id }, { userId }) => {
        const handle = handleOf(env.WEB_ORIGIN, to);
        const guest = handle && (await tx.creators.findFirst({ where: { handle, status: 'published' } }));
        if (!guest) throw invalidField('to', 'not_found', 'Diese Seite gibt es nicht');
        if (guest.id === creator_id) throw invalidField('to', 'own_page', 'Das ist die eigene Seite');
        if ((await tx.guest_posts.count({ where: { creator_id, status: 'invited' } })) >= GUEST_POST_LIMIT)
          throw new Problem(409, 'too_many_guests', `Höchstens ${GUEST_POST_LIMIT} offene Einladungen`);
        const created = await tx.guest_posts.create({
          data: { creator_id, guest_id: guest.id, share_bps, topic, invited_by: userId },
          include: guestPostInclude,
        });
        await audit(tx, request, {
          action: 'guest_post.invite',
          actor_kind: 'creator',
          target_type: 'guest_post',
          target_id: created.id,
          creator_id,
          details: { guest_id: guest.id, share_bps },
        });
        return created;
      });
      await sendGuestPostEmail({ id: row.id, event: 'invited' });
      return reply.code(201).send(await guestPostView(db, env, row, 'host'));
    },
  );

  /** Zieht eine Einladung zurück, zu der noch nichts eingereicht ist. */
  app.delete(
    '/guest-posts/:guestPostId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const { count } = await db.guest_posts.updateMany({
        where: {
          id: request.params.guestPostId,
          creator_id: requireCreator(request).creatorId,
          status: 'invited',
        },
        data: { status: 'ended', ended_at: new Date() },
      });
      if (!count) throw notFound();
      return reply.code(204).send();
    },
  );

  /** Gibt einen eingereichten Beitrag zurück und sagt, was fehlt. Der Gast kann danach nochmals einreichen. */
  app.post(
    '/guest-posts/:guestPostId/return',
    { config: { access: 'user' }, schema: { params, body: returnBody } },
    async (request) => {
      const row = await editing(request, async (tx, { id: creator_id }) => {
        const found = await find(tx, { creator_id }, request.params.guestPostId);
        if (found.status !== 'submitted') throw notFound();
        await takeBack(tx, found);
        return tx.guest_posts.update({
          where: { id: found.id },
          data: { status: 'invited', post_id: null, split_id: null, note: request.body.note },
          include: guestPostInclude,
        });
      });
      await sendGuestPostEmail({ id: row.id, event: 'returned' });
      return guestPostView(db, env, row, 'host');
    },
  );

  /** Beiträge, die diese Seite für andere schreibt oder geschrieben hat. */
  app.get('/me/guest-posts', { config: { access: 'user' } }, async (request) => {
    const { creatorId: guest_id } = requireAuth(request);
    if (!guest_id) return { items: [] };
    const rows = await db.guest_posts.findMany({
      where: {
        guest_id,
        status: { in: ['invited', 'submitted'] },
        creators_guest_posts_creator_idTocreators: { status: { not: 'deleted' } },
      },
      include: guestPostInclude,
      orderBy: { id: 'desc' },
      take: 100,
    });
    return { items: await Promise.all(rows.map((row) => guestPostView(db, env, row, 'guest'))) };
  });

  /** Reicht einen eigenen Beitrag ein. Das ist zugleich die Zusage zum Anteil. */
  app.post(
    '/me/guest-posts/:guestPostId/submit',
    { config: { access: 'second_factor' }, schema: { params, body: submitBody } },
    async (request) => {
      const { userId, creatorId: guest_id } = requireAuth(request);
      if (!guest_id) throw notFound();
      const { guestPostId } = request.params;
      const found = await find(db, { guest_id }, guestPostId);
      if (found.status !== 'invited') throw notFound();
      if (found.share_bps) {
        // Ohne Auszahlungskonto bliebe das Geld liegen.
        const account = await db.payout_accounts.findUnique({ where: { creator_id: guest_id } });
        if (!account?.payouts_enabled)
          throw new Problem(409, 'payout_required', 'Zuerst muss die Auszahlung eingerichtet sein');
      }
      await rateLimit(redis, `guest-submit:${userId}`, 30, 24 * 3600);
      const { row, files } = await db.$transaction(
        async (tx) => {
          await lock(tx, found.creator_id);
          const { status, share_bps, invited_by, creator_id, ...rest } = await find(
            tx,
            { guest_id },
            guestPostId,
          );
          const host = rest.creators_guest_posts_creator_idTocreators;
          if (status !== 'invited' || host.status !== 'published') throw notFound();
          const source = await tx.posts.findFirst({
            where: {
              id: request.body.post_id,
              creator_id: guest_id,
              deleted_at: null,
              status: { not: 'blocked' },
            },
            include: postInclude,
          });
          if (!source) throw invalidField('post_id', 'not_found', 'Diesen Beitrag gibt es nicht');
          const copy = await copyPost(tx, source, host);
          const now = new Date();
          const split =
            share_bps > 0 &&
            (await tx.splits.create({
              data: {
                creator_id,
                recipient_id: guest_id,
                scope: 'post',
                post_id: copy.id,
                share_bps,
                status: 'active',
                invited_by,
                accepted_at: now,
              },
            }));
          await audit(tx, request, {
            action: 'guest_post.submit',
            actor_kind: 'creator',
            target_type: 'guest_post',
            target_id: guestPostId,
            creator_id: guest_id,
            details: { share_bps },
          });
          const row = await tx.guest_posts.update({
            where: { id: guestPostId },
            data: {
              status: 'submitted',
              submitted_at: now,
              source_post_id: source.id,
              post_id: copy.id,
              split_id: split ? split.id : null,
              note: null,
            },
            include: guestPostInclude,
          });
          return { row, files: copy.files };
        },
        { timeout: 20_000 },
      );
      await Promise.all(files.map((id) => processFile({ id })));
      await sendGuestPostEmail({ id: guestPostId, event: 'submitted' });
      return guestPostView(db, env, row, 'guest');
    },
  );

  /** Lehnt ab oder zieht den Beitrag zurück, solange er nicht erschienen ist. */
  app.delete(
    '/me/guest-posts/:guestPostId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const { creatorId: guest_id } = requireAuth(request);
      if (!guest_id) throw notFound();
      const { id, creator_id } = await find(db, { guest_id }, request.params.guestPostId);
      const event = await db.$transaction(async (tx) => {
        await lock(tx, creator_id);
        const row = await find(tx, { guest_id }, id);
        if (row.status !== 'invited' && row.status !== 'submitted') throw notFound();
        const submitted = row.status === 'submitted';
        if (submitted) await takeBack(tx, row);
        await tx.guest_posts.update({
          where: { id },
          data: {
            status: submitted ? 'ended' : 'declined',
            ended_at: new Date(),
            post_id: null,
            split_id: null,
          },
        });
        return submitted ? ('withdrawn' as const) : ('declined' as const);
      });
      await sendGuestPostEmail({ id, event });
      return reply.code(204).send();
    },
  );
}
