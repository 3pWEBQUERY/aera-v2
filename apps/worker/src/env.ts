import { isSecureOrigin, loadEnv, nodeEnv, stripeEnv, vatEnv, webOrigin } from '@aera/core/env';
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
    /** Steht in E-Mails über Sperren, damit Betroffene widersprechen können. */
    SUPPORT_EMAIL: z.email().optional(),
    MAIL_DIR: z.string().optional(),
    /** So viele Kerne darf das Umwandeln eines Videos höchstens beanspruchen. */
    VIDEO_THREADS: z.coerce.number().int().min(1).max(16).default(2),
    ...bucketEnv,
    ...stripeEnv,
    ...vatEnv,
  })
  .refine(isSecureOrigin, { path: ['WEB_ORIGIN'], message: 'muss in Produktion mit https:// beginnen' })
  .refine((env) => env.SMTP_URL || env.MAIL_DIR, {
    path: ['SMTP_URL'],
    message: 'fehlt; für die Entwicklung genügt MAIL_DIR',
  });

export type Env = z.infer<typeof schema>;
export const readEnv = () => loadEnv(schema);
