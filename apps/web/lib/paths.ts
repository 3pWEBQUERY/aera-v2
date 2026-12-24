import { safeRedirectPath } from '@aera/core/redirect';

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Ein Wert aus der Adresse. Fehlt er oder steht er mehrfach da, ist er leer. */
export const textParam = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value.trim().slice(0, 500) : '';

/** Start des Mitgliederbereichs. Jedes Konto beginnt hier, auch das eines Creators. */
export const MEMBER_HOME = '/uebersicht';
/** Registrierung ohne eigene Seite; ohne den Zusatz führt sie ins Onboarding für Creator. */
export const JOIN_PATH = '/registrieren?als=mitglied';

/** Leseliste, wie sie der Service Worker ohne Verbindung zeigt (public/sw.js). */
export const OFFLINE_LIST = '/leseliste/offline';
/** Ändert sich der Beitrag, ändert sich die Adresse, und das Gerät lädt ihn neu. */
export const offlinePost = (item: { id: string; updated_at: string }) =>
  `${OFFLINE_LIST}/${item.id}?stand=${Date.parse(item.updated_at)}`;

/** Ziel nach der Anmeldung. Wer eine Seite erstellen will, beginnt sofort mit Schritt 1. */
export const nextPath = (value: unknown, fallback = MEMBER_HOME) => safeRedirectPath(value) ?? fallback;

export const confirmPath = (next: string) => `/anmelden/bestaetigen?weiter=${encodeURIComponent(next)}`;

/** Weg zurück zu einer Creator-Seite auf der Hauptdomain, egal auf welcher Adresse sie gerade offen ist. */
export const pagePath = (handle: string, pathname: string) =>
  `/c/${handle}${pathname.replace(`/c/${handle}`, '').replace(/^\/$/, '')}`;

/** Merkt sich, dass dieser Browser den Link angefordert hat. Dann meldet der Link ohne weiteren Klick an. */
export const REQUESTED_KEY = 'link-requested';

/** Stand des Datenschutztextes, auf den sich die Einwilligung in die Messung bezieht. */
export const PRIVACY_VERSION = 'entwurf-1';
