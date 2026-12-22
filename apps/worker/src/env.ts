import { isSecureOrigin, loadEnv, nodeEnv, webOrigin } from '@aera/core/env';
import { bucketEnv } from '@aera/core/storage';
import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: nodeEnv,
    DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
    WEB_ORIGIN: webOrigin,
    SMTP_URL: z.url().optional(),
    MAIL_FROM: z.string(),
    MAIL_DIR: z.string().optional(),
    ...bucketEnv,
    /** Derselbe Schlüssel wie in der API; vor der Freigabe durch Stripe nur aus dem Testmodus. */
    STRIPE_SECRET_KEY: z
      .string()
      .regex(/^(sk|rk)_test_/, 'muss ein Schlüssel aus dem Testmodus sein')
      .optional(),
  })
  .refine(isSecureOrigin, { path: ['WEB_ORIGIN'], message: 'muss in Produktion mit https:// beginnen' })
  .refine((env) => env.SMTP_URL || env.MAIL_DIR, {
    path: ['SMTP_URL'],
    message: 'fehlt; für die Entwicklung genügt MAIL_DIR',
  });

export type Env = z.infer<typeof schema>;
export const readEnv = () => loadEnv(schema);
