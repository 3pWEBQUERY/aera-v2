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

export const nodeEnv = z.enum(['development', 'test', 'production']).default('development');

/** In Produktion ist HTTPS Pflicht, sonst gäbe es keine sicheren Cookies. Lokal ist http://localhost erlaubt. */
export const webOrigin = z.url().transform((value) => new URL(value).origin);
export const isSecureOrigin = (env: { NODE_ENV: string; WEB_ORIGIN: string }) =>
  env.NODE_ENV !== 'production' ||
  env.WEB_ORIGIN.startsWith('https://') ||
  env.WEB_ORIGIN.startsWith('http://localhost');
