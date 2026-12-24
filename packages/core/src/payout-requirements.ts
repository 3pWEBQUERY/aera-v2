import type { Locale } from './queues';

/**
 * Stripe nennt fehlende Angaben als Pfad, zum Beispiel «identity.individual.address.line1». Der erste Treffer zählt,
 * darum stehen Belege vor den Angaben, die sie belegen.
 */
const KINDS: [RegExp, Record<Locale, string>][] = [
  [/^inquiry/, { de: 'Antwort auf eine Rückfrage von Stripe', en: 'reply to a question from Stripe' }],
  [/address.*(document|verification)|documents?.*address/, { de: 'Adressnachweis', en: 'proof of address' }],
  [/document|verification/, { de: 'Ausweis', en: 'ID document' }],
  [/outbound_destination|external_account|bank/, { de: 'Bankverbindung', en: 'bank details' }],
  [/terms_of_service|tos_acceptance/, { de: 'Bedingungen von Stripe annehmen', en: 'accept Stripe’s terms' }],
  [/address/, { de: 'Adresse', en: 'address' }],
  [/date_of_birth|\bdob\b/, { de: 'Geburtsdatum', en: 'date of birth' }],
  [/given_name|surname|first_name|last_name/, { de: 'Name', en: 'name' }],
  [/phone/, { de: 'Telefonnummer', en: 'phone number' }],
  [/email/, { de: 'E-Mail-Adresse', en: 'email address' }],
  [/id_number|tax_id|nationalit/, { de: 'Angaben zur Person', en: 'personal details' }],
  [/^defaults\.profile|business/, { de: 'Angaben zur Tätigkeit', en: 'details about your activity' }],
];
const OTHER = { de: 'weitere Angaben', en: 'further details' };

/** Was noch fehlt, in Worten und ohne Wiederholung; Unbekanntes steht zuletzt. */
export function missingDetails(requirements: string[], locale: Locale) {
  const labels = requirements.map(
    (path) => (KINDS.find(([pattern]) => pattern.test(path))?.[1] ?? OTHER)[locale],
  );
  const unique = [...new Set(labels)];
  return [...unique.filter((l) => l !== OTHER[locale]), ...unique.filter((l) => l === OTHER[locale])];
}
