import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { creator } from './fans';
import { createHarness, ORIGIN, type Harness } from './harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h?.close());
afterEach(() => vi.unstubAllGlobals());

it('bietet ohne App-Schlüssel manuelle Profil-Links an', async () => {
  const c = await creator(h);
  expect((await c.request('GET', '/v1/social-profiles')).json()).toEqual({ networks: [], draft: null });
  expect((await c.request('GET', '/v1/social-profiles/x/start')).statusCode).toBe(404);
});

it.each([
  ['instagram', 'www.instagram.com', { username: 'mira' }, 'https://www.instagram.com/mira'],
  [
    'facebook',
    'www.facebook.com',
    { link: 'https://www.facebook.com/mira' },
    'https://www.facebook.com/mira',
  ],
  ['tiktok', 'www.tiktok.com', { data: { user: { username: 'mira' } } }, 'https://www.tiktok.com/@mira'],
  ['x', 'x.com', { data: { username: 'mira' } }, 'https://x.com/mira'],
] as const)(
  'importiert %s nur für die anfragende Sitzung und veröffentlicht nichts',
  async (network, host, me, url) => {
    const c = await creator(h);
    const other = await creator(h);
    const prefix = network.toUpperCase() + '_CLIENT_';
    Object.assign(h.app.ctx.env, {
      [prefix + (network === 'tiktok' ? 'KEY' : 'ID')]: 'client-id',
      [prefix + 'SECRET']: 'test-secret',
    });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: 'temporary' }))
      .mockResolvedValueOnce(Response.json(me));
    vi.stubGlobal('fetch', fetcher);
    const path = '/v1/social-profiles/' + network;
    const start = await c.request('GET', path + '/start');
    const login = new URL(start.headers.location!);
    expect(login.host).toBe(host);
    expect(login.searchParams.get('redirect_uri')).toBe(ORIGIN + path + '/callback');
    expect(login.href).not.toContain('test-secret');
    const state = login.searchParams.get('state')!;
    expect(c.cookies.profile_state).toBe(state);
    const callback = path + '/callback?code=test&state=' + state;
    expect((await other.request('GET', callback)).headers.location).toContain('profilfehler=1');
    expect(fetcher).not.toHaveBeenCalled();
    const back = new URL((await c.request('GET', callback)).headers.location!);
    expect(back.pathname).toBe('/studio/design');
    expect(back.hash).toBe('#netzwerke');
    expect(back.href).not.toContain('temporary');
    const draft = back.searchParams.get('profil');
    expect(draft).toBeTruthy();
    expect(fetcher).toHaveBeenCalledTimes(2);
    const post = fetcher.mock.calls[0]![1]!;
    if (network === 'x') {
      expect(login.searchParams.get('code_challenge_method')).toBe('S256');
      expect((post.body as URLSearchParams).get('code_verifier')).toHaveLength(43);
    }
    expect((await c.request('GET', '/v1/social-profiles?draft=' + draft)).json().draft).toEqual({
      network,
      url,
    });
    expect((await other.request('GET', '/v1/social-profiles?draft=' + draft)).json().draft).toBeNull();
    expect((await c.request('GET', '/v1/creators/me/theme')).json().social_links).toEqual([]);
    c.cookies.profile_state = state;
    expect((await c.request('GET', callback)).headers.location).toContain('profilfehler=1');
    expect(fetcher).toHaveBeenCalledTimes(2);
  },
);

it('bricht bei abgelehntem Zugriff oder fremder Profiladresse ab', async () => {
  Object.assign(h.app.ctx.env, { FACEBOOK_CLIENT_ID: 'id', FACEBOOK_CLIENT_SECRET: 'secret' });
  const c = await creator(h);
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ access_token: 'temporary' }))
    .mockResolvedValueOnce(Response.json({ link: 'https://example.org/mira' }));
  vi.stubGlobal('fetch', fetcher);
  const path = '/v1/social-profiles/facebook';
  for (const result of ['error=access_denied', 'code=test']) {
    await c.request('GET', path + '/start');
    const back = await c.request('GET', path + '/callback?' + result + '&state=' + c.cookies.profile_state);
    expect(back.headers.location).toContain('profilfehler=1');
  }
  expect(fetcher).toHaveBeenCalledTimes(2);
});
