import { safeRedirectPath } from '@aera/core/redirect';

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Ziel nach der Anmeldung. Bis das Onboarding steht, führt alles ins Konto. */
export const nextPath = (value: unknown) => safeRedirectPath(value) ?? '/konto';

export const confirmPath = (next: string) => `/anmelden/bestaetigen?weiter=${encodeURIComponent(next)}`;

/** Merkt sich, dass dieser Browser den Link angefordert hat. Dann meldet der Link ohne weiteren Klick an. */
export const REQUESTED_KEY = 'link-requested';
