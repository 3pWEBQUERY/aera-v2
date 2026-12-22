import { de } from './de';
import { en } from './en';

export type Messages = typeof de;
export type Locale = 'de' | 'en';
export const messages: Record<Locale, Messages> = { de, en };

/** Text zu einem Fehlercode der API. */
export const errorText = (t: Messages, code: string) =>
  (t.errors as Record<string, string>)[code] ?? t.errors.internal_error;
