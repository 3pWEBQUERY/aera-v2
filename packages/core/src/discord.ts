import { z } from 'zod';

/*
 * Rollen bei Discord nach Stufe (C-5). Quellen: docs.discord.com/developers, Seiten «OAuth2» und «Guild», Stand
 * Dezember 2026. Der Bot braucht keine «Privileged Intents»: Er fragt nie nach allen Mitgliedern eines Servers.
 */

export const discordEnv = {
  DISCORD_CLIENT_ID: z.string().optional(),
  DISCORD_CLIENT_SECRET: z.string().optional(),
  DISCORD_BOT_TOKEN: z.string().optional(),
  /** Nur für Tests: Adresse einer Nachbildung. */
  DISCORD_URL: z.url().optional(),
};
type DiscordEnv = Partial<Record<keyof typeof discordEnv, string>> & { WEB_ORIGIN: string };
type Fetch = typeof fetch;

/** Rollen vergeben (1 << 28) und Personen auf den Server lassen (1 << 0). */
const PERMISSIONS = String((1 << 28) | 1);
const TIMEOUT_MS = 10_000;
const NAME_MAX = 100;

/** Woran es bei Discord lag. `server`: Der Bot ist nicht mehr dort. `later`: Discord bremst uns. */
export type DiscordProblem =
  'server' | 'member' | 'role' | 'forbidden' | 'banned' | 'full' | 'later' | 'token' | 'other';
export class DiscordError extends Error {
  constructor(
    readonly problem: DiscordProblem,
    message: string,
  ) {
    super(message);
  }
}
/** Fehlernummern aus «Opcodes and Status Codes». */
const PROBLEMS: Record<number, DiscordProblem> = {
  10004: 'server',
  10007: 'member',
  10011: 'role',
  10013: 'member',
  30001: 'full',
  40007: 'banned',
  50001: 'server',
  50013: 'forbidden',
  50025: 'token',
};

export interface DiscordRole {
  id: string;
  name: string;
  /** Darf unser Bot sie vergeben? Sie muss unter seiner eigenen stehen. */
  assignable: boolean;
}

const cut = (text: string) => text.replaceAll('\0', '').slice(0, NAME_MAX);
const guild = z.object({ id: z.string(), name: z.string().transform(cut) });
const roles = z.array(
  z.object({ id: z.string(), name: z.string().transform(cut), position: z.number(), managed: z.boolean() }),
);

/** Ohne alle drei Werte gibt es keine Anbindung, und das Studio bietet sie nicht an. */
export function createDiscord(env: DiscordEnv, fetcher: Fetch = fetch) {
  const { DISCORD_CLIENT_ID: id, DISCORD_CLIENT_SECRET: secret, DISCORD_BOT_TOKEN: bot, WEB_ORIGIN } = env;
  if (!id || !secret || !bot) return null;
  const base = env.DISCORD_URL ?? 'https://discord.com';
  const redirect_uri = `${WEB_ORIGIN}/v1/discord/callback`;
  const agent = `DiscordBot (${WEB_ORIGIN}, 1.0)`;

  async function send(method: string, path: string, headers: Record<string, string>, body?: string) {
    const response = await fetcher(`${base}${path}`, {
      method,
      body,
      headers: { 'user-agent': agent, ...headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return response;
    const answer = (await response.json().catch(() => ({}))) as { code?: unknown };
    const problem =
      response.status === 429
        ? 'later'
        : response.status === 401
          ? 'token'
          : (PROBLEMS[Number(answer.code)] ?? (response.status === 403 ? 'forbidden' : 'other'));
    // Der Text der Antwort kann ein Token wiederholen, darum nur Pfad, Status und Nummer.
    throw new DiscordError(problem, `Discord: ${method} ${path} ergab ${response.status} (${answer.code})`);
  }
  const asBot = (method: string, path: string, body?: object, reason?: string) =>
    send(
      method,
      `/api/v10${path}`,
      {
        authorization: `Bot ${bot}`,
        ...(body && { 'content-type': 'application/json' }),
        ...(reason && { 'x-audit-log-reason': encodeURIComponent(reason) }),
      },
      body && JSON.stringify(body),
    );
  const form = (path: string, fields: Record<string, string>) =>
    send(
      'POST',
      `/api/oauth2/${path}`,
      { 'content-type': 'application/x-www-form-urlencoded' },
      String(new URLSearchParams({ client_id: id, client_secret: secret, ...fields })),
    );
  const exchange = async (code: string) =>
    (await form('token', { grant_type: 'authorization_code', code, redirect_uri })).json();
  const authorizeUrl = (fields: Record<string, string>) =>
    `${base}/oauth2/authorize?${new URLSearchParams({ client_id: id, response_type: 'code', redirect_uri, ...fields })}`;

  let self: string | undefined;
  const REASON = 'Mitgliedschaft';

  return {
    /**
     * Führt den Creator zur Wahl seines Servers. Einen Code sagt Discord nur zu, wenn neben `bot` noch ein Recht
     * verlangt wird. `identify` ist das kleinste, wir nutzen es nicht.
     */
    serverUrl: (state: string) => authorizeUrl({ scope: 'identify bot', permissions: PERMISSIONS, state }),
    /** Führt den Fan zur Anmeldung. Danach dürfen wir ihn auf den Server lassen. */
    memberUrl: (state: string) => authorizeUrl({ scope: 'identify guilds.join', state }),

    /** Der Server steht in der Antwort auf den Code. Der Adresse der Rückkehr allein wäre nicht zu trauen. */
    async server(code: string) {
      const answer = z.object({ guild, access_token: z.string() }).parse(await exchange(code));
      return { ...answer.guild, access: answer.access_token };
    },
    async member(code: string) {
      const { access_token } = z.object({ access_token: z.string() }).parse(await exchange(code));
      const me = await send('GET', '/api/v10/users/@me', { authorization: `Bearer ${access_token}` });
      const { id: user, username } = z
        .object({ id: z.string(), username: z.string() })
        .parse(await me.json());
      return { id: user, name: cut(username), access: access_token };
    },
    /** Danach kann niemand mehr etwas mit dem Token anfangen. */
    async revoke(token: string) {
      await form('token/revoke', { token });
    },

    async roles(server: string): Promise<DiscordRole[]> {
      self ??= z.object({ id: z.string() }).parse(await (await asBot('GET', '/users/@me')).json()).id;
      const [all, own] = await Promise.all([
        asBot('GET', `/guilds/${server}/roles`).then(async (r) => roles.parse(await r.json())),
        asBot('GET', `/guilds/${server}/members/${self}`).then(async (r) =>
          z.object({ roles: z.array(z.string()) }).parse(await r.json()),
        ),
      ]);
      const top = Math.max(0, ...all.filter((role) => own.roles.includes(role.id)).map((r) => r.position));
      return (
        all
          // Die Rolle für alle trägt die Kennung des Servers. Verwaltete gehören Bots und Boostern.
          .filter((role) => role.id !== server && !role.managed)
          .sort((a, b) => b.position - a.position)
          .map((role) => ({ id: role.id, name: role.name, assignable: role.position < top }))
      );
    },
    /** Lässt die Person auf den Server. Ist sie schon dort, ändert sich nichts. */
    async join(server: string, user: string, access_token: string) {
      await asBot('PUT', `/guilds/${server}/members/${user}`, { access_token });
    },
    async addRole(server: string, user: string, role: string) {
      await asBot('PUT', `/guilds/${server}/members/${user}/roles/${role}`, undefined, REASON);
    },
    async removeRole(server: string, user: string, role: string) {
      await asBot('DELETE', `/guilds/${server}/members/${user}/roles/${role}`, undefined, REASON);
    },
    async leave(server: string) {
      await asBot('DELETE', `/users/@me/guilds/${server}`);
    },
  };
}
export type Discord = NonNullable<ReturnType<typeof createDiscord>>;
