import {
  CHANNELS_MAX,
  channelUrl,
  CHAT_COMMAND,
  CHAT_DEFAULTS,
  CHAT_TEXT_MAX,
  hasChat,
  hasLink,
  PLATFORMS,
  type Platform,
} from '@aera/core/channels';
import { localeOf } from '@aera/core/alerts';
import { AccessLost, LiveNotEnabled, type Channel, type Tokens } from '@aera/core/integrations';
import { createToken } from '@aera/core/tokens';
import type { integration_accounts } from '@aera/db';
import { chatUrl, checkLive, releaseChannel, sealedTokens } from '@aera/db/channels';
import type { FastifyReply } from 'fastify';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { liveView } from '../lib/channels';
import { editing, isOwner } from '../lib/creators';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { safeEqual } from '../lib/secrets';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const STATE_SECONDS = 10 * 60;
const RELEASE_WAIT_MS = 2000;
const COOKIE = 'channel_state';
const COOKIE_PATH = '/v1/integrations';
const STUDIO = '/studio/kanaele';

const platformParams = z.object({ platform: z.enum(PLATFORMS) });
const params = z.object({ integrationId: z.uuid() });
const chatBody = z.strictObject({
  enabled: z.boolean(),
  command: z.string().trim().regex(CHAT_COMMAND),
  text: z
    .string()
    .transform((v) => v.replace(/\p{Cc}/gu, ' ').trim())
    .pipe(z.string().min(1).max(CHAT_TEXT_MAX)),
});
interface Pending {
  platform: Platform;
  creator_id: string;
  verifier: string;
  chat: boolean;
}

/** Kanäle bei Twitch, YouTube und Kick verknüpfen (SA-1) und einstellen (SA-2, SA-4, SA-5). */
export async function integrationRoutes(app: App) {
  const { db, redis, env, channels } = app.ctx;
  const stateKey = (state: string) => `channel-state:${state}`;

  const view = (account: integration_accounts, handle: string) => {
    const platform = account.platform as Platform;
    return {
      id: account.id,
      platform,
      title: account.title,
      url: channelUrl(platform, account.login, account.external_id),
      status: account.status,
      show_live: account.show_live,
      notify_fans: account.notify_fans,
      chat: hasChat(platform)
        ? {
            enabled: account.chat_enabled,
            command: account.chat_command,
            text: account.chat_text,
            url: chatUrl(env.WEB_ORIGIN, { handle }, platform),
            /** Fehlt das Recht, führt das Einschalten zuerst nochmals zur Plattform. */
            allowed: channels[platform]?.hasScopes(account.scopes, true) ?? false,
          }
        : null,
      live: account.live_started_at ? liveView(account) : null,
      checked_at: account.live_checked_at,
      created_at: account.created_at,
    };
  };
  const find = async (creator_id: string, id: string) => {
    const account = await db.integration_accounts.findFirst({
      where: { id, creator_id },
      include: { creators: { select: { handle: true } } },
    });
    if (!account) throw notFound();
    return account;
  };

  app.get('/integrations', { config: { access: 'user' } }, async (request) => {
    const accounts = await db.integration_accounts.findMany({
      where: { creator_id: requireCreator(request).creatorId },
      include: { creators: { select: { handle: true } } },
      orderBy: { id: 'asc' },
    });
    return {
      platforms: PLATFORMS.filter((platform) => channels[platform]),
      items: accounts.map((account) => view(account, account.creators.handle)),
    };
  });

  /** Führt zur Plattform. Das Recht für den Chat verlangen wir erst, wenn jemand den Befehl einschaltet. */
  app.get(
    '/integrations/:platform/start',
    {
      config: { access: 'user', perMinute: 20 },
      schema: { params: platformParams, querystring: z.object({ chat: z.literal('1').optional() }) },
    },
    async (request, reply) => {
      const { creatorId } = requireCreator(request);
      const { platform } = request.params;
      const client = channels[platform];
      if (!client) throw notFound();
      const state = createToken();
      const pending: Pending = {
        platform,
        creator_id: creatorId,
        verifier: createToken(),
        chat: hasChat(platform) && request.query.chat === '1',
      };
      await redis.set(stateKey(state), JSON.stringify(pending), 'EX', STATE_SECONDS);
      reply.setCookie(COOKIE, state, {
        path: COOKIE_PATH,
        httpOnly: true,
        secure: env.WEB_ORIGIN.startsWith('https://'),
        sameSite: 'lax',
        maxAge: STATE_SECONDS,
      });
      return reply.redirect(client.authorizeUrl({ ...pending, state }), 302);
    },
  );

  app.get(
    '/integrations/:platform/callback',
    {
      config: { perMinute: 20 },
      schema: {
        params: platformParams,
        querystring: z.object({
          state: z.string().max(200).optional(),
          code: z.string().max(4000).optional(),
          error: z.string().max(200).optional(),
        }),
      },
    },
    async (request, reply) => {
      const { platform } = request.params;
      const { state, code, error } = request.query;
      const fail = (reason: string) => back(reply, { fehler: reason, plattform: platform });
      const cookie = request.cookies[COOKIE];
      reply.clearCookie(COOKIE, { path: COOKIE_PATH });
      if (!state || !cookie || !safeEqual(cookie, state)) return fail('abgelaufen');
      const stored = await redis.getdel(stateKey(state));
      const pending: Pending | null = stored && JSON.parse(stored);
      if (pending?.platform !== platform || !isOwner(request.auth, pending.creator_id))
        return fail('abgelaufen');
      if (!code) return fail(error === 'access_denied' ? 'abgebrochen' : 'anbieter');

      const client = channels[platform];
      if (!client) throw notFound();
      const { creator_id, verifier } = pending;
      let tokens: Tokens;
      let own: Channel[];
      try {
        tokens = await client.exchange({ code, verifier });
        // Bei Google lässt sich ein Recht einzeln abwählen.
        if (!client.hasScopes(tokens.scopes, pending.chat)) {
          await client.revoke(tokens).catch(() => {});
          return fail('rechte');
        }
        own = await client.channels(tokens.access);
      } catch (err) {
        request.log.warn({ err, platform }, 'Verknüpfen ist gescheitert');
        return fail('anbieter');
      }
      const [channel] = own;
      if (!channel) {
        await client.revoke(tokens).catch(() => {});
        return fail('kein_kanal');
      }

      const { external_id } = channel;
      const result = await db.$transaction(async (tx) => {
        // Reiht gleichzeitige Verknüpfungen auf, damit die Höchstzahl stimmt.
        await tx.$queryRaw`select id from creators where id = ${creator_id}::uuid for update`;
        const known = await tx.integration_accounts.findUnique({
          where: { platform_external_id: { platform, external_id } },
        });
        if (known && known.creator_id !== creator_id) return 'vergeben';
        if (!known && (await tx.integration_accounts.count({ where: { creator_id } })) >= CHANNELS_MAX)
          return 'zu_viele';
        const { locale } = await tx.creators.findUniqueOrThrow({ where: { id: creator_id } });
        const start = CHAT_DEFAULTS[localeOf(locale)];
        const data = {
          login: channel.login,
          title: channel.title,
          scopes: tokens.scopes,
          status: 'active',
          chat_enabled:
            hasChat(platform) &&
            client.hasScopes(tokens.scopes, true) &&
            (pending.chat || Boolean(known?.chat_enabled)),
          synced_at: null,
          live_checked_at: null,
          updated_at: new Date(),
          ...sealedTokens(client, { platform, external_id }, tokens),
        };
        return tx.integration_accounts.upsert({
          where: { platform_external_id: { platform, external_id } },
          create: {
            ...data,
            creator_id,
            platform,
            external_id,
            chat_command: start.command,
            chat_text: start.text,
          },
          update: data,
        });
      });
      if (typeof result === 'string') {
        // Beim Kanal einer anderen Seite bliebe sonst deren Zugang auf der Strecke, darum hier kein Widerruf.
        return fail(result);
      }
      await app.ctx.syncChannel({ id: result.id });
      return back(reply, { verknuepft: result.id });
    },
  );
  const back = (reply: FastifyReply, query: Record<string, string>) =>
    reply.redirect(`${env.WEB_ORIGIN}${STUDIO}?${new URLSearchParams(query)}`, 302);

  app.patch(
    '/integrations/:integrationId',
    {
      config: { access: 'user' },
      schema: {
        params,
        body: z.strictObject({
          show_live: z.boolean().optional(),
          notify_fans: z.boolean().optional(),
          chat: chatBody.optional(),
        }),
      },
    },
    async (request) => {
      const { chat, ...switches } = request.body;
      const id = request.params.integrationId;
      const [before, account] = await editing(request, async (tx, creator) => {
        const known = await tx.integration_accounts.findFirst({ where: { id, creator_id: creator.id } });
        if (!known) throw notFound();
        const platform = known.platform as Platform;
        if (chat && !hasChat(platform))
          throw invalidField('chat', 'not_supported', 'Hier gibt es keinen Chat');
        if (chat && hasLink(chat.text))
          throw invalidField('chat.text', 'has_link', 'Den Link zur Seite ergänzen wir selbst');
        if (chat?.enabled && !channels[platform]?.hasScopes(known.scopes, true))
          throw new Problem(409, 'chat_not_allowed', 'Dafür fehlt das Recht auf den Chat');
        const next = await tx.integration_accounts.update({
          where: { id },
          data: {
            ...switches,
            ...(chat && { chat_enabled: chat.enabled, chat_command: chat.command, chat_text: chat.text }),
            updated_at: new Date(),
          },
          include: { creators: { select: { handle: true } } },
        });
        return [known, next] as const;
      });
      // Den Chat hören wir nur mit, solange der Befehl eingeschaltet ist.
      if (before.chat_enabled !== account.chat_enabled) await app.ctx.syncChannel({ id });
      return view(account, account.creators.handle);
    },
  );

  /** «Jetzt prüfen», vor allem für YouTube, das den Beginn eines Streams nicht selbst meldet. */
  app.post(
    '/integrations/:integrationId/check',
    { config: { access: 'user' }, schema: { params } },
    async (request) => {
      const { creatorId } = requireCreator(request);
      const account = await find(creatorId, request.params.integrationId);
      await rateLimit(redis, `channel-check:${creatorId}`, 10, 600);
      if (account.status === 'active' && channels[account.platform as Platform]) {
        try {
          await checkLive(db, channels, account);
        } catch (err) {
          if (err instanceof LiveNotEnabled)
            throw new Problem(409, 'live_not_enabled', 'YouTube hat Livestreams nicht freigeschaltet');
          request.log.warn({ err }, 'Kanal liess sich nicht prüfen');
          // Ein entzogener Zugang steht jetzt als «getrennt» in der Antwort.
          if (!(err instanceof AccessLost))
            throw new Problem(502, 'platform_unavailable', 'Die Plattform antwortet nicht');
        }
      }
      const fresh = await find(creatorId, account.id);
      return view(fresh, fresh.creators.handle);
    },
  );

  app.delete(
    '/integrations/:integrationId',
    { config: { access: 'user' }, schema: { params } },
    async (request, reply) => {
      const account = await find(requireCreator(request).creatorId, request.params.integrationId);
      await db.integration_accounts.deleteMany({ where: { id: account.id } });
      const released = releaseChannel(channels, account, (err) =>
        request.log.warn({ err }, 'Kanal abmelden'),
      );
      // Eine langsame Plattform hält das Trennen nicht auf. Das Abmelden läuft dann im Hintergrund zu Ende.
      await Promise.race([released, sleep(RELEASE_WAIT_MS, undefined, { ref: false })]);
      return reply.code(204).send();
    },
  );
}
