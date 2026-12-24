import type { DbLike } from '@aera/db';
import { invalidField } from './problem';

export const MIN_AGE = 16;
const ADULT = 18;

/** Ist die Person heute mindestens so alt? Gerechnet in UTC. */
export function isAtLeast(age: number, birthDate: string, now = new Date()) {
  const limit = new Date(Date.UTC(now.getUTCFullYear() - age, now.getUTCMonth(), now.getUTCDate()));
  return new Date(birthDate) <= limit;
}

/** Bis zum 18. Geburtstag gelten die Regeln für Minderjährige (ON-9). */
export const isMinor = (birthDate: Date | null) =>
  birthDate !== null && !isAtLeast(ADULT, birthDate.toISOString().slice(0, 10));

export function checkBirthDate(value: string) {
  if (value < '1900-01-01') throw invalidField('birth_date', 'invalid', 'Datum ist ungültig');
  if (!isAtLeast(MIN_AGE, value)) {
    throw invalidField('birth_date', 'too_young', `Das Mindestalter ist ${MIN_AGE} Jahre`);
  }
  return new Date(value);
}

/** Am Geburtsdatum hängen die Regeln für Minderjährige (ON-9), darum ist es nach dem Einrichten der Seite fest. */
export const birthDateLocked = async (db: DbLike, userId: string) =>
  (await db.creators.count({
    where: { owner_user_id: userId, onboarding_completed_at: { not: null } },
  })) > 0;
