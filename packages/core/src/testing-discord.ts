import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';

/** Nachbildung von Discord für Tests: Server, Rollen, Mitglieder und die Anmeldung. */
export function createFakeDiscord() {
  const state = {
    /** Rolle unseres Bots steht auf Platz 5. */
    roles: [
      { id: '10001', name: 'Moderation', position: 9, managed: false },
      { id: '10002', name: 'Ovateo', position: 5, managed: true },
      { id: '10003', name: 'Gold', position: 3, managed: false },
      { id: '10004', name: 'Silber', position: 2, managed: false },
      { id: '90001', name: '@everyone', position: 0, managed: false },
    ],
    server: { id: '90001', name: 'Miras Runde' },
    person: { id: '70001', username: 'lea' },
    /** Mitglieder und ihre Rollen. */
    members: {} as Record<string, string[]>,
    /** Unser Bot ist hinausgeworfen. */
    kicked: false,
    /** Antwortet auf alles, was Rollen oder Beitritt betrifft, mit dieser Nummer. */
    refuse: null as { status: number; code: number } | null,
    revoked: [] as string[],
    left: [] as string[],
    requests: [] as string[],
  };
  const json = (value: unknown, status = 200) => Response.json(value, { status });
  const nothing = () => new Response(null, { status: 204 });
  const no = (status: number, code: number) => json({ code, message: 'nein' }, status);

  /** Server aus Tests im Browser. */
  const own = new Set<string>();
  const answer = async (input: Parameters<typeof fetch>[0], init: RequestInit = {}): Promise<Response> => {
    const { pathname } = new URL(String(input));
    const method = init.method ?? 'GET';
    state.requests.push(`${method} ${pathname}`);
    const auth = new Headers(init.headers).get('authorization') ?? '';
    if (pathname === '/api/oauth2/token') {
      // Im Browser laufen Tests nebeneinander: Jede Zustimmung meint dort einen eigenen Server oder ein eigenes Konto.
      const code = /^n(\d+)$/.exec(new URLSearchParams(String(init.body)).get('code') ?? '')?.[1];
      if (code) own.add(code);
      return json({
        access_token: code ?? 'zugang',
        token_type: 'Bearer',
        scope: '',
        guild: code ? { ...state.server, id: code } : state.server,
      });
    }
    if (pathname === '/api/oauth2/token/revoke') {
      state.revoked.push(new URLSearchParams(String(init.body)).get('token')!);
      return json({});
    }
    const path = pathname.replace('/api/v10', '');
    if (path === '/users/@me')
      return json(
        auth.startsWith('Bot ')
          ? { id: '1', username: 'Ovateo' }
          : /\d/.test(auth)
            ? { ...state.person, id: auth.slice('Bearer '.length) }
            : state.person,
      );
    const [, , guild, , user, , role] = path.split('/');
    if (method === 'DELETE' && path.startsWith('/users/@me/guilds/')) {
      state.left.push(path.split('/').at(-1)!);
      return nothing();
    }
    if (state.kicked || (guild !== state.server.id && !own.has(guild!))) return no(403, 50001);
    if (path.endsWith('/roles')) return json(state.roles);
    if (method === 'GET') return json({ roles: ['10002'] });
    if (state.refuse) return no(state.refuse.status, state.refuse.code);
    if (!role) {
      const known = state.members[user!];
      state.members[user!] ??= [];
      return known ? nothing() : json({}, 201);
    }
    const member = state.members[user!];
    if (!member) return no(404, 10007);
    const found = state.roles.find((r) => r.id === role);
    if (!found) return no(404, 10011);
    if (found.position >= 5) return no(403, 50013);
    state.members[user!] = [...member.filter((r) => r !== role), ...(method === 'PUT' ? [role] : [])];
    return nothing();
  };

  /** Als eigener Server für Tests im Browser, samt der Seite, auf der man zustimmt. */
  const listen = (port: number) =>
    createServer((request, response) => {
      const url = new URL(request.url!, `http://localhost:${port}`);
      if (url.pathname === '/oauth2/authorize') {
        const back = new URL(url.searchParams.get('redirect_uri')!);
        const link = (query: Record<string, string>, text: string) => {
          back.search = String(new URLSearchParams({ state: url.searchParams.get('state')!, ...query }));
          return `<a href="${back.href.replaceAll('&', '&amp;')}">${text}</a>`;
        };
        response.setHeader('content-type', 'text/html; charset=utf-8');
        response.end(
          `${link({ code: `n${randomInt(1e14)}` }, 'Autorisieren')} ${link({ error: 'access_denied' }, 'Abbrechen')}`,
        );
        return;
      }
      if (url.pathname === '/health') return void response.end();
      void (async () => {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        const result = await answer(url, {
          method: request.method,
          headers: { authorization: request.headers.authorization ?? '' },
          ...(chunks.length && { body: Buffer.concat(chunks).toString() }),
        });
        response.statusCode = result.status;
        response.setHeader('content-type', 'application/json');
        response.end(await result.text());
      })();
    }).listen(port);
  return { state, fetch: answer as typeof fetch, listen };
}
