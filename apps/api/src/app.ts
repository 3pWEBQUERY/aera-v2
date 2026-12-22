import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import Fastify from 'fastify';
import type { Context } from './context';
import { errorHandling } from './plugins/errors';
import { protection } from './plugins/protection';
import { sessions } from './plugins/sessions';
import { zodValidation } from './plugins/validation';
import { emailLinkRoutes } from './routes/email-link';
import { guardianRoutes } from './routes/guardian';
import { healthRoutes } from './routes/health';
import { meRoutes } from './routes/me';
import { mediaRoutes } from './routes/media';
import { mfaRoutes } from './routes/mfa';
import { oauthRoutes } from './routes/oauth';
import { onboardingRoutes } from './routes/onboarding';
import { passkeyRoutes } from './routes/passkeys';
import { privacyRoutes } from './routes/privacy';
import { stripeWebhook } from './routes/stripe-webhook';

declare module 'fastify' {
  interface FastifyInstance {
    ctx: Context;
  }
}

export async function buildApp(ctx: Context) {
  const app = Fastify({
    logger:
      ctx.env.NODE_ENV === 'test'
        ? false
        : {
            serializers: {
              // Ohne Abfrageteil: Bei der Rückkehr von Apple und Google stehen dort Einmal-Codes.
              req: (req) => ({ method: req.method, path: req.url.split('?')[0], ip: req.ip }),
            },
          },
    trustProxy: (_address, hop) => hop < ctx.env.TRUSTED_PROXY_HOPS,
    bodyLimit: 256 * 1024,
  });
  app.decorate('ctx', ctx);

  zodValidation(app);
  await app.register(errorHandling);
  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'none'"] } } });
  await app.register(cookie);
  await app.register(healthRoutes);
  await app.register(stripeWebhook);
  await app.register(async (v1) => {
    v1.addHook('onSend', async (_request, reply) => {
      if (!reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
    });
    await v1.register(protection);
    await v1.register(sessions);
    for (const routes of [
      emailLinkRoutes,
      passkeyRoutes,
      oauthRoutes,
      mfaRoutes,
      meRoutes,
      privacyRoutes,
      onboardingRoutes,
      guardianRoutes,
      mediaRoutes,
    ]) {
      await v1.register(routes, { prefix: '/v1' });
    }
  });
  return app;
}
