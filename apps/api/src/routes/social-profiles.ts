import { PROFILE_NETWORKS, profileLink } from '@aera/core/link-page';
import { createToken } from '@aera/core/tokens';
import { z } from 'zod';
import { isOwner } from '../lib/creators';
import { notFound } from '../lib/problem';
import { safeEqual } from '../lib/secrets';
import { profileClient } from '../lib/social-profiles';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const seconds = 600;
const cookie = 'profile_state';
const path = '/v1/social-profiles';
const params = z.object({ platform: z.enum(PROFILE_NETWORKS) });
const key = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const querystring = z.object({
  state: z.string().max(200).optional(),
  code: z.string().max(4000).optional(),
});

export async function socialProfileRoutes(app: App) {
  const { env, redis } = app.ctx;
  const resultKey = (session: string, token: string) => 'profile-draft:' + session + ':' + token;
  app.get(
    '/social-profiles',
    {
      config: { access: 'user' },
      schema: { querystring: z.object({ draft: key.optional() }) },
    },
    async (request, reply) => {
      const auth = requireCreator(request);
      const { draft } = request.query;
      const stored = draft && (await redis.get(resultKey(auth.sessionId, draft)));
      reply.header('Cache-Control', 'no-store');
      return {
        networks: PROFILE_NETWORKS.filter((n) => profileClient(env, n)),
        draft: stored ? profileLink.parse(JSON.parse(stored)) : null,
      };
    },
  );

  app.get(
    '/social-profiles/:platform/start',
    {
      config: { access: 'user', perMinute: 20 },
      schema: { params },
    },
    async (request, reply) => {
      const { creatorId, sessionId } = requireCreator(request);
      const { platform } = request.params;
      const client = profileClient(env, platform);
      if (!client) throw notFound();
      const state = createToken();
      const verifier = createToken();
      await redis.set(
        'profile-state:' + state,
        JSON.stringify({ platform, creatorId, sessionId, verifier }),
        'EX',
        seconds,
      );
      reply.setCookie(cookie, state, {
        path,
        httpOnly: true,
        sameSite: 'lax',
        secure: env.WEB_ORIGIN.startsWith('https:'),
        maxAge: seconds,
      });
      return reply.header('Cache-Control', 'no-store').redirect(client.authorize(state, verifier), 302);
    },
  );

  app.get(
    '/social-profiles/:platform/callback',
    {
      config: { perMinute: 20 },
      schema: { params, querystring },
    },
    async (request, reply) => {
      const { platform } = request.params;
      const { state, code } = request.query;
      const back = (query: string) =>
        reply
          .header('Cache-Control', 'no-store')
          .header('Referrer-Policy', 'no-referrer')
          .redirect(env.WEB_ORIGIN + '/studio/design?' + query + '#netzwerke', 302);
      const fail = () => back('profilfehler=1');
      const expected = request.cookies[cookie];
      if (!state || !expected || !safeEqual(expected, state)) return fail();
      reply.clearCookie(cookie, { path });
      const stored = await redis.getdel('profile-state:' + state);
      const client = profileClient(env, platform);
      if (!stored || !code || !client || !request.auth || request.auth.team) return fail();
      const pending = JSON.parse(stored) as {
        platform: string;
        sessionId: string;
        creatorId: string;
        verifier: string;
      };
      if (
        pending.platform !== platform ||
        pending.sessionId !== request.auth.sessionId ||
        !isOwner(request.auth, pending.creatorId)
      )
        return fail();
      const link = await client.profile(code, pending.verifier).catch(() => null);
      if (!link) return fail();
      // Erst die ausdrückliche Bestätigung im Studio ändert die öffentliche Seite.
      const draft = createToken();
      await redis.set(resultKey(pending.sessionId, draft), JSON.stringify(link), 'EX', seconds);
      return back('profil=' + draft);
    },
  );
}
