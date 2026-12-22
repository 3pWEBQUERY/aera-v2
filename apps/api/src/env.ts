import { isSecureOrigin, loadEnv, nodeEnv, webOrigin } from '@aera/core/env';
import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: nodeEnv,
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().default(4000),
    DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
    WEB_ORIGIN: webOrigin,
    APP_SECRET: z
      .string()
      .refine((v) => Buffer.from(v, 'base64').length === 32, 'braucht 32 Bytes in Base64'),
    COOKIE_DOMAIN: z.string().optional(),
    TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    APPLE_CLIENT_ID: z.string().optional(),
    APPLE_TEAM_ID: z.string().optional(),
    APPLE_KEY_ID: z.string().optional(),
    APPLE_PRIVATE_KEY: z
      .string()
      .transform((v) => v.replaceAll('\\n', '\n'))
      .optional(),
  })
  .refine(isSecureOrigin, { path: ['WEB_ORIGIN'], message: 'muss in Produktion mit https:// beginnen' });

export type Env = z.infer<typeof schema>;
export const readEnv = (source?: NodeJS.ProcessEnv) => loadEnv(schema, source);
