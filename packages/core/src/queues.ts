import { z } from 'zod';

export const EMAIL_QUEUE = 'email';
export const MEDIA_QUEUE = 'media';
export const EVENT_QUEUE = 'events';
/** Aufträge nach der Uhr, die der Worker selbst einplant. */
export const CLOCK_QUEUE = 'clock';

export const localeSchema = z.enum(['de', 'en']);
export type Locale = z.infer<typeof localeSchema>;

/** Der Worker erzeugt den Link selbst. So steht das Token nie in Redis. */
export const signInEmailJob = z.object({
  email: z.email(),
  redirect_path: z.string().nullable(),
  locale: localeSchema,
});
export type SignInEmailJob = z.infer<typeof signInEmailJob>;

/** Verweist auf eine Zeile: Einwilligung, Medium oder eingegangenes Ereignis. */
export const rowJob = z.object({ id: z.uuid() });
export type RowJob = z.infer<typeof rowJob>;

export const jobOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 2_000 },
  removeOnComplete: true,
  // Aufträge enthalten E-Mail-Adressen; fehlgeschlagene bleiben nur so lange, wie die Suche nach der Ursache dauert.
  removeOnFail: { age: 7 * 24 * 3600 },
};
