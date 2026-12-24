import { MESSAGE_MAX } from './inbox';

/** Willkommensablauf (B-8). */
export const WELCOME_MAX = 5;
export const WELCOME_TEXT_MAX = MESSAGE_MAX;
/** Höchstens so lange nach dem Beitritt. */
export const WELCOME_DELAY_MAX_HOURS = 60 * 24;

/** Platzhalter für den Namen der Person, in jeder automatischen Nachricht. */
export const NAME_PLACEHOLDER = '{name}';
/** Ohne Namen fällt der Platzhalter samt dem Abstand davor weg: «Hallo {name}!» wird zu «Hallo!». */
export const fillName = (text: string, name: string | null) =>
  name ? text.replaceAll(NAME_PLACEHOLDER, () => name) : text.replaceAll(/[ \t]*\{name\}/g, '').trim();
