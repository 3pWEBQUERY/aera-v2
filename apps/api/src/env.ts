import { appleEnv } from '@aera/core/apple';
import { isSecureOrigin, loadEnv, nodeEnv, stripeEnv, vatEnv, webOrigin } from '@aera/core/env';
import { discordEnv } from '@aera/core/discord';
import { channelEnv } from '@aera/core/integrations';
import { pushEnv } from '@aera/core/push';
import { bucketEnv } from '@aera/core/storage';
import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: nodeEnv,
    // Optionaler Pilot für die erstmalige Veröffentlichung von Social-Profilen.
    SOCIAL_CREATOR_HANDLES: z.string().optional(),
    CREATOR_PILOT_MODE: z.enum(['practice', 'real']).optional(),
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_BASE_URL: z.url().optional(),
    CREATOR_AI_MODEL: z.string().trim().optional(),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().default(4000),
    DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
    WEB_ORIGIN: webOrigin,
    /** Kurze Domain nur für Link-Seiten: <LINK_ORIGIN>/<name>. */
    LINK_ORIGIN: webOrigin.optional(),
    APP_SECRET: z
      .string()
      .refine((v) => Buffer.from(v, 'base64').length === 32, 'braucht 32 Bytes in Base64'),
    COOKIE_DOMAIN: z.string().optional(),
    /** Schlüssel für die Liste der eigenen Domains, die der Server beim Ausstellen der Zertifikate abfragt. */
    DOMAINS_TOKEN: z.string().min(32).optional(),
    /** Datei, in die der Server jede Minute seinen Bericht schreibt, siehe deploy/vps. */
    SERVER_REPORT_FILE: z.string().optional(),
    /** Server und Geheimnis von coturn, über den Video-Calls laufen (D-7), siehe deploy/vps. */
    TURN_HOST: z
      .string()
      .regex(/^[a-z0-9.-]+(:\d+)?$/i)
      .optional(),
    TURN_SECRET: z.string().min(32).optional(),
    TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
    INSTAGRAM_CLIENT_ID: z.string().optional(),
    INSTAGRAM_CLIENT_SECRET: z.string().optional(),
    FACEBOOK_CLIENT_ID: z.string().optional(),
    FACEBOOK_CLIENT_SECRET: z.string().optional(),
    TIKTOK_CLIENT_KEY: z.string().optional(),
    TIKTOK_CLIENT_SECRET: z.string().optional(),
    X_CLIENT_ID: z.string().optional(),
    X_CLIENT_SECRET: z.string().optional(),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    ...appleEnv,
    ...bucketEnv,
    ...stripeEnv,
    ...vatEnv,
    ...channelEnv,
    ...discordEnv,
    ...pushEnv,
    APNS_ENABLED: z.literal('1').optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    RESEND_WEBHOOK_SECRET: z.string().startsWith('whsec_').optional(),
    /** Eigener Endpunkt für Meldungen zu Auszahlungskonten; ohne ihn bleibt die Auszahlung ausgeschaltet. */
    STRIPE_ACCOUNT_WEBHOOK_SECRET: z.string().optional(),
    /** Vertragspartnerin der Fans; steht in der Kasse. */
    LEGAL_NAME: z.string().optional(),
    LEGAL_ADDRESS: z.string().optional(),
  })
  .refine((env) => !env.STRIPE_SECRET_KEY === !env.STRIPE_WEBHOOK_SECRET, {
    path: ['STRIPE_WEBHOOK_SECRET'],
    message: 'gehört zu STRIPE_SECRET_KEY; beide setzen oder keinen',
  })
  .refine((env) => !env.TURN_HOST === !env.TURN_SECRET, {
    path: ['TURN_SECRET'],
    message: 'gehört zu TURN_HOST; beide setzen oder keinen',
  })
  .refine(isSecureOrigin, { path: ['WEB_ORIGIN'], message: 'muss in Produktion mit https:// beginnen' });

export type Env = z.infer<typeof schema>;
export const readEnv = (source?: NodeJS.ProcessEnv) => loadEnv(schema, source);
