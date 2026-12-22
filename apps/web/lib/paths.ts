import { safeRedirectPath } from '@aera/core/redirect';

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Ziel nach der Anmeldung. Wer eine Seite erstellen will, beginnt sofort mit Schritt 1. */
export const nextPath = (value: unknown, fallback = '/konto') => safeRedirectPath(value) ?? fallback;

export const confirmPath = (next: string) => `/anmelden/bestaetigen?weiter=${encodeURIComponent(next)}`;

/** Merkt sich, dass dieser Browser den Link angefordert hat. Dann meldet der Link ohne weiteren Klick an. */
export const REQUESTED_KEY = 'link-requested';

/** Stand des Datenschutztextes, auf den sich die Einwilligung in die Messung bezieht. */
export const PRIVACY_VERSION = 'entwurf-1';
