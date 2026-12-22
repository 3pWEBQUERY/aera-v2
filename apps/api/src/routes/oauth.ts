import { safeRedirectPath } from '@aera/core/redirect';
import { createToken } from '@aera/core/tokens';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { providerName, type OAuthIdentity, type ProviderName } from '../lib/oauth';
import { notFound, Problem } from '../lib/problem';
import { safeEqual } from '../lib/secrets';
import { accountUnavailable, requestLocale, resolveVerifiedUser } from '../lib/users';
import { needsSecondFactor, startSession } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const STATE_SECONDS = 10 * 60;
const COOKIE = 'oauth_state';
const DEFAULT_PATH = '/konto';

const params = z.object({ provider: providerName });
const callbackInput = z.object({
  state: z.string().max(200).optional(),
  code: z.string().max(4000).optional(),
  error: z.string().max(200).optional(),
});
interface PendingLogin {
  provider: ProviderName;
  nonce: string;
  verifier: string;
  redirect_path: string | null;
}

export async function oauthRoutes(app: App) {
  const { db, redis, env, oauth } = app.ctx;
  const stateKey = (state: string) => `oauth:${state}`;
  const secure = env.WEB_ORIGIN.startsWith('https://');
  const cookiePath = '/v1/auth/oauth';

  app.get('/auth/providers', async () => ({
    apple: oauth.apple !== undefined,
    google: oauth.google !== undefined,
  }));

  app.get(
    '/auth/oauth/:provider/start',
    {
      config: { perMinute: 20 },
      schema: { params, querystring: z.object({ redirect_path: z.string().optional() }) },
    },
    async (request, reply) => {
      const name = request.params.provider;
      const provider = oauth[name];
      if (!provider) throw notFound();
      const state = createToken();
      const pending: PendingLogin = {
        provider: name,
        nonce: createToken(),
        verifier: createToken(),
        redirect_path: safeRedirectPath(request.query.redirect_path),
      };
      await redis.set(stateKey(state), JSON.stringify(pending), 'EX', STATE_SECONDS);
      // Bindet die Anmeldung an diesen Browser. Apple kommt mit einem Formular von aussen zurück,
      // dafür braucht das Cookie SameSite=None.
      reply.setCookie(COOKIE, state, {
        path: cookiePath,
        httpOnly: true,
        secure,
        sameSite: provider.formPost && secure ? 'none' : 'lax',
        maxAge: STATE_SECONDS,
      });
      return reply.redirect(provider.authorizeUrl({ ...pending, state }), 302);
    },
  );

  async function finish(
    request: FastifyRequest,
    reply: FastifyReply,
    name: ProviderName,
    input: z.infer<typeof callbackInput>,
  ) {
    const back = (path: string) => reply.redirect(env.WEB_ORIGIN + path, 302);
    const fail = (code: string) => back(`/anmelden?fehler=${code}`);
    const provider = oauth[name];
    if (!provider) throw notFound();

    const cookie = request.cookies[COOKIE];
    reply.clearCookie(COOKIE, { path: cookiePath });
    if (!input.state || !cookie || !safeEqual(cookie, input.state)) return fail('abgelaufen');
    const stored = await redis.getdel(stateKey(input.state));
    const pending: PendingLogin | null = stored && JSON.parse(stored);
    if (pending?.provider !== name) return fail('abgelaufen');
    if (!input.code)
      return fail(
        input.error?.includes('cancel') || input.error === 'access_denied' ? 'abgebrochen' : 'anbieter',
      );

    let identity: OAuthIdentity;
    try {
      identity = await provider.exchange({ ...pending, code: input.code });
    } catch (err) {
      request.log.warn({ err, provider: name }, 'Anmeldung beim Anbieter ist gescheitert');
      return fail('anbieter');
    }

    try {
      const known = await db.oauth_accounts.findUnique({
        where: { provider_subject: { provider: name, subject: identity.subject } },
        include: { users: { select: { status: true } } },
      });
      if (known && known.users.status !== 'active') throw accountUnavailable();
      let userId = known?.user_id;
      if (!userId) {
        if (!identity.email) return fail('email_fehlt');
        const locale = requestLocale(request);
        const { email } = identity;
        if (!identity.ownsMailbox) {
          await app.ctx.sendSignInEmail({ email, redirect_path: pending.redirect_path, locale });
          return back('/anmelden?gesendet=1');
        }
        userId = await db.$transaction(async (tx) => {
          const id = await resolveVerifiedUser(tx, email, locale);
          await tx.oauth_accounts.createMany({
            data: { user_id: id, provider: name, subject: identity.subject },
            skipDuplicates: true,
          });
          return id;
        });
      }
      const auth = await startSession(request, reply, userId, { secondFactor: false });
      const target = pending.redirect_path ?? DEFAULT_PATH;
      return back(
        needsSecondFactor(auth) ? `/anmelden/bestaetigen?weiter=${encodeURIComponent(target)}` : target,
      );
    } catch (err) {
      if (err instanceof Problem && err.code === 'account_unavailable') return fail('gesperrt');
      throw err;
    }
  }

  app.get(
    '/auth/oauth/:provider/callback',
    { config: { perMinute: 20 }, schema: { params, querystring: callbackInput } },
    (request, reply) => finish(request, reply, request.params.provider, request.query),
  );

  await app.register(async (forms: App) => {
    forms.addContentTypeParser(
      'application/x-www-form-urlencoded',
      { parseAs: 'string', bodyLimit: 16 * 1024 },
      (_request, body, done) => done(null, Object.fromEntries(new URLSearchParams(String(body)))),
    );
    forms.post(
      '/auth/oauth/:provider/callback',
      { config: { perMinute: 20, crossSite: true }, schema: { params, body: callbackInput } },
      (request, reply) => finish(request, reply, request.params.provider, request.body),
    );
  });
}
