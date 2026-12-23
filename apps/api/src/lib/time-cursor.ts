import { z } from 'zod';

/** Zeitpunkt und ID der letzten Zeile, für Listen, deren Reihenfolge nicht der ID folgt. */
export const timeCursor = z
  .string()
  .max(200)
  .transform((v) => Buffer.from(v, 'base64url').toString().split('|'))
  .pipe(z.tuple([z.iso.datetime(), z.uuid()]));

export const timeCursorOf = (at: Date, id: string) =>
  Buffer.from(`${at.toISOString()}|${id}`).toString('base64url');
