import { existsSync } from 'node:fs';
import { z } from 'zod';

/** Leere Variablen gelten als nicht gesetzt, damit «NAME=» in .env den Startwert nicht verdrängt. */
export function loadEnv<T extends z.ZodType>(schema: T, source: NodeJS.ProcessEnv = process.env): z.infer<T> {
  if (source === process.env && source.NODE_ENV !== 'production' && existsSync('../../.env')) {
    process.loadEnvFile('../../.env');
  }
  const result = schema.safeParse(Object.fromEntries(Object.entries(source).filter(([, v]) => v !== '')));
  if (!result.success) {
    throw new Error(`Umgebungsvariablen sind unvollständig oder ungültig:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

/** Zugang zu Stripe. Bis Stripe die Plattform freigegeben hat, sind nur Schlüssel des Testmodus zulässig. */
export const stripeEnv = {
  STRIPE_SECRET_KEY: z
    .string()
    .regex(/^(sk|rk)_test_/, 'muss ein Schlüssel aus dem Testmodus sein')
    .optional(),
  /** Nur für Tests: Adresse einer Nachbildung von Stripe. */
  STRIPE_API_URL: z.url().optional(),
};
/** MWST in Kasse, Kontobuch und Beleg, siehe vat.ts. */
export const vatEnv = {
  /** Mit Zusatz, wie sie auf dem Beleg steht. Leer: Es gibt keine MWST. */
  VAT_NUMBER: z
    .string()
    .regex(/^CHE-\d{3}\.\d{3}\.\d{3} (MWST|TVA|IVA)$/, 'sieht so aus: CHE-123.456.789 MWST')
    .optional(),
  /** Normalsatz in Basispunkten. */
  VAT_RATE_BPS: z.coerce.number().int().min(1).max(3000).default(810),
};

/** Verbindung für den Client von Stripe. */
export function stripeConnection(env: { STRIPE_API_URL?: string }) {
  if (!env.STRIPE_API_URL) return {};
  const { protocol, hostname, port } = new URL(env.STRIPE_API_URL);
  return { host: hostname, port, protocol: protocol === 'http:' ? ('http' as const) : ('https' as const) };
}

export const nodeEnv = z.enum(['development', 'test', 'production']).default('development');

/** In Produktion ist HTTPS Pflicht, sonst gäbe es keine sicheren Cookies. Lokal ist http://localhost erlaubt. */
export const webOrigin = z.url().transform((value) => new URL(value).origin);
export const isSecureOrigin = (env: { NODE_ENV: string; WEB_ORIGIN: string }) =>
  env.NODE_ENV !== 'production' ||
  env.WEB_ORIGIN.startsWith('https://') ||
  env.WEB_ORIGIN.startsWith('http://localhost');
