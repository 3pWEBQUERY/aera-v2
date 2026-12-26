import { isSecureOrigin, loadEnv, nodeEnv, stripeEnv, vatEnv, webOrigin } from '@aera/core/env';
import { discordEnv } from '@aera/core/discord';
import { channelEnv } from '@aera/core/integrations';
import { pushEnv } from '@aera/core/push';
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
    /** clamd für die Prüfung auf Viren. Ohne Adresse prüft nur die Moderation von Hand. */
    CLAMAV_HOST: z.string().optional(),
    CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    /** Zugang zu Shield von Project Arachnid. */
    SHIELD_USERNAME: z.string().optional(),
    SHIELD_PASSWORD: z.string().optional(),
    SHIELD_URL: z.url().default('https://shield.projectarachnid.com/'),
    /** So viele Kerne darf das Umwandeln eines Videos höchstens beanspruchen. */
    VIDEO_THREADS: z.coerce.number().int().min(1).max(16).default(2),
    /** Ordner mit dem Sprachmodell und Schlüssel von OpenAI. Ohne beide gibt es keine Highlights. */
    SPEECH_MODEL_DIR: z.string().optional(),
    OPENAI_API_KEY: z.string().optional(),
    /** Nur für die Browser-Tests: Nachbildungen von OpenAI und der Spracherkennung. */
    OPENAI_BASE_URL: z.url().optional(),
    SPEECH_PROGRAM: z.string().optional(),
    ...bucketEnv,
    ...stripeEnv,
    ...vatEnv,
    ...channelEnv,
    ...discordEnv,
    ...pushEnv,
    APNS_TEAM_ID: z
      .string()
      .regex(/^[A-Z0-9]{10}$/)
      .optional(),
    APNS_KEY_DIR: z.string().min(1).optional(),
    APNS_SANDBOX_KEY_ID: z
      .string()
      .regex(/^[A-Z0-9]{10}$/)
      .optional(),
    APNS_PRODUCTION_KEY_ID: z
      .string()
      .regex(/^[A-Z0-9]{10}$/)
      .optional(),
  })
  .refine(isSecureOrigin, { path: ['WEB_ORIGIN'], message: 'muss in Produktion mit https:// beginnen' })
  .refine((env) => Boolean(env.SHIELD_USERNAME) === Boolean(env.SHIELD_PASSWORD), {
    path: ['SHIELD_PASSWORD'],
    message: 'Name und Passwort für Shield gehören zusammen',
  })
  .refine((env) => env.SMTP_URL || env.MAIL_DIR, {
    path: ['SMTP_URL'],
    message: 'fehlt; für die Entwicklung genügt MAIL_DIR',
  });

export type Env = z.infer<typeof schema>;
export const readEnv = () => loadEnv(schema);
