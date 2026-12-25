import { TEAM_MAX, TEAM_ROLES, toTeamRoles } from '@aera/core/team';
import { hasTeamPlan } from '@aera/db/team';
import { z } from 'zod';
import { audit } from '../lib/audit';
import { creatorImages, editing } from '../lib/creators';
import { invalidField, mfaRequired, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { invitesFor, memberView } from '../lib/team';
import { normalizeEmail, userView } from '../lib/users';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const params = z.object({ memberId: z.uuid() });
const roles = z
  .array(z.enum(TEAM_ROLES))
  .min(1)
  .max(TEAM_ROLES.length)
  .transform((list) => toTeamRoles(list));
const include = { users_creator_members_user_idTousers: { select: { display_name: true } } } as const;
const planRequired = () => new Problem(403, 'plan_required', 'Dafür braucht es mindestens den Pro-Tarif');

/**
 * Team mit Rollen (ST-9). Nur der Inhaber verwaltet es. Eine Einladung hängt an der E-Mail-Adresse: Annehmen kann sie
 * nur, wer mit dieser Adresse angemeldet ist, darum steht in der E-Mail kein Geheimnis.
 */
export async function teamRoutes(app: App) {
  const { db, env, redis, sendTeamInviteEmail } = app.ctx;
  const owner = { access: 'second_factor' } as const;

  /** Bremst Einladungen, damit niemand über Ovateo fremde Postfächer füllt. */
  const limit = (creatorId: string) => rateLimit(redis, `team-invite:${creatorId}`, 30, 24 * 3600);

  app.get('/team', { config: { access: 'user' } }, async (request) => {
    const { creatorId: creator_id } = requireCreator(request);
    if (!(await hasTeamPlan(db, creator_id))) throw planRequired();
    const rows = await db.creator_members.findMany({
      where: { creator_id },
      include,
      orderBy: { id: 'asc' },
    });
    return { available: true, limit: TEAM_MAX, items: rows.map(memberView) };
  });

  app.post(
    '/team/members',
    { config: owner, schema: { body: z.strictObject({ email: z.email().max(254), roles }) } },
    async (request, reply) => {
      const { creatorId } = requireCreator(request);
      await limit(creatorId);
      const email = normalizeEmail(request.body.email);
      const row = await editing(request, async (tx, { id: creator_id }, { userId }) => {
        if (!(await hasTeamPlan(tx, creator_id))) throw planRequired();
        const own = await tx.users.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
        if (own.email?.toLowerCase() === email)
          throw invalidField('email', 'own_address', 'Das ist deine eigene Adresse');
        const team = await tx.creator_members.findMany({ where: { creator_id }, select: { email: true } });
        if (team.some((member) => member.email.toLowerCase() === email))
          throw invalidField('email', 'taken', 'Diese Person gehört schon dazu');
        if (team.length >= TEAM_MAX)
          throw invalidField('email', 'too_many', `Höchstens ${TEAM_MAX} Personen`);
        const created = await tx.creator_members.create({
          data: { creator_id, email, roles: request.body.roles, invited_by: userId },
          include,
        });
        await audit(tx, request, {
          action: 'team.invite',
          actor_kind: 'creator',
          target_type: 'creator_member',
          target_id: created.id,
          creator_id,
          details: { roles: created.roles },
        });
        return created;
      });
      await sendTeamInviteEmail({ id: row.id });
      return reply.code(201).send(memberView(row));
    },
  );

  app.patch(
    '/team/members/:memberId',
    { config: owner, schema: { params, body: z.strictObject({ roles }) } },
    (request) =>
      editing(request, async (tx, { id: creator_id }) => {
        if (!(await hasTeamPlan(tx, creator_id))) throw planRequired();
        const known = await tx.creator_members.findFirst({
          where: { id: request.params.memberId, creator_id },
        });
        if (!known) throw notFound();
        const row = await tx.creator_members.update({
          where: { id: known.id },
          data: { roles: request.body.roles },
          include,
        });
        await audit(tx, request, {
          action: 'team.change_roles',
          actor_kind: 'creator',
          target_type: 'creator_member',
          target_id: known.id,
          creator_id,
          details: { before: known.roles, after: row.roles },
        });
        return memberView(row);
      }),
  );

  /** Sendet die Einladung nochmals und verlängert sie. */
  app.post('/team/members/:memberId/invite', { config: owner, schema: { params } }, async (request) => {
    const { creatorId } = requireCreator(request);
    await limit(creatorId);
    const row = await editing(request, async (tx, { id: creator_id }) => {
      if (!(await hasTeamPlan(tx, creator_id))) throw planRequired();
      const known = await tx.creator_members.findFirst({
        where: { id: request.params.memberId, creator_id },
      });
      if (!known) throw notFound();
      if (known.user_id) throw new Problem(409, 'already_joined', 'Diese Person gehört schon dazu');
      return tx.creator_members.update({
        where: { id: known.id },
        data: { invited_at: new Date() },
        include,
      });
    });
    await sendTeamInviteEmail({ id: row.id });
    return memberView(row);
  });

  app.delete('/team/members/:memberId', { config: owner, schema: { params } }, async (request, reply) => {
    await editing(request, async (tx, { id: creator_id }) => {
      if (!(await hasTeamPlan(tx, creator_id))) throw planRequired();
      const { count } = await tx.creator_members.deleteMany({
        where: { id: request.params.memberId, creator_id },
      });
      if (!count) throw notFound();
      await audit(tx, request, {
        action: 'team.remove',
        actor_kind: 'creator',
        target_type: 'creator_member',
        target_id: request.params.memberId,
        creator_id,
      });
    });
    return reply.code(204).send();
  });

  /** Seiten, in deren Team diese Person ist oder eingeladen wurde. */
  app.get('/me/teams', { config: { access: 'user' } }, async (request) => {
    const { userId, team } = requireAuth(request);
    const rows = await db.creator_members.findMany({
      where: {
        OR: [{ user_id: userId }, await invitesFor(db, userId)],
        creators: { status: { not: 'deleted' } },
      },
      include: { creators: true },
      orderBy: { id: 'asc' },
    });
    return {
      items: await Promise.all(
        rows.map(async ({ id, creators: creator, roles: given, user_id }) => ({
          id,
          creator: {
            id: creator.id,
            name: creator.name,
            handle: creator.handle,
            avatar: (await creatorImages(db, env, creator)).avatar,
          },
          roles: toTeamRoles(given),
          status: user_id ? 'active' : 'invited',
          available: await hasTeamPlan(db, creator.id),
          current: user_id !== null && team?.creatorId === creator.id,
        })),
      ),
    };
  });

  app.post(
    '/me/teams/:memberId/accept',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const { userId } = requireAuth(request);
      const { count } = await db.creator_members.updateMany({
        where: {
          AND: [{ id: request.params.memberId }, await invitesFor(db, userId)],
          creators: { creator_plans: { ended_at: null, plans: { team_roles: true } } },
        },
        data: { user_id: userId, accepted_at: new Date() },
      });
      if (!count) throw notFound();
      return reply.code(204).send();
    },
  );

  /** Einladung ablehnen oder ein Team verlassen. */
  app.delete(
    '/me/teams/:memberId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const { userId } = requireAuth(request);
      const row = await db.creator_members.findFirst({
        where: {
          id: request.params.memberId,
          OR: [{ user_id: userId }, await invitesFor(db, userId)],
        },
      });
      if (!row) throw notFound();
      await db.$transaction([
        db.creator_members.deleteMany({ where: { id: row.id } }),
        db.sessions.updateMany({
          where: { user_id: userId, team_creator_id: row.creator_id },
          data: { team_creator_id: null },
        }),
      ]);
      return reply.code(204).send();
    },
  );

  /** Wechselt, für welche Seite diese Sitzung handelt; `null` für die eigene. */
  app.put(
    '/me/workspace',
    {
      config: { access: 'user' },
      schema: { body: z.strictObject({ creator_id: z.uuid().nullable() }) },
    },
    async (request) => {
      const auth = requireAuth(request);
      const { creator_id } = request.body;
      const target = creator_id === auth.creatorId ? null : creator_id;
      let given: ReturnType<typeof toTeamRoles> = [];
      if (target) {
        const row = await db.creator_members.findFirst({
          where: { creator_id: target, user_id: auth.userId, creators: { status: { not: 'deleted' } } },
        });
        if (!row) throw notFound();
        // In fremden Seiten stehen Angaben über andere, darum immer mit zweitem Faktor.
        if (!auth.mfaVerified) throw mfaRequired();
        if (!(await hasTeamPlan(db, target)))
          throw new Problem(409, 'team_unavailable', 'Der Tarif dieser Seite enthält kein Team mehr');
        given = toTeamRoles(row.roles);
      }
      await db.sessions.update({ where: { id: auth.sessionId }, data: { team_creator_id: target } });
      return userView(db, env, { ...auth, team: target ? { creatorId: target, roles: given } : null });
    },
  );
}
