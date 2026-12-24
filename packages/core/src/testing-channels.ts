import { createHmac, createSign, generateKeyPairSync, randomUUID } from 'node:crypto';
import { deriveKey } from './sealing';

/** Nachbildung von Twitch, YouTube und Kick für Tests: beantwortet Anfragen und unterschreibt Meldungen. */
export function createFakePlatforms({ twitchSecret = 'twitch-geheim' } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const state = {
    /** Angemeldeter Kanal je Plattform; null heisst: Die Person hat keinen. */
    channel: { twitch: 'mira', kick: 'mira', youtube: 'mira' } as Record<string, string | null>,
    /** Rechte, die Google zurückgibt. */
    youtubeScope: 'https://www.googleapis.com/auth/youtube.readonly',
    twitchScopes: null as string[] | null,
    /** Laufende Streams: Kennung und Titel. */
    live: {} as Record<string, string>,
    /** YouTube hat Livestreams für den Kanal nicht freigeschaltet. */
    youtubeLiveOff: false,
    subscriptions: [] as { platform: string; id: string; type: string }[],
    said: [] as { platform: string; text: string; token: string }[],
    revoked: [] as string[],
    /** Entzogene Rechte: Kein Token gilt mehr. */
    withdrawn: false,
    refreshes: 0,
    requests: [] as string[],
    /** Hält jede Antwort zurück, bis dieses Versprechen erfüllt ist. */
    stalled: null as Promise<void> | null,
  };
  const ids: Record<string, string> = { mira: '100', zweite: '200' };
  const idOf = (name: string | null) => ids[name ?? ''] ?? '1';
  const json = (value: unknown, status = 200) => Response.json(value, { status });
  let scopes: string[] = [];
  let count = 0;

  const token = (form: URLSearchParams, platform: string) => {
    const grant = form.get('grant_type');
    if (grant === 'client_credentials') return json({ access_token: `app-${platform}`, expires_in: 5000 });
    if (state.withdrawn) return json({ error: 'invalid_grant', message: 'Invalid refresh token' }, 400);
    if (grant === 'refresh_token') state.refreshes++;
    const answer = { access_token: `zugang-${++count}`, refresh_token: `neu-${count}`, expires_in: 3600 };
    if (platform === 'twitch') return json({ ...answer, scope: state.twitchScopes ?? scopes });
    return json({ ...answer, scope: platform === 'youtube' ? state.youtubeScope : scopes.join(' ') });
  };

  const fetcher = async (input: Parameters<typeof fetch>[0], init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const at = url.host + url.pathname;
    state.requests.push(`${method} ${at}`);
    await state.stalled;
    const auth = new Headers(init.headers).get('authorization')?.replace('Bearer ', '') ?? '';
    const form = init.body instanceof URLSearchParams ? init.body : new URLSearchParams();
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    if (at === 'id.twitch.tv/oauth2/token') return token(form, 'twitch');
    if (at === 'id.kick.com/oauth/token') return token(form, 'kick');
    if (at === 'oauth2.googleapis.com/token') return token(form, 'youtube');
    if (at.endsWith('/revoke')) {
      state.revoked.push(form.get('token')!);
      return json({});
    }
    if (at === 'api.kick.com/public/v1/public-key')
      return json({ data: { public_key: publicKey.export({ type: 'spki', format: 'pem' }) } });
    if (state.withdrawn && auth.startsWith('zugang-')) return json({}, 401);

    const streams = () =>
      url.searchParams.getAll('user_id').flatMap((id) => {
        const title = state.live[id];
        return title === undefined ? [] : [{ id, title, started_at: new Date().toISOString() }];
      });
    const own = (platform: string) => state.channel[platform] ?? null;
    const subscribe = (platform: string, type: string) =>
      state.subscriptions.push({ platform, id: randomUUID(), type });
    const drop = () => {
      const gone = url.searchParams.getAll('id');
      state.subscriptions = state.subscriptions.filter((s) => !gone.includes(s.id));
      return new Response(null, { status: 204 });
    };
    switch (`${method} ${at}`) {
      case 'GET api.twitch.tv/helix/users': {
        const login = own('twitch');
        return json({ data: login ? [{ id: idOf(login), login, display_name: login.toUpperCase() }] : [] });
      }
      case 'GET api.twitch.tv/helix/streams':
        return json({ data: streams().map(({ id, ...s }) => ({ user_id: id, ...s })) });
      case 'GET api.twitch.tv/helix/eventsub/subscriptions':
        return json({
          data: state.subscriptions
            .filter((s) => s.platform === 'twitch')
            .map((s) => ({
              ...s,
              status: 'enabled',
              transport: { callback: 'https://aera.example/webhooks/twitch' },
            })),
        });
      case 'POST api.twitch.tv/helix/eventsub/subscriptions':
        subscribe('twitch', body.type);
        return json({}, 202);
      case 'POST api.twitch.tv/helix/chat/messages':
        state.said.push({ platform: 'twitch', text: body.message, token: auth });
        return json({ data: [] });
      case 'GET api.kick.com/public/v1/users':
        return json({ data: [{ user_id: Number(idOf(own('kick'))), name: 'MIRA' }] });
      case 'GET api.kick.com/public/v1/channels': {
        const slug = own('kick');
        return json({ data: slug ? [{ broadcaster_user_id: Number(idOf(slug)), slug }] : [] });
      }
      case 'GET api.kick.com/public/v1/users/livestreams':
        return json({
          data: streams().map(({ id, ...s }) => ({ ...s, broadcaster_user: { id: Number(id) } })),
        });
      case 'GET api.kick.com/public/v1/events/subscriptions':
        return json({
          data: state.subscriptions
            .filter((s) => s.platform === 'kick')
            .map((s) => ({ id: s.id, event: s.type })),
        });
      case 'POST api.kick.com/public/v1/events/subscriptions':
        body.events.forEach((e: { name: string }) => subscribe('kick', e.name));
        return json({ data: [] });
      case 'POST api.kick.com/public/v1/chat':
        state.said.push({ platform: 'kick', text: body.content, token: auth });
        return json({ data: {} });
      case 'DELETE api.twitch.tv/helix/eventsub/subscriptions':
      case 'DELETE api.kick.com/public/v1/events/subscriptions':
        return drop();
      case 'GET www.googleapis.com/youtube/v3/channels': {
        const name = own('youtube');
        return json({
          items: name ? [{ id: `UC${name}`, snippet: { title: 'Mira', customUrl: `@${name}` } }] : [],
        });
      }
      case 'GET www.googleapis.com/youtube/v3/liveBroadcasts': {
        if (state.youtubeLiveOff)
          return json({ error: { code: 403, errors: [{ reason: 'liveStreamingNotEnabled' }] } }, 403);
        const title = state.live.youtube;
        const stream = { id: 'abcdefghijk', snippet: { title }, status: { privacyStatus: 'public' } };
        return json({ items: title ? [stream] : [] });
      }
      default:
        throw new Error(`Die Nachbildung kennt ${method} ${at} nicht`);
    }
  };

  /** Eine Meldung, wie Twitch sie schickt. */
  function twitchHook(
    type: string,
    event: object,
    { id = randomUUID(), kind = 'notification', at = new Date(), extra = {} } = {},
  ) {
    const condition = { broadcaster_user_id: '100' };
    const payload = JSON.stringify({ subscription: { type, condition, status: 'enabled' }, event, ...extra });
    const time = at.toISOString();
    const key = deriveKey(twitchSecret, 'twitch-eventsub').toString('hex');
    const signature = createHmac('sha256', key)
      .update(id + time + payload)
      .digest('hex');
    return {
      payload,
      headers: {
        'content-type': 'application/json',
        'twitch-eventsub-message-id': id,
        'twitch-eventsub-message-timestamp': time,
        'twitch-eventsub-message-type': kind,
        'twitch-eventsub-message-signature': `sha256=${signature}`,
      },
    };
  }
  /** Eine Meldung, wie Kick sie schickt. */
  function kickHook(type: string, event: object, { id = randomUUID() } = {}) {
    const payload = JSON.stringify({ broadcaster: { user_id: 100, username: 'mira' }, ...event });
    const time = new Date().toISOString();
    const signature = createSign('RSA-SHA256').update(`${id}.${time}.${payload}`).sign(privateKey, 'base64');
    return {
      payload,
      headers: {
        'content-type': 'application/json',
        'kick-event-message-id': id,
        'kick-event-message-timestamp': time,
        'kick-event-type': type,
        'kick-event-version': '1',
        'kick-event-signature': signature,
      },
    };
  }
  return {
    state,
    fetch: fetcher as typeof fetch,
    twitchHook,
    kickHook,
    /** Was die Person auf der Seite der Plattform bestätigt hat. */
    grant: (authorizeUrl: string) => {
      scopes = new URL(authorizeUrl).searchParams.get('scope')!.split(' ');
    },
  };
}
