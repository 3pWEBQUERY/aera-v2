import { DiscordError } from '@aera/core/discord';
import { createToken } from '@aera/core/tokens';
import {
  addDiscordMember,
  disconnectServer,
  releaseServer,
  rolesFor,
  syncDiscord,
  unlinkDiscord,
} from '@aera/db/discord';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { creatorImages, editing, findPublicCreator, isOwner } from '../lib/creators';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { safeEqual } from '../lib/secrets';
import { requireAuth, requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const STATE_SECONDS = 10 * 60;
const COOKIE = 'discord_state';
const COOKIE_PATH = '/v1/discord';

/** Wer unterwegs ist: ein Creator, der seinen Server verbindet, oder ein Fan, der auf einen will. */
interface Pending {
  user_id: string;
  creator_id: string;
  fan: boolean;
}

/** Rollen bei Discord nach Stufe (C-5). */
export async function discordRoutes(app: App) {
  const { db, redis, env, discord } = app.ctx;
  const stateKey = (state: string) => `discord-state:${state}`;
  const back = (reply: FastifyReply, fan: boolean, query: Record<string, string>) =>
    reply.redirect(
      `${env.WEB_ORIGIN}${fan ? '/mitgliedschaften' : '/studio/discord'}?${new URLSearchParams(query)}`,
      302,
    );

  async function start(reply: FastifyReply, pending: Pending) {
    if (!discord) throw notFound();
    const state = createToken();
    await redis.set(stateKey(state), JSON.stringify(pending), 'EX', STATE_SECONDS);
    reply.setCookie(COOKIE, state, {
      path: COOKIE_PATH,
      httpOnly: true,
      secure: env.WEB_ORIGIN.startsWith('https://'),
      sameSite: 'lax',
      maxAge: STATE_SECONDS,
    });
    return reply.redirect(pending.fan ? discord.memberUrl(state) : discord.serverUrl(state), 302);
  }

  // ───────────────────────────── Studio ─────────────────────────────

  async function studioView(creator_id: string, log: FastifyRequest['log']) {
    const server = await db.discord_servers.findUnique({
      where: { creator_id },
      include: {
        discord_role_mappings: { orderBy: { tier_id: 'asc' } },
        _count: { select: { discord_members: { where: { user_id: { not: null } } } } },
      },
    });
    if (!server) return { available: discord !== null, server: null };
    let status = server.status;
    let roles: { id: string; name: string; assignable: boolean }[] | null = null;
    if (discord && status === 'active') {
      try {
        roles = await discord.roles(server.guild_id);
      } catch (err) {
        if (err instanceof DiscordError && err.problem === 'server') {
          status = 'disconnected';
          await disconnectServer(db, creator_id);
        } else log.warn({ err }, 'Rollen bei Discord');
      }
    }
    return {
      available: discord !== null,
      server: {
        name: server.name,
        status,
        /** Leer, wenn Discord gerade nicht antwortet. */
        roles,
        mappings: server.discord_role_mappings.map(({ tier_id, role_id, role_name, failed_at }) => ({
          tier_id,
          role_id,
          role_name,
          failed: failed_at !== null,
        })),
        member_count: server._count.discord_members,
      },
    };
  }

  app.get('/discord', { config: { access: 'user' } }, async (request) =>
    studioView(requireCreator(request).creatorId, request.log),
  );

  app.get('/discord/start', { config: { access: 'user', perMinute: 20 } }, async (request, reply) => {
    const { creatorId, userId } = requireCreator(request);
    return start(reply, { user_id: userId, creator_id: creatorId, fan: false });
  });

  app.put(
    '/discord/roles',
    {
      config: { access: 'user' },
      schema: {
        body: z.strictObject({
          items: z
            .array(z.strictObject({ tier_id: z.uuid(), role_id: z.string().regex(/^\d{5,25}$/) }))
            .max(100),
        }),
      },
    },
    async (request) => {
      const { creatorId: creator_id } = requireCreator(request);
      const { items } = request.body;
      await rateLimit(redis, `discord-roles:${creator_id}`, 30, 600);
      if (new Set(items.map((item) => item.tier_id)).size !== items.length)
        throw invalidField('items', 'duplicate', 'Jede Stufe geht nur einmal');
      const [server, tiers] = await Promise.all([
        db.discord_servers.findFirst({ where: { creator_id, status: 'active' } }),
        db.tiers.count({ where: { creator_id, id: { in: items.map((item) => item.tier_id) } } }),
      ]);
      if (tiers !== items.length) throw invalidField('items', 'not_found', 'Diese Stufe gibt es nicht');
      if (!discord || !server) throw notFound();
      let roles;
      try {
        roles = await discord.roles(server.guild_id);
      } catch (err) {
        request.log.warn({ err }, 'Rollen bei Discord');
        throw new Problem(502, 'platform_unavailable', 'Discord antwortet nicht');
      }
      const data = items.map(({ tier_id, role_id }) => {
        const role = roles.find((r) => r.id === role_id);
        if (!role) throw invalidField('items', 'not_found', 'Diese Rolle gibt es nicht');
        if (!role.assignable)
          throw new Problem(422, 'role_too_high', 'Diese Rolle steht über jener von Ovateo');
        return { creator_id, tier_id, role_id, role_name: role.name };
      });
      await editing(request, async (tx) => {
        await tx.discord_role_mappings.deleteMany({ where: { creator_id } });
        await tx.discord_role_mappings.createMany({ data });
        await tx.discord_members.updateMany({ where: { creator_id }, data: { retry_at: null } });
      });
      return studioView(creator_id, request.log);
    },
  );

  app.delete('/discord', { config: { access: 'user' } }, async (request, reply) => {
    const { creatorId: creator_id } = requireCreator(request);
    const server = await db.discord_servers.findUnique({ where: { creator_id } });
    if (server) {
      await releaseServer(discord, server.guild_id, (err) => request.log.warn({ err }, 'Discord verlassen'));
      await db.discord_servers.deleteMany({ where: { creator_id } });
    }
    return reply.code(204).send();
  });

  // ───────────────────────────── Fans ─────────────────────────────

  /** Server, auf die eine laufende Stufe führt. */
  app.get('/me/discord', { config: { access: 'user' } }, async (request) => {
    const { userId } = requireAuth(request);
    const [account, rows] = await Promise.all([
      db.discord_accounts.findUnique({ where: { user_id: userId } }),
      db.$queryRaw<{ creator_id: string; name: string; joined: boolean }[]>`
        select s.creator_id, s.name, exists (
          select 1 from discord_members m where m.creator_id = s.creator_id and m.user_id = ${userId}::uuid) as joined
        from discord_servers s join creators c on c.id = s.creator_id and c.status = 'published'
        where s.status = 'active' and exists (
          select 1 from discord_role_mappings r join entitlements e on e.resource_type = 'tier' and e.resource_id = r.tier_id
          where r.creator_id = s.creator_id and e.user_id = ${userId}::uuid and e.revoked_at is null
            and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()))
        order by c.name, c.id`,
    ]);
    const creators = await db.creators.findMany({ where: { id: { in: rows.map((r) => r.creator_id) } } });
    return {
      account: account && { name: account.name },
      items: discord
        ? await Promise.all(
            rows.map(async ({ creator_id, name, joined }) => {
              const creator = creators.find((c) => c.id === creator_id)!;
              const { avatar } = await creatorImages(db, env, creator);
              return {
                creator: { handle: creator.handle, name: creator.name, avatar },
                server: name,
                joined,
              };
            }),
          )
        : [],
    };
  });

  app.get(
    '/discord/join/:handle',
    {
      config: { access: 'user', perMinute: 20 },
      schema: { params: z.object({ handle: z.string().max(60) }) },
    },
    async (request, reply) => {
      const { userId } = requireAuth(request);
      const creator = await findPublicCreator(db, request.params.handle);
      if (!(await rolesFor(db, creator.id, userId)).length) throw notFound();
      return start(reply, { user_id: userId, creator_id: creator.id, fan: true });
    },
  );

  app.delete('/me/discord', { config: { access: 'user' } }, async (request, reply) => {
    await db.$transaction((tx) => unlinkDiscord(tx, requireAuth(request).userId));
    return reply.code(204).send();
  });

  // ───────────────────────────── Rückkehr von Discord ─────────────────────────────

  app.get(
    '/discord/callback',
    {
      config: { perMinute: 20 },
      schema: {
        querystring: z.object({
          state: z.string().max(200).optional(),
          code: z.string().max(4000).optional(),
          error: z.string().max(200).optional(),
        }),
      },
    },
    async (request, reply) => {
      const { state, code, error } = request.query;
      const cookie = request.cookies[COOKIE];
      reply.clearCookie(COOKIE, { path: COOKIE_PATH });
      const stored = state && cookie && safeEqual(cookie, state) && (await redis.getdel(stateKey(state)));
      const pending: Pending | null = stored ? JSON.parse(stored) : null;
      const fan = pending ? pending.fan : !request.auth?.creatorId;
      const fail = (reason: string) => back(reply, fan, { discord: reason });
      if (!pending || request.auth?.userId !== pending.user_id) return fail('abgelaufen');
      if (!code) return fail(error === 'access_denied' ? 'abgebrochen' : 'anbieter');
      if (!discord) throw notFound();
      return pending.fan ? join(request, reply, pending, code) : connect(request, reply, pending, code);
    },
  );

  async function connect(
    request: FastifyRequest,
    reply: FastifyReply,
    { creator_id }: Pending,
    code: string,
  ) {
    const fail = (reason: string) => back(reply, false, { discord: reason });
    if (!isOwner(request.auth, creator_id)) return fail('abgelaufen');
    let guild;
    try {
      guild = await discord!.server(code);
    } catch (err) {
      request.log.warn({ err }, 'Verbinden mit Discord');
      return fail('anbieter');
    }
    const { id: guild_id, name, access } = guild;
    // Das Konto des Creators brauchen wir nicht.
    await discord!.revoke(access).catch((err) => request.log.warn({ err }, 'Token bei Discord'));
    const before = await db.$transaction(async (tx) => {
      // Reiht gleichzeitige Verbindungen derselben Seite auf.
      await tx.$queryRaw`select id from creators where id = ${creator_id}::uuid for update`;
      const taken = await tx.discord_servers.findUnique({ where: { guild_id } });
      if (taken && taken.creator_id !== creator_id) return 'vergeben' as const;
      const own = await tx.discord_servers.findUnique({ where: { creator_id } });
      // Auf einem anderen Server stimmen weder Rollen noch Mitglieder.
      if (own && own.guild_id !== guild_id) await tx.discord_servers.delete({ where: { creator_id } });
      await tx.discord_servers.upsert({
        where: { creator_id },
        create: { creator_id, guild_id, name },
        update: { name, status: 'active', updated_at: new Date() },
      });
      return own;
    });
    // Auf dem Server der anderen Seite bleibt der Bot, darum hier kein Rückzug.
    if (before === 'vergeben') return fail(before);
    if (before && before.guild_id !== guild_id)
      await releaseServer(discord, before.guild_id, (err) => request.log.warn({ err }, 'Discord verlassen'));
    return back(reply, false, { discord: 'verbunden' });
  }

  async function join(request: FastifyRequest, reply: FastifyReply, pending: Pending, code: string) {
    const { creator_id, user_id } = pending;
    const fail = (reason: string) => back(reply, true, { discord: reason });
    const server = await db.discord_servers.findFirst({ where: { creator_id, status: 'active' } });
    // Die Mitgliedschaft kann unterwegs geendet haben.
    if (!server || !(await rolesFor(db, creator_id, user_id)).length) return fail('kein_zugang');
    let person;
    try {
      person = await discord!.member(code);
    } catch (err) {
      request.log.warn({ err }, 'Anmeldung bei Discord');
      return fail('anbieter');
    }
    const { id: discord_user_id, name, access } = person;
    try {
      const linked = await link(user_id, discord_user_id, name);
      if (!linked) return fail('konto_vergeben');
      await discord!.join(server.guild_id, discord_user_id, access);
    } catch (err) {
      if (!(err instanceof DiscordError)) throw err;
      request.log.warn({ err }, 'Beitritt bei Discord');
      if (err.problem === 'server') await disconnectServer(db, creator_id);
      return fail({ banned: 'gesperrt', full: 'zu_viele' }[err.problem as string] ?? 'beitritt');
    } finally {
      await discord!.revoke(access).catch((err) => request.log.warn({ err }, 'Token bei Discord'));
    }
    await addDiscordMember(db, { creator_id, user_id, discord_user_id });
    // Was jetzt nicht geht, holt der Worker nach.
    await syncDiscord(db, discord, (err) => request.log.warn({ err }, 'Rollen bei Discord'), {
      creator_id,
      user_id,
    }).catch((err) => request.log.error({ err }, 'Rollen bei Discord'));
    return back(reply, true, { discord: 'beigetreten' });
  }

  /** Merkt sich das Konto bei Discord. Ergibt false, wenn es schon zu jemand anderem gehört. */
  async function link(user_id: string, discord_user_id: string, name: string) {
    try {
      return await db.$transaction(async (tx) => {
        const taken = await tx.discord_accounts.findUnique({ where: { discord_user_id } });
        if (taken && taken.user_id !== user_id) return false;
        const known = await tx.discord_accounts.findUnique({ where: { user_id } });
        // Mit einem anderen Konto: Das bisherige verliert seine Rollen.
        if (known && known.discord_user_id !== discord_user_id) await unlinkDiscord(tx, user_id);
        await tx.discord_accounts.upsert({
          where: { user_id },
          create: { user_id, discord_user_id, name },
          update: { name },
        });
        return true;
      });
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') return false;
      throw err;
    }
  }
}
