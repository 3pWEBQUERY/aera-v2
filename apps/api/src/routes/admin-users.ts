import { PAGE_LOCALES } from '@aera/core/translation';
import { REASON_MAX } from '@aera/core/moderation';
import { type AccountEmailJob } from '@aera/core/queues';
import { Prisma, type DbLike, type deletion_requests } from '@aera/db';
import { pageNeededUntil } from '@aera/db/deletion';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Env } from '../env';
import { audit } from '../lib/audit';
import { birthDateLocked, checkBirthDate } from '../lib/birth-date';
import { actionView, findActions, liftAction, notifyModeration, takeAction } from '../lib/moderation';
import { avatarView, userImage } from '../lib/images';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import { invalidField, notFound, Problem } from '../lib/problem';
import { normalizeEmail } from '../lib/users';
import { requireAuth } from '../plugins/sessions';
import type { App } from '../plugins/validation';
import { DELETE_AFTER, deletionView } from './personal-data';
import { paid } from './purchases';

const DAY = 24 * 3600 * 1000;
const params = z.object({ userId: z.uuid() });
const reason = z.string().trim().min(1).max(REASON_MAX);
const email = z.string().trim().max(254).pipe(z.email());
const display_name = z.string().trim().min(1).max(80);

const include = {
  ...userImage,
  creators_creators_owner_user_idTousers: {
    select: {
      id: true,
      handle: true,
      name: true,
      status: true,
      media_assets_creators_id_avatar_media_idTomedia_assets: true,
    },
  },
  platform_roles_platform_roles_user_idTousers: { select: { role: true } },
  sessions: { select: { last_seen_at: true }, orderBy: { last_seen_at: 'desc' }, take: 1 },
} satisfies Prisma.usersInclude;
type Row = Prisma.usersGetPayload<{ include: typeof include }>;

const creatorOf = ({ creators_creators_owner_user_idTousers: creator }: Row) =>
  creator?.status === 'deleted' ? null : creator;
/** Creator zeigen das Bild ihrer Seite, sonst gilt das Profilbild aus dem Konto. */
const facesOf = (env: Env, row: Row) => {
  const creator = creatorOf(row);
  const own = avatarView(env, row.media_assets_users_avatar_media_idTomedia_assets);
  if (!creator) return { avatar: own, creator };
  const { media_assets_creators_id_avatar_media_idTomedia_assets: image, ...ref } = creator;
  return { avatar: avatarView(env, image) ?? own, creator: ref };
};
/** Das höchste Recht zählt: Ein Admin darf alles, was die Moderation darf. */
const roleOf = ({ platform_roles_platform_roles_user_idTousers: roles }: Row) =>
  roles.some(({ role }) => role === 'admin') ? 'admin' : (roles[0]?.role ?? null);

const openDeletions = (tx: DbLike, ids: string[]) =>
  tx.deletion_requests.findMany({ where: { user_id: { in: ids }, status: 'scheduled' } });

/** Schema `AdminUser`. */
const userRow = (env: Env, row: Row, deletions: deletion_requests[]) => ({
  id: row.id,
  email: row.email,
  display_name: row.display_name,
  status: row.status,
  is_guest: row.is_guest,
  email_verified: row.email_verified_at !== null,
  role: roleOf(row),
  ...facesOf(env, row),
  deletion: deletions.filter(({ user_id }) => user_id === row.id).map(deletionView)[0] ?? null,
  last_seen_at: row.sessions[0]?.last_seen_at ?? null,
  created_at: row.created_at,
});

const ownPage = { is: { status: { not: 'deleted' } } } satisfies Prisma.CreatorsNullableScalarRelationFilter;
const GROUPS = {
  creator: { creators_creators_owner_user_idTousers: ownPage },
  member: { is_guest: false, NOT: { creators_creators_owner_user_idTousers: ownPage } },
  guest: { is_guest: true },
  team: { platform_roles_platform_roles_user_idTousers: { some: {} } },
  suspended: { status: 'suspended' },
} satisfies Record<string, Prisma.usersWhereInput>;

const taken = () => new Problem(409, 'email_taken', 'Zu dieser E-Mail-Adresse gibt es schon ein Konto');

/** Alle Konten: ansehen, anlegen, ändern, sperren, löschen und Rechte vergeben (A-12). Nur für Admins. */
export async function adminUserRoutes(app: App) {
  const { db, env, sendAccountEmail, sendDeletionEmail, sendModerationEmail } = app.ctx;
  const config = { role: 'admin' } as const;

  const load = async (tx: DbLike, id: string) => {
    const row = await tx.users.findFirst({ where: { id, status: { not: 'deleted' } }, include });
    if (!row) throw notFound();
    return row;
  };
  /** Sperrt die Zeile bis zum Ende der Transaktion. */
  const lock = async (tx: DbLike, id: string) => {
    await tx.$queryRaw`select id from users where id = ${id}::uuid for update`;
    return load(tx, id);
  };
  /** Wer zum Team gehört, verliert zuerst die Rechte. So sperrt sich auch niemand selbst aus. */
  const requireOutsider = (row: Row) => {
    if (roleOf(row)) throw new Problem(409, 'target_is_staff', 'Dieses Konto gehört zum Team der Plattform');
  };
  const log = (
    tx: DbLike,
    request: FastifyRequest,
    row: Row,
    action: string,
    details?: Prisma.InputJsonObject,
  ) =>
    audit(tx, request, {
      action,
      target_type: 'user',
      target_id: row.id,
      creator_id: creatorOf(row)?.id,
      details,
    });
  /** Die Änderung gilt schon, auch wenn die Warteschlange gerade ausfällt. */
  const tell = (request: FastifyRequest, job: AccountEmailJob) =>
    sendAccountEmail(job).catch((err) =>
      request.log.error({ err, user: job.id }, 'Nachricht zum Konto nicht eingereiht'),
    );

  /** Schema `AdminUserDetail`. */
  async function detail(request: FastifyRequest, id: string) {
    const row = await load(db, id);
    const creator = creatorOf(row);
    const [deletions, totp, passkeys, sessions, memberships, orders, locked, actions] = await Promise.all([
      openDeletions(db, [id]),
      db.mfa_factors.count({ where: { user_id: id, kind: 'totp', confirmed_at: { not: null } } }),
      db.passkeys.count({ where: { user_id: id } }),
      db.sessions.count({ where: { user_id: id, revoked_at: null, expires_at: { gt: new Date() } } }),
      db.subscriptions.count({ where: { user_id: id, status: { in: ['active', 'past_due', 'paused'] } } }),
      db.orders.count({ where: { ...paid, user_id: id } }),
      birthDateLocked(db, id),
      findActions(db, {
        where: { target_id: { in: [id, ...(creator ? [creator.id] : [])] } },
        orderBy: { id: 'desc' },
        take: 20,
      }),
    ]);
    return {
      user: userRow(env, row, deletions),
      own: requireAuth(request).userId === id,
      locale: row.locale,
      country: row.country,
      birth_date: row.birth_date?.toISOString().slice(0, 10) ?? null,
      birth_date_locked: locked,
      mfa_enabled: totp + passkeys > 0,
      sessions,
      memberships,
      orders,
      actions: await Promise.all(actions.map((action) => actionView(db, env, action))),
    };
  }

  app.get(
    '/admin/users',
    {
      config,
      schema: {
        querystring: pageQuery.extend({
          group: z.enum(['creator', 'member', 'guest', 'team', 'suspended']).optional(),
          query: z.string().trim().max(100).optional(),
        }),
      },
    },
    async (request) => {
      const { group, query, limit } = request.query;
      const contains = { contains: query, mode: 'insensitive' } as const;
      const wanted: Prisma.usersWhereInput = {
        AND: [
          { status: { not: 'deleted' } },
          group ? GROUPS[group] : {},
          query
            ? {
                OR: [
                  { email: contains },
                  { display_name: contains },
                  { creators_creators_owner_user_idTousers: { is: { name: contains } } },
                  { creators_creators_owner_user_idTousers: { is: { handle: contains } } },
                ],
              }
            : {},
        ],
      };
      const { where, ...args } = pageArgs(request.query);
      const [rows, total] = await Promise.all([
        db.users.findMany({ where: { AND: [where, wanted] }, ...args, include }),
        db.users.count({ where: wanted }),
      ]);
      const deletions = await openDeletions(
        db,
        rows.map((row) => row.id),
      );
      return { ...page(rows, limit, (row) => userRow(env, row, deletions)), total };
    },
  );

  app.get('/admin/users/:userId', { config, schema: { params } }, (request) =>
    detail(request, request.params.userId),
  );

  /** Anmelden kann sich danach nur, wer die Adresse besitzt. Damit ist sie auch bestätigt. */
  app.post(
    '/admin/users',
    {
      config,
      schema: {
        body: z.strictObject({
          email,
          display_name: display_name.optional(),
          locale: z.enum(PAGE_LOCALES),
          notify: z.boolean(),
        }),
      },
    },
    async (request, reply) => {
      const { notify, ...data } = request.body;
      const id = await db.$transaction(async (tx) => {
        const [created] = await tx.users.createManyAndReturn({
          data: { ...data, email: normalizeEmail(data.email) },
          skipDuplicates: true,
        });
        if (!created) throw taken();
        await log(tx, request, await load(tx, created.id), 'user.create');
        return created.id;
      });
      if (notify) await tell(request, { id, change: 'created' });
      return reply.code(201).send(await detail(request, id));
    },
  );

  app.patch(
    '/admin/users/:userId',
    {
      config,
      schema: {
        params,
        body: z
          .strictObject({
            email,
            display_name: display_name.nullable(),
            locale: z.enum(PAGE_LOCALES),
            birth_date: z.iso.date().nullable(),
          })
          .partial(),
      },
    },
    async (request) => {
      const { userId: id } = request.params;
      const { email: address, birth_date, ...rest } = request.body;
      const before = await db.$transaction(async (tx) => {
        const row = await lock(tx, id);
        const next = {
          ...rest,
          ...(address !== undefined && { email: normalizeEmail(address) }),
          ...(birth_date !== undefined && { birth_date: birth_date && checkBirthDate(birth_date) }),
        };
        const changed = (Object.keys(next) as (keyof typeof next)[]).filter(
          (key) => (next[key]?.valueOf() ?? null) !== (row[key]?.valueOf() ?? null),
        );
        if (!changed.length) return null;
        if (changed.includes('birth_date') && (await birthDateLocked(tx, id))) {
          throw new Problem(409, 'birth_date_locked', 'Das Geburtsdatum lässt sich nicht mehr ändern');
        }
        const moved = changed.includes('email');
        if (moved) {
          // Mit der Adresse meldet man sich an. Beim Team hinge der ganze Admin-Bereich daran.
          requireOutsider(row);
          if (await tx.users.count({ where: { email: next.email, id: { not: id } } })) throw taken();
          await tx.sessions.updateMany({
            where: { user_id: id, revoked_at: null },
            data: { revoked_at: new Date() },
          });
          if (row.email) await tx.login_tokens.deleteMany({ where: { email: row.email } });
        }
        await tx.users.update({
          where: { id },
          data: { ...next, updated_at: new Date(), ...(moved && { email_verified_at: null }) },
        });
        // Das Protokoll lässt sich nicht löschen, darum stehen darin nur die Namen der Felder.
        await log(tx, request, row, 'user.update', { fields: changed });
        return moved ? row.email : null;
      });
      if (before) await tell(request, { id, change: 'email_changed', to: before });
      return detail(request, id);
    },
  );

  /** Nimmt eine Seite, die online ist, gleich mit. Sonst verkaufte sie weiter, während sich niemand anmelden kann. */
  app.post(
    '/admin/users/:userId/suspend',
    { config, schema: { params, body: z.strictObject({ reason }) } },
    async (request) => {
      const { userId: target_id } = request.params;
      const { userId } = requireAuth(request);
      const action = await db.$transaction(async (tx) => {
        const row = await load(tx, target_id);
        const creator = creatorOf(row);
        const suspend = async (target_type: 'creator' | 'user', id: string) => {
          const input = { ...request.body, target_type, target_id: id, action: 'suspend_account' } as const;
          const taken = await takeAction(tx, env, userId, input);
          await audit(tx, request, {
            action: 'moderation.suspend_account',
            target_type,
            target_id: id,
            creator_id: creator?.id,
            details: { moderation_action_id: taken.row.id, reason: request.body.reason },
          });
          return taken.row;
        };
        if (creator?.status === 'published') await suspend('creator', creator.id);
        return suspend('user', target_id);
      });
      await notifyModeration(request, sendModerationEmail, action.id);
      return detail(request, target_id);
    },
  );

  app.post(
    '/admin/users/:userId/unsuspend',
    { config, schema: { params, body: z.strictObject({ reason, include_page: z.boolean() }) } },
    async (request) => {
      const { userId: target_id } = request.params;
      const { userId } = requireAuth(request);
      const { reason, include_page } = request.body;
      const lift = await db.$transaction(async (tx) => {
        const creator = creatorOf(await load(tx, target_id));
        const release = async (id: string) => {
          const open = await tx.moderation_actions.findFirst({
            where: { target_id: id, action: 'suspend_account', other_moderation_actions: null },
          });
          if (!open) return null;
          const done = await liftAction(tx, env, userId, open.id, reason);
          await audit(tx, request, {
            action: 'moderation.lift',
            target_type: open.target_type,
            target_id: id,
            creator_id: creator?.id,
            details: { moderation_action_id: open.id, lifted: open.action, reason },
          });
          return done.lift;
        };
        const lift = await release(target_id);
        if (!lift) throw new Problem(409, 'not_suspended', 'Dieses Konto ist nicht gesperrt');
        if (include_page && creator) await release(creator.id);
        return lift;
      });
      await notifyModeration(request, sendModerationEmail, lift.id);
      return detail(request, target_id);
    },
  );

  app.post('/admin/users/:userId/sign-out', { config, schema: { params } }, async (request) => {
    const { userId: id } = request.params;
    const { sessionId } = requireAuth(request);
    await db.$transaction(async (tx) => {
      const row = await lock(tx, id);
      const { count } = await tx.sessions.updateMany({
        where: { user_id: id, revoked_at: null, id: { not: sessionId } },
        data: { revoked_at: new Date() },
      });
      if (count) await log(tx, request, row, 'user.sign_out');
    });
    return detail(request, id);
  });

  /** Rechte im Admin-Bereich. Die eigenen ändert jemand anderes, darum bleibt immer ein Admin übrig. */
  app.put(
    '/admin/users/:userId/role',
    { config, schema: { params, body: z.strictObject({ role: z.enum(['admin', 'moderator']).nullable() }) } },
    async (request) => {
      const { userId: id } = request.params;
      const { userId } = requireAuth(request);
      const { role } = request.body;
      if (id === userId) throw new Problem(409, 'own_account', 'Die eigenen Rechte ändert jemand anderes');
      const granted = await db.$transaction(async (tx) => {
        // Nehmen sich zwei Admins im selben Moment die Rechte, gilt nur das Erste.
        await tx.$queryRaw`select 1 from platform_roles where role = 'admin' order by user_id for update`;
        if (!(await tx.platform_roles.count({ where: { user_id: userId, role: 'admin' } }))) {
          throw new Problem(403, 'role_required', 'Dafür fehlt dir die Berechtigung');
        }
        const row = await lock(tx, id);
        const before = roleOf(row);
        if (before === role) return false;
        // Ein Tippfehler in der Adresse gäbe die Rechte sonst einer fremden Person.
        if (role && (row.status !== 'active' || row.is_guest || !row.email_verified_at)) {
          throw new Problem(409, 'account_not_ready', 'Diese Person muss sich zuerst einmal anmelden');
        }
        if (role && (await openDeletions(tx, [id])).length) {
          throw new Problem(409, 'deletion_scheduled', 'Dieses Konto wird gelöscht');
        }
        await tx.platform_roles.deleteMany({ where: { user_id: id } });
        if (role) await tx.platform_roles.create({ data: { user_id: id, role, granted_by: userId } });
        await log(tx, request, row, role ? 'role.grant' : 'role.revoke', { role, previous: before });
        return role !== null;
      });
      if (granted) await tell(request, { id, change: 'role' });
      return detail(request, id);
    },
  );

  /**
   * Plant die Löschung. Ausgeführt wird sie nachts, bis dahin lässt sie sich zurücknehmen. Eigene Mitgliedschaften und
   * den Tarif kündigt der Worker; bezahlte Zeit anderer und offenes Geld halten sie auf wie bei jeder Löschung (F-7).
   */
  app.post(
    '/admin/users/:userId/deletion',
    { config, schema: { params, body: z.strictObject({ reason, when: z.enum(['now', 'later']) }) } },
    async (request) => {
      const { userId: id } = request.params;
      const { reason, when } = request.body;
      const planned = await db.$transaction(async (tx) => {
        const row = await lock(tx, id);
        requireOutsider(row);
        const until = await pageNeededUntil(tx, id);
        const execute_at = new Date(
          Math.max(Date.now() + (when === 'later' ? DELETE_AFTER : 0), until ? until.getTime() + DAY : 0),
        );
        const [open] = await openDeletions(tx, [id]);
        if (open?.by_staff) throw new Problem(409, 'deletion_scheduled', 'Die Löschung ist schon geplant');
        const data = { execute_at, by_staff: true };
        // Hat die Person selbst schon darum gebeten, gilt ab jetzt dieser Termin.
        const planned = open
          ? await tx.deletion_requests.update({ where: { id: open.id }, data })
          : await tx.deletion_requests.create({ data: { user_id: id, ...data } });
        await log(tx, request, row, 'user.delete', { reason });
        return planned;
      });
      await sendDeletionEmail({ id: planned.id }).catch((err) =>
        request.log.error({ err, deletion: planned.id }, 'Nachricht über die Löschung nicht eingereiht'),
      );
      return detail(request, id);
    },
  );

  app.delete('/admin/users/:userId/deletion', { config, schema: { params } }, async (request) => {
    const { userId: id } = request.params;
    await db.$transaction(async (tx) => {
      const row = await lock(tx, id);
      const { count } = await tx.deletion_requests.updateMany({
        where: { user_id: id, status: 'scheduled' },
        data: { status: 'canceled' },
      });
      if (!count) throw invalidField('userId', 'not_found', 'Hier ist keine Löschung geplant');
      await log(tx, request, row, 'user.keep');
    });
    return detail(request, id);
  });
}
