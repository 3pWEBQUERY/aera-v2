import { createHash, createHmac, createVerify, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Platform } from './channels';
import { createSeal, deriveKey } from './sealing';

/*
 * Anbindung von Twitch, YouTube und Kick (SA-1 bis SA-5). Quellen: dev.twitch.tv/docs/eventsub, docs.kick.com und
 * developers.google.com/youtube/v3/live, Stand Dezember 2026.
 */

export const channelEnv = {
  TWITCH_CLIENT_ID: z.string().optional(),
  TWITCH_CLIENT_SECRET: z.string().optional(),
  YOUTUBE_CLIENT_ID: z.string().optional(),
  YOUTUBE_CLIENT_SECRET: z.string().optional(),
  KICK_CLIENT_ID: z.string().optional(),
  KICK_CLIENT_SECRET: z.string().optional(),
};
type ChannelEnv = Partial<Record<keyof typeof channelEnv, string>> & { WEB_ORIGIN: string };
type Fetch = typeof fetch;

/** Der Creator hat uns den Zugang entzogen, oder das Token gilt aus einem anderen Grund nicht mehr. */
export class AccessLost extends Error {}
/** Für diesen Kanal hat YouTube Livestreams nicht freigeschaltet, er kann also nicht live sein. */
export class LiveNotEnabled extends Error {}

export interface Tokens {
  access: string;
  refresh: string | null;
  expiresAt: Date | null;
  scopes: string[];
}
export interface Channel {
  external_id: string;
  /** Name in der Adresse des Kanals. */
  login: string;
  title: string;
}
export interface Live {
  title: string | null;
  video_id: string | null;
  started_at: Date;
}
/** Eine Meldung der Plattform, auf das gekürzt, was wir brauchen. So steht sie auch in der Datenbank. */
export const channelNotice = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('live'), title: z.string().nullable(), started_at: z.string() }),
  z.object({ kind: z.literal('offline') }),
  z.object({
    kind: z.literal('alert'),
    event: z.enum(['channel_follow', 'channel_sub', 'channel_gift', 'channel_cheer']),
    /** Leer, wenn die Person ungenannt bleiben will. */
    name: z.string(),
    user_id: z.string().nullable(),
    /** Monate, verschenkte Abos oder Bits und Kicks. */
    count: z.number().int(),
    message: z.string().nullable(),
  }),
  z.object({ kind: z.literal('chat'), message_id: z.string() }),
  z.object({ kind: z.literal('revoked') }),
]);
export type ChannelNotice = z.infer<typeof channelNotice>;

/** Eine eingegangene Meldung nach geprüfter Signatur. */
export interface Incoming {
  id: string;
  type: string;
  /** Kanal, um den es geht. */
  external_id: string;
  notice: ChannelNotice;
  /** Text aus dem Chat. Er wird nur mit dem Befehl verglichen und nie gespeichert. */
  chat?: { text: string };
}
export type Webhook = { challenge: string } | { event: Incoming | null };

export interface PlatformClient {
  authorizeUrl(input: { state: string; verifier: string; chat: boolean }): string;
  exchange(input: { code: string; verifier: string }): Promise<Tokens>;
  refresh(token: string): Promise<Tokens>;
  revoke(tokens: { access: string | null; refresh: string | null }): Promise<void>;
  /** Kanäle der angemeldeten Person. */
  channels(access: string): Promise<Channel[]>;
  hasScopes(scopes: string[], chat: boolean): boolean;
  seal(subject: string, token: string): Uint8Array<ArrayBuffer>;
  open(subject: string, value: Uint8Array): string | null;
}
/** Twitch und Kick melden sich selbst und kennen einen Chat. */
export interface ReportingClient extends PlatformClient {
  /** Welche der Kanäle gerade senden. */
  live(ids: string[]): Promise<Map<string, Live>>;
  /** Legt fehlende Abonnements für Meldungen an und entfernt überzählige. */
  subscribe(id: string, chat: boolean): Promise<void>;
  unsubscribe(id: string): Promise<void>;
  /** Prüft die Signatur. Ergibt null, wenn sie nicht stimmt. */
  receive(headers: Record<string, unknown>, body: Buffer): Promise<Webhook | null>;
  say(access: string, id: string, text: string, replyTo: string): Promise<void>;
}
export interface YouTubeClient extends PlatformClient {
  live(access: string): Promise<Live | null>;
}
export interface Channels {
  twitch?: ReportingClient;
  kick?: ReportingClient;
  youtube?: YouTubeClient;
}

/** So alt darf eine Meldung höchstens sein, damit sich eine abgefangene nicht später nochmals schicken lässt. */
const TOLERANCE_MS = 10 * 60_000;
const TIMEOUT_MS = 10_000;
const NAME_MAX = 60;
const MESSAGE_MAX = 500;

const same = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};
const challengeOf = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');
const isFresh = (time: string) => Math.abs(Date.now() - Date.parse(time)) < TOLERANCE_MS;
const cut = (text: string | null | undefined, max: number) => (text ?? '').replaceAll('\0', '').slice(0, max);
const scopeList = z
  .union([z.array(z.string()), z.string()])
  .default([])
  .transform((v) => (typeof v === 'string' ? v.split(/[\s,]+/).filter(Boolean) : v));
const tokenAnswer = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  expires_in: z.coerce.number().optional(),
  scope: scopeList,
});

const alert = (
  event: Extract<ChannelNotice, { kind: 'alert' }>['event'],
  user: { id?: string | number | null; name?: string | null } | null,
  count = 1,
  message?: string | null,
): ChannelNotice => ({
  kind: 'alert',
  event,
  name: cut(user?.name, NAME_MAX),
  user_id: user?.id ? String(user.id) : null,
  count,
  message: cut(message, MESSAGE_MAX) || null,
});

const googleError = z.object({
  error: z.object({ errors: z.array(z.object({ reason: z.string().regex(/^\w{1,60}$/) })) }),
});

function request(fetcher: Fetch) {
  async function send(url: string, init: RequestInit = {}) {
    const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.ok) return response;
    // Der Text der Antwort kann ein Token wiederholen, darum nur Adresse, Status und das Kennwort von Google.
    const { data } = googleError.safeParse(await response.json().catch(() => null));
    const reason = data?.error.errors[0]?.reason;
    const message = `${new URL(url).host}${new URL(url).pathname} ergab ${response.status}${reason ? ` (${reason})` : ''}`;
    if (reason === 'liveStreamingNotEnabled') throw new LiveNotEnabled(message);
    throw response.status === 401
      ? new AccessLost(message)
      : Object.assign(new Error(message), { status: response.status });
  }
  return {
    fetcher,
    send,
    json: async <T extends z.ZodType>(schema: T, url: string, init?: RequestInit): Promise<z.infer<T>> =>
      schema.parse(await (await send(url, init)).json()),
  };
}
type Request = ReturnType<typeof request>;
const body = (value: object) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(value),
});

/** Was bei allen dreien gleich ist: Anmeldung nach OAuth 2 und verschlüsselte Tokens. */
function oauth(
  { fetcher }: Request,
  config: {
    platform: Platform;
    id: string;
    secret: string;
    redirect: string;
    authorize: string;
    token: string;
    scopes: (chat: boolean) => string[];
    extra?: Record<string, string>;
  },
) {
  const { id: client_id, secret: client_secret, redirect: redirect_uri } = config;
  const askToken = async (fields: Record<string, string>): Promise<Tokens> => {
    const response = await fetcher(config.token, {
      method: 'POST',
      body: new URLSearchParams({ client_id, client_secret, ...fields }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      const message = `${new URL(config.token).host} gab kein Token heraus (${response.status})`;
      // Alles andere, etwa ein falsches Client-Secret, liegt nicht am Creator.
      throw /invalid_grant|invalid refresh token/i.test(await response.text())
        ? new AccessLost(message)
        : new Error(message);
    }
    const answer = tokenAnswer.parse(await response.json());
    return {
      access: answer.access_token,
      refresh: answer.refresh_token ?? null,
      expiresAt: answer.expires_in ? new Date(Date.now() + answer.expires_in * 1000) : null,
      scopes: answer.scope,
    };
  };
  return {
    askToken,
    authorizeUrl: ({ state, verifier, chat }: { state: string; verifier: string; chat: boolean }) =>
      `${config.authorize}?${new URLSearchParams({
        response_type: 'code',
        client_id,
        redirect_uri,
        scope: config.scopes(chat).join(' '),
        state,
        code_challenge: challengeOf(verifier),
        code_challenge_method: 'S256',
        ...config.extra,
      })}`,
    exchange: ({ code, verifier }: { code: string; verifier: string }) =>
      askToken({ grant_type: 'authorization_code', code, redirect_uri, code_verifier: verifier }),
    async refresh(refresh_token: string) {
      const next = await askToken({ grant_type: 'refresh_token', refresh_token });
      return { ...next, refresh: next.refresh ?? refresh_token };
    },
    hasScopes: (scopes: string[], chat: boolean) => config.scopes(chat).every((s) => scopes.includes(s)),
    ...createSeal(deriveKey(client_secret, `${config.platform}-token`)),
  };
}

/** Token der Anwendung selbst, bis kurz vor Ablauf im Speicher. */
function appToken(ask: (fields: Record<string, string>) => Promise<Tokens>) {
  let known: Tokens | undefined;
  async function use<T>(action: (access: string) => Promise<T>): Promise<T> {
    if (!known || (known.expiresAt && known.expiresAt.getTime() < Date.now() + 60_000))
      known = await ask({ grant_type: 'client_credentials' });
    const { access } = known;
    try {
      return await action(access);
    } catch (err) {
      if (!(err instanceof AccessLost)) throw err;
      // Es liegt an unserem Token, nicht am Zugang des Creators. Beim nächsten Mal gibt es ein neues.
      known = undefined;
      throw new Error(err.message, { cause: err });
    }
  }
  return use;
}

// ------------------------------------------------------------------ Twitch

const HELIX = 'https://api.twitch.tv/helix';
const TWITCH_BASE = ['moderator:read:followers', 'channel:read:subscriptions', 'bits:read'];
const TWITCH_CHAT = ['user:read:chat', 'user:write:chat', 'user:bot', 'channel:bot'];
/** Art und Fassung der Meldungen. */
const TWITCH_TYPES: Record<string, string> = {
  'stream.online': '1',
  'stream.offline': '1',
  'channel.follow': '2',
  'channel.subscribe': '1',
  'channel.subscription.gift': '1',
  'channel.subscription.message': '1',
  'channel.cheer': '1',
};
const twitchBody = z.object({
  challenge: z.string().optional(),
  subscription: z.object({
    type: z.string(),
    condition: z.record(z.string(), z.unknown()),
  }),
  event: z
    .object({
      started_at: z.string().optional(),
      user_id: z.string().nullish(),
      user_name: z.string().nullish(),
      is_gift: z.boolean().optional(),
      is_anonymous: z.boolean().optional(),
      total: z.number().optional(),
      cumulative_months: z.number().nullish(),
      bits: z.number().optional(),
      message_id: z.string().optional(),
      message: z.union([z.string(), z.object({ text: z.string().nullish() })]).nullish(),
    })
    .optional(),
});

function twitch(http: Request, id: string, secret: string, origin: string): ReportingClient {
  const auth = oauth(http, {
    platform: 'twitch',
    id,
    secret,
    redirect: `${origin}/v1/integrations/twitch/callback`,
    authorize: 'https://id.twitch.tv/oauth2/authorize',
    token: 'https://id.twitch.tv/oauth2/token',
    scopes: (chat) => [...TWITCH_BASE, ...(chat ? TWITCH_CHAT : [])],
    // Sonst nimmt Twitch ohne Nachfrage immer das zuletzt benutzte Konto.
    extra: { force_verify: 'true' },
  });
  const app = appToken(auth.askToken);
  const hookSecret = deriveKey(secret, 'twitch-eventsub').toString('hex');
  const callback = `${origin}/webhooks/twitch`;
  const as = (access: string, init: RequestInit = {}) => ({
    ...init,
    headers: { ...init.headers, authorization: `Bearer ${access}`, 'client-id': id },
  });

  async function subscriptions(channel: string) {
    const list = z.object({
      data: z.array(
        z.object({
          id: z.string(),
          type: z.string(),
          status: z.string(),
          transport: z.object({ callback: z.string().optional() }),
        }),
      ),
    });
    const { data } = await app((access) =>
      http.json(list, `${HELIX}/eventsub/subscriptions?user_id=${channel}`, as(access)),
    );
    return data.filter((s) => s.transport.callback === callback);
  }
  const drop = (subscription: string) =>
    app((access) =>
      http.send(`${HELIX}/eventsub/subscriptions?id=${subscription}`, as(access, { method: 'DELETE' })),
    ).catch((err) => {
      if (err.status !== 404) throw err;
    });

  function read(type: string, event: z.infer<typeof twitchBody>['event'] = {}): ChannelNotice | null {
    const user = event.is_anonymous ? null : { id: event.user_id, name: event.user_name };
    const text = typeof event.message === 'string' ? event.message : event.message?.text;
    switch (type) {
      case 'stream.online':
        return { kind: 'live', title: null, started_at: event.started_at ?? new Date().toISOString() };
      case 'stream.offline':
        return { kind: 'offline' };
      case 'channel.follow':
        return alert('channel_follow', user);
      case 'channel.subscribe':
        // Verschenkte Abos meldet Twitch zusätzlich gesammelt.
        return event.is_gift ? null : alert('channel_sub', user);
      case 'channel.subscription.message':
        return alert('channel_sub', user, event.cumulative_months ?? 1, text);
      case 'channel.subscription.gift':
        return alert('channel_gift', user, event.total ?? 1);
      case 'channel.cheer':
        return alert('channel_cheer', user, event.bits ?? 1, text);
      case 'channel.chat.message':
        return event.message_id ? { kind: 'chat', message_id: event.message_id } : null;
      default:
        return null;
    }
  }

  return {
    ...auth,
    async revoke({ access }) {
      if (!access) return;
      await http
        .send('https://id.twitch.tv/oauth2/revoke', {
          method: 'POST',
          body: new URLSearchParams({ client_id: id, token: access }),
        })
        .catch((err) => {
          // 400 heisst: Das Token gilt schon nicht mehr.
          if (err.status !== 400) throw err;
        });
    },
    async channels(access) {
      const users = z.object({
        data: z.array(z.object({ id: z.string(), login: z.string(), display_name: z.string() })),
      });
      const { data } = await http.json(users, `${HELIX}/users`, as(access));
      return data.map((u) => ({ external_id: u.id, login: u.login, title: u.display_name }));
    },
    async live(ids) {
      const streams = z.object({
        data: z.array(z.object({ user_id: z.string(), title: z.string(), started_at: z.string() })),
      });
      const query = ids.map((channel) => `user_id=${channel}`).join('&');
      const { data } = await app((access) =>
        http.json(streams, `${HELIX}/streams?first=100&${query}`, as(access)),
      );
      return new Map(
        data.map((s) => [
          s.user_id,
          { title: s.title || null, video_id: null, started_at: new Date(s.started_at) },
        ]),
      );
    },
    async subscribe(channel, chat) {
      const wanted: Record<string, string> = {
        ...TWITCH_TYPES,
        ...(chat && { 'channel.chat.message': '1' }),
      };
      const good = new Set<string>();
      for (const { id: subscription, type, status } of await subscriptions(channel)) {
        const alive = ['enabled', 'webhook_callback_verification_pending'].includes(status);
        if (alive && wanted[type] && !good.has(type)) good.add(type);
        else await drop(subscription);
      }
      for (const [type, version] of Object.entries(wanted)) {
        if (good.has(type)) continue;
        const condition = {
          broadcaster_user_id: channel,
          ...(type === 'channel.follow' && { moderator_user_id: channel }),
          ...(type === 'channel.chat.message' && { user_id: channel }),
        };
        const transport = { method: 'webhook', callback, secret: hookSecret };
        await app((access) =>
          http.send(
            `${HELIX}/eventsub/subscriptions`,
            as(access, body({ type, version, condition, transport })),
          ),
        ).catch((err) => {
          if (err.status === 403) throw new AccessLost(err.message);
          // 409 heisst: gibt es schon.
          if (err.status !== 409) throw err;
        });
      }
    },
    async unsubscribe(channel) {
      for (const { id: subscription } of await subscriptions(channel)) await drop(subscription);
    },
    async receive(headers, raw) {
      const header = (name: string) => String(headers[`twitch-eventsub-message-${name}`] ?? '');
      const [message, time] = [header('id'), header('timestamp')];
      const expected = createHmac('sha256', hookSecret).update(`${message}${time}`).update(raw).digest('hex');
      if (!message || !isFresh(time) || !same(header('signature'), `sha256=${expected}`)) return null;
      const parsed = twitchBody.parse(JSON.parse(raw.toString()));
      const kind = header('type');
      if (kind === 'webhook_callback_verification') return { challenge: parsed.challenge ?? '' };
      const { type, condition } = parsed.subscription;
      const notice: ChannelNotice | null =
        kind === 'revocation' ? { kind: 'revoked' } : read(type, parsed.event);
      const text = typeof parsed.event?.message === 'object' ? parsed.event.message?.text : undefined;
      return {
        event: notice && {
          id: message,
          type: kind === 'revocation' ? 'revocation' : type,
          external_id: String(condition.broadcaster_user_id),
          notice,
          ...(notice.kind === 'chat' && { chat: { text: text ?? '' } }),
        },
      };
    },
    async say(access, channel, message, reply_parent_message_id) {
      await http.send(
        `${HELIX}/chat/messages`,
        as(access, body({ broadcaster_id: channel, sender_id: channel, message, reply_parent_message_id })),
      );
    },
  };
}

// ------------------------------------------------------------------ Kick

const KICK_ID = 'https://id.kick.com';
const KICK = 'https://api.kick.com/public/v1';
const KICK_TYPES = [
  'livestream.status.updated',
  'channel.followed',
  'channel.subscription.new',
  'channel.subscription.renewal',
  'channel.subscription.gifts',
  'kicks.gifted',
];
const kickUser = z.object({
  user_id: z.number().nullish(),
  username: z.string().nullish(),
  is_anonymous: z.boolean().optional(),
});
const kickBody = z.object({
  broadcaster: kickUser,
  is_live: z.boolean().optional(),
  title: z.string().nullish(),
  started_at: z.string().nullish(),
  follower: kickUser.optional(),
  subscriber: kickUser.optional(),
  duration: z.number().optional(),
  gifter: kickUser.nullish(),
  giftees: z.array(z.unknown()).optional(),
  sender: kickUser.optional(),
  gift: z.object({ amount: z.number(), message: z.string().nullish() }).optional(),
  message_id: z.string().optional(),
  content: z.string().optional(),
});

function kick(http: Request, id: string, secret: string, origin: string): ReportingClient {
  const auth = oauth(http, {
    platform: 'kick',
    id,
    secret,
    redirect: `${origin}/v1/integrations/kick/callback`,
    authorize: `${KICK_ID}/oauth/authorize`,
    token: `${KICK_ID}/oauth/token`,
    scopes: (chat) => ['user:read', 'channel:read', 'events:subscribe', ...(chat ? ['chat:write'] : [])],
  });
  const app = appToken(auth.askToken);
  const as = (access: string, init: RequestInit = {}) => ({
    ...init,
    headers: { ...init.headers, authorization: `Bearer ${access}` },
  });
  const subscriptions = async (channel: string) => {
    const list = z.object({ data: z.array(z.object({ id: z.string(), event: z.string() })).nullable() });
    const url = `${KICK}/events/subscriptions?broadcaster_user_id=${channel}`;
    return (await app((access) => http.json(list, url, as(access)))).data ?? [];
  };
  const drop = async (ids: string[]) => {
    if (!ids.length) return;
    const query = ids.map((s) => `id=${encodeURIComponent(s)}`).join('&');
    await app((access) =>
      http.send(`${KICK}/events/subscriptions?${query}`, as(access, { method: 'DELETE' })),
    );
  };

  let publicKey: string | undefined;
  async function loadKey() {
    const answer = z.object({ data: z.object({ public_key: z.string() }) });
    return (publicKey = (await http.json(answer, `${KICK}/public-key`)).data.public_key);
  }
  let loadedAt = 0;
  async function isSigned(text: string, raw: Buffer, signature: string) {
    const check = (key: string) =>
      createVerify('RSA-SHA256').update(text).update(raw).verify(key, signature, 'base64');
    if (publicKey && check(publicKey)) return true;
    // Kick kann den Schlüssel wechseln. Gefälschte Meldungen sollen ihn aber nicht ständig neu laden.
    if (Date.now() - loadedAt < 60_000) return false;
    loadedAt = Date.now();
    return check(await loadKey());
  }

  function read(type: string, event: z.infer<typeof kickBody>): ChannelNotice | null {
    const who = (user: z.infer<typeof kickUser> | null | undefined) =>
      !user || user.is_anonymous ? null : { id: user.user_id, name: user.username };
    switch (type) {
      case 'livestream.status.updated':
        return event.is_live
          ? {
              kind: 'live',
              title: cut(event.title, MESSAGE_MAX) || null,
              started_at: event.started_at ?? new Date().toISOString(),
            }
          : { kind: 'offline' };
      case 'channel.followed':
        return alert('channel_follow', who(event.follower));
      case 'channel.subscription.new':
      case 'channel.subscription.renewal':
        return alert('channel_sub', who(event.subscriber), event.duration || 1);
      case 'channel.subscription.gifts':
        return alert('channel_gift', who(event.gifter), event.giftees?.length || 1);
      case 'kicks.gifted':
        return alert('channel_cheer', who(event.sender), event.gift?.amount ?? 1, event.gift?.message);
      case 'chat.message.sent':
        return event.message_id ? { kind: 'chat', message_id: event.message_id } : null;
      default:
        return null;
    }
  }

  return {
    ...auth,
    async revoke({ access, refresh }) {
      for (const [hint, token] of [
        ['refresh_token', refresh],
        ['access_token', access],
      ] as const) {
        if (!token) continue;
        const query = new URLSearchParams({ token, token_type_hint: hint });
        await http
          .send(`${KICK_ID}/oauth/revoke`, {
            method: 'POST',
            headers: { authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}` },
            body: query,
          })
          .catch((err) => {
            if (err.status !== 400) throw err;
          });
      }
    },
    async channels(access) {
      const users = z.object({ data: z.array(z.object({ user_id: z.number(), name: z.string() })) });
      const slugs = z.object({
        data: z.array(z.object({ broadcaster_user_id: z.number(), slug: z.string() })),
      });
      const [{ data: people }, { data: channels }] = await Promise.all([
        http.json(users, `${KICK}/users`, as(access)),
        http.json(slugs, `${KICK}/channels`, as(access)),
      ]);
      return channels.map((c) => ({
        external_id: String(c.broadcaster_user_id),
        login: c.slug,
        title: people.find((p) => p.user_id === c.broadcaster_user_id)?.name ?? c.slug,
      }));
    },
    async live(ids) {
      const streams = z.object({
        data: z
          .array(
            z.object({
              title: z.string().nullish(),
              started_at: z.string(),
              broadcaster_user: z.object({ id: z.number() }),
            }),
          )
          .nullable(),
      });
      const query = ids.map((channel) => `user_id=${channel}`).join('&');
      const { data } = await app((access) =>
        http.json(streams, `${KICK}/users/livestreams?${query}`, as(access)),
      );
      return new Map(
        (data ?? []).map((s) => [
          String(s.broadcaster_user.id),
          { title: s.title || null, video_id: null, started_at: new Date(s.started_at) },
        ]),
      );
    },
    async subscribe(channel, chat) {
      const wanted = [...KICK_TYPES, ...(chat ? ['chat.message.sent'] : [])];
      const known = await subscriptions(channel);
      await drop(known.filter((s) => !wanted.includes(s.event)).map((s) => s.id));
      const missing = wanted.filter((name) => !known.some((s) => s.event === name));
      if (!missing.length) return;
      await app((access) =>
        http.send(
          `${KICK}/events/subscriptions`,
          as(
            access,
            body({
              broadcaster_user_id: Number(channel),
              method: 'webhook',
              events: missing.map((name) => ({ name, version: 1 })),
            }),
          ),
        ),
      );
    },
    unsubscribe: async (channel) => drop((await subscriptions(channel)).map((s) => s.id)),
    async receive(headers, raw) {
      const header = (name: string) => String(headers[`kick-event-${name}`] ?? '');
      const [message, time] = [header('message-id'), header('message-timestamp')];
      if (!message || !isFresh(time)) return null;
      if (!(await isSigned(`${message}.${time}.`, raw, header('signature')))) return null;
      const type = header('type');
      const parsed = kickBody.parse(JSON.parse(raw.toString()));
      const notice = read(type, parsed);
      return {
        event: notice && {
          id: message,
          type,
          external_id: String(parsed.broadcaster.user_id),
          notice,
          ...(notice.kind === 'chat' && { chat: { text: parsed.content ?? '' } }),
        },
      };
    },
    async say(access, channel, content, reply_to_message_id) {
      await http.send(
        `${KICK}/chat`,
        as(
          access,
          body({ broadcaster_user_id: Number(channel), content, type: 'user', reply_to_message_id }),
        ),
      );
    },
  };
}

// ------------------------------------------------------------------ YouTube

const GOOGLE = 'https://www.googleapis.com/youtube/v3';
const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

function youtube(http: Request, id: string, secret: string, origin: string): YouTubeClient {
  const auth = oauth(http, {
    platform: 'youtube',
    id,
    secret,
    redirect: `${origin}/v1/integrations/youtube/callback`,
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    scopes: () => [YOUTUBE_SCOPE],
    // Nur so gibt Google auch beim zweiten Verknüpfen ein Token zum Erneuern heraus.
    extra: { access_type: 'offline', prompt: 'consent select_account' },
  });
  const as = (access: string) => ({ headers: { authorization: `Bearer ${access}` } });
  return {
    ...auth,
    async revoke({ access, refresh }) {
      const token = refresh ?? access;
      if (!token) return;
      await http
        .send('https://oauth2.googleapis.com/revoke', {
          method: 'POST',
          body: new URLSearchParams({ token }),
        })
        .catch((err) => {
          if (err.status !== 400) throw err;
        });
    },
    async channels(access) {
      const list = z.object({
        items: z
          .array(
            z.object({
              id: z.string(),
              snippet: z.object({ title: z.string(), customUrl: z.string().optional() }),
            }),
          )
          .default([]),
      });
      const { items } = await http.json(list, `${GOOGLE}/channels?part=snippet&mine=true`, as(access));
      return items.map((c) => ({
        external_id: c.id,
        login: c.snippet.customUrl ?? c.id,
        title: c.snippet.title,
      }));
    },
    async live(access) {
      const list = z.object({
        items: z
          .array(
            z.object({
              id: z.string(),
              snippet: z.object({ title: z.string(), actualStartTime: z.string().optional() }),
              status: z.object({ privacyStatus: z.string() }),
            }),
          )
          .default([]),
      });
      const { items } = await http.json(
        list,
        `${GOOGLE}/liveBroadcasts?part=snippet,status&broadcastStatus=active&broadcastType=all&maxResults=10`,
        as(access),
      );
      // Nicht gelistete und private Streams bleiben unter sich.
      const stream = items.find((item) => item.status.privacyStatus === 'public');
      return stream
        ? {
            title: stream.snippet.title || null,
            video_id: stream.id,
            started_at: new Date(stream.snippet.actualStartTime ?? Date.now()),
          }
        : null;
    },
  };
}

/** Eine Plattform ohne vollständige Zugangsdaten fehlt und wird im Studio nicht angeboten. */
export function createChannels(env: ChannelEnv, fetcher: Fetch = fetch): Channels {
  const http = request(fetcher);
  const make = <T>(
    build: (http: Request, id: string, secret: string, origin: string) => T,
    id?: string,
    secret?: string,
  ) => (id && secret ? build(http, id, secret, env.WEB_ORIGIN) : undefined);
  return {
    twitch: make(twitch, env.TWITCH_CLIENT_ID, env.TWITCH_CLIENT_SECRET),
    kick: make(kick, env.KICK_CLIENT_ID, env.KICK_CLIENT_SECRET),
    youtube: make(youtube, env.YOUTUBE_CLIENT_ID, env.YOUTUBE_CLIENT_SECRET),
  };
}
