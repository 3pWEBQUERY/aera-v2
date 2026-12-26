import { createHash } from 'node:crypto';
import { safeRedirectPath } from '@aera/core/redirect';
import { createToken } from '@aera/core/tokens';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { providerName, type OAuthIdentity, type ProviderName } from '../lib/oauth';
import { notFound, Problem } from '../lib/problem';
import { safeEqual } from '../lib/secrets';
import { accountUnavailable, requestPageLocale, resolveVerifiedUser } from '../lib/users';
import { needsSecondFactor, startSession } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const STATE_SECONDS = 10 * 60;
const COOKIE = 'oauth_state';
const DEFAULT_PATH = '/konto';
/** Steht im «state» selbst, damit auch eine abgelaufene Anmeldung noch weiss, dass sie in einem Popup läuft. */
const POPUP = 'popup.';

// ASWebAuthenticationSession erhält nur einen Einmalcode. Das Sitzungscookie
// entsteht erst beim Einlösen mit dem auf dem iPhone verbliebenen Verifier.
const iosField = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const iosHandoff = (code: string, challenge: string) =>
  'ios:oauth:' + createHash('sha256').update(code).digest('hex') + ':' + challenge;
const iosCallback = (reply: FastifyReply, state: string, result: { code: string } | { error: string }) => {
  const query = new URLSearchParams({ state, ...result });
  return reply
    .header('cache-control', 'no-store')
    .header('referrer-policy', 'no-referrer')
    .redirect('com.ovateo.members.auth://signin?' + query.toString(), 302);
};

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
  ios?: { challenge: string; state: string };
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
      schema: {
        params,
        querystring: z
          .object({
            redirect_path: z.string().optional(),
            popup: z.literal('1').optional(),
            ios_challenge: iosField.optional(),
            ios_state: iosField.optional(),
          })
          .refine((q) => (q.ios_challenge ? !!q.ios_state && !q.popup && !q.redirect_path : !q.ios_state)),
      },
    },
    async (request, reply) => {
      const name = request.params.provider;
      const provider = oauth[name];
      if (!provider) throw notFound();
      const state = (request.query.popup ? POPUP : '') + createToken();
      const pending: PendingLogin = {
        provider: name,
        nonce: createToken(),
        verifier: createToken(),
        redirect_path: request.query.ios_challenge
          ? '/uebersicht'
          : safeRedirectPath(request.query.redirect_path),
        ...(request.query.ios_challenge &&
          request.query.ios_state && {
            ios: { challenge: request.query.ios_challenge, state: request.query.ios_state },
          }),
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

  /** Ohne Verknüpfung mit einem Konto brauchen wir den Zugang bei Apple nicht. */
  async function letGo(request: FastifyRequest, { refreshToken }: OAuthIdentity) {
    if (!refreshToken) return;
    await oauth.appleAccess
      ?.revoke(refreshToken)
      .catch((err) => request.log.warn({ err }, 'Der Zugang bei Apple liess sich nicht widerrufen'));
  }

  async function resolveIdentity(
    request: FastifyRequest,
    name: ProviderName,
    identity: OAuthIdentity,
    redirectPath: string | null,
  ): Promise<{ userId: string } | { error: 'email_fehlt' | 'gesendet' }> {
    const known = await db.oauth_accounts.findUnique({
      where: { provider_subject: { provider: name, subject: identity.subject } },
      include: { users: { select: { status: true } } },
    });
    if (known && known.users.status !== 'active') throw accountUnavailable();
    let userId = known?.user_id;
    if (!userId) {
      if (!identity.email) {
        await letGo(request, identity);
        return { error: 'email_fehlt' } as const;
      }
      const locale = requestPageLocale(request);
      const { email } = identity;
      if (!identity.ownsMailbox) {
        await letGo(request, identity);
        await app.ctx.sendSignInEmail({ email, redirect_path: redirectPath, locale });
        return { error: 'gesendet' } as const;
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
    if (identity.refreshToken && oauth.appleAccess) {
      // Das neuste Token genügt; es hebt die Verbindung als Ganzes auf.
      await db.oauth_accounts.updateMany({
        where: { provider: name, subject: identity.subject },
        data: {
          refresh_token_encrypted: oauth.appleAccess.seal(identity.subject, identity.refreshToken),
        },
      });
    }
    return { userId };
  }

  const nativeKey = (nonce: string) => 'ios:apple:' + nonce;
  app.post('/auth/ios/apple/challenge', { config: { perMinute: 20 } }, async (_request, reply) => {
    if (!oauth.appleNative) throw notFound();
    const nonce = createToken();
    await redis.set(nativeKey(nonce), '1', 'EX', 300);
    return reply.header('cache-control', 'no-store').send({ nonce });
  });

  app.post(
    '/auth/ios/apple',
    {
      config: { perMinute: 20 },
      schema: { body: z.strictObject({ code: z.string().min(1).max(4000), nonce: iosField }) },
    },
    async (request, reply) => {
      if (!oauth.appleNative) throw notFound();
      reply.header('cache-control', 'no-store');
      const { nonce, code } = request.body;
      if (!(await redis.getdel(nativeKey(nonce))))
        throw new Problem(401, 'login_expired', 'Die Anmeldung ist abgelaufen');
      let identity: OAuthIdentity;
      try {
        identity = await oauth.appleNative.exchange({ nonce, code, verifier: '' });
      } catch {
        throw new Problem(401, 'apple_login_failed', 'Apple konnte die Anmeldung nicht bestätigen');
      }
      const account = await resolveIdentity(request, 'apple', identity, '/uebersicht');
      if ('error' in account) {
        if (account.error === 'gesendet') return reply.code(202).send();
        throw new Problem(422, 'email_missing', 'Für die Anmeldung fehlt eine bestätigte E-Mail-Adresse');
      }
      await startSession(request, reply, account.userId, { secondFactor: false });
      return reply.code(204).send();
    },
  );

  async function finish(
    request: FastifyRequest,
    reply: FastifyReply,
    name: ProviderName,
    input: z.infer<typeof callbackInput>,
  ) {
    // Im Popup gibt eine eigene Seite das Ziel an das erste Fenster weiter und schliesst sich.
    const popup = input.state?.startsWith(POPUP);
    const back = (path: string) =>
      reply.redirect(
        env.WEB_ORIGIN + (popup ? `/anmelden/fertig?weiter=${encodeURIComponent(path)}` : path),
        302,
      );
    const provider = oauth[name];
    if (!provider) throw notFound();

    const cookie = request.cookies[COOKIE];
    reply.clearCookie(COOKIE, { path: cookiePath });
    if (!input.state || !cookie || !safeEqual(cookie, input.state))
      return back('/anmelden?fehler=abgelaufen');
    const stored = await redis.getdel(stateKey(input.state));
    const pending: PendingLogin | null = stored && JSON.parse(stored);
    if (pending?.provider !== name) return back('/anmelden?fehler=abgelaufen');
    const ios = pending.ios;
    const fail = (code: string) =>
      ios ? iosCallback(reply, ios.state, { error: code }) : back(`/anmelden?fehler=${code}`);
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
      const account = await resolveIdentity(request, name, identity, pending.redirect_path);
      if ('error' in account)
        return account.error === 'gesendet' && !ios ? back('/anmelden?gesendet=1') : fail(account.error);
      const { userId } = account;
      if (ios) {
        const code = createToken();
        await redis.set(iosHandoff(code, ios.challenge), userId, 'EX', 90);
        return iosCallback(reply, ios.state, { code });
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

  app.post(
    '/auth/ios/exchange',
    {
      config: { perMinute: 20 },
      schema: { body: z.strictObject({ code: iosField, verifier: iosField }) },
    },
    async (request, reply) => {
      const challenge = createHash('sha256').update(request.body.verifier).digest('base64url');
      const userId = await redis.getdel(iosHandoff(request.body.code, challenge));
      if (!userId) throw new Problem(401, 'login_expired', 'Die Anmeldung ist abgelaufen');
      const account = await db.users.findUnique({ where: { id: userId }, select: { status: true } });
      if (account?.status !== 'active') throw accountUnavailable();
      await startSession(request, reply, userId, { secondFactor: false });
      return reply.header('cache-control', 'no-store').code(204).send();
    },
  );

  app.get(
    '/auth/oauth/:provider/callback',
    { config: { perMinute: 20 }, schema: { params, querystring: callbackInput } },
    (request, reply) => finish(request, reply, request.params.provider, request.query),
  );

  /**
   * Meldungen von Apple: Jemand hat die Verbindung zu Ovateo getrennt oder sein Apple-Konto gelöscht. Dann endet die
   * Verknüpfung und jede Sitzung. Das Konto bei Ovateo bleibt; löschen kann es nur die Person selbst.
   */
  app.post(
    '/auth/oauth/apple/notifications',
    {
      config: { perMinute: 120, crossSite: true },
      schema: { body: z.object({ payload: z.string().max(10_000) }) },
    },
    async (request, reply) => {
      if (!oauth.appleAccess) throw notFound();
      const notice = await oauth.appleAccess.readNotice(request.body.payload).catch((err) => {
        request.log.warn({ err }, 'Meldung von Apple ist ungültig');
        throw new Problem(401, 'signature_invalid', 'Signatur ist ungültig');
      });
      // Apple nennt das Löschen in der Dokumentation «account-deleted», verschickt aber auch «account-delete».
      if (['consent-revoked', 'account-delete', 'account-deleted'].includes(notice.type)) {
        await db.$transaction(async (tx) => {
          const where = { provider: 'apple', subject: notice.subject };
          const account = await tx.oauth_accounts.findFirst({ where });
          if (!account) return;
          await tx.oauth_accounts.deleteMany({ where });
          await tx.sessions.updateMany({
            where: { user_id: account.user_id, revoked_at: null },
            data: { revoked_at: new Date() },
          });
        });
      }
      return reply.code(200).send();
    },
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
