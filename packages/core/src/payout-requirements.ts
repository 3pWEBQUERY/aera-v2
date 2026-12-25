import type { PageLocale as Locale } from './translation';

/**
 * Stripe nennt fehlende Angaben als Pfad, zum Beispiel «identity.individual.address.line1». Der erste Treffer zählt,
 * darum stehen Belege vor den Angaben, die sie belegen.
 */
const KINDS: [RegExp, Record<Locale, string>][] = [
  [
    /^inquiry/,
    {
      de: 'Antwort auf eine Rückfrage von Stripe',
      en: 'reply to a question from Stripe',
      fr: 'réponse à une question de Stripe',
      it: 'risposta a una domanda di Stripe',
      es: 'respuesta a una pregunta de Stripe',
      pt: 'resposta a uma pergunta da Stripe',
      nl: 'antwoord op een vraag van Stripe',
    },
  ],
  [
    /address.*(document|verification)|documents?.*address/,
    {
      de: 'Adressnachweis',
      en: 'proof of address',
      fr: 'justificatif de domicile',
      it: 'prova di residenza',
      es: 'comprobante de domicilio',
      pt: 'comprovante de residência',
      nl: 'adresbewijs',
    },
  ],
  [
    /document|verification/,
    {
      de: 'Ausweis',
      en: 'ID document',
      fr: 'pièce d’identité',
      it: 'documento d’identità',
      es: 'documento de identidad',
      pt: 'documento de identidade',
      nl: 'identiteitsbewijs',
    },
  ],
  [
    /outbound_destination|external_account|bank/,
    {
      de: 'Bankverbindung',
      en: 'bank details',
      fr: 'coordonnées bancaires',
      it: 'coordinate bancarie',
      es: 'datos bancarios',
      pt: 'dados bancários',
      nl: 'bankgegevens',
    },
  ],
  [
    /terms_of_service|tos_acceptance/,
    {
      de: 'Bedingungen von Stripe annehmen',
      en: 'accept Stripe’s terms',
      fr: 'acceptation des conditions de Stripe',
      it: 'accettazione dei termini di Stripe',
      es: 'aceptación de las condiciones de Stripe',
      pt: 'aceitação dos termos da Stripe',
      nl: 'voorwaarden van Stripe accepteren',
    },
  ],
  [
    /address/,
    {
      de: 'Adresse',
      en: 'address',
      fr: 'adresse',
      it: 'indirizzo',
      es: 'dirección',
      pt: 'endereço',
      nl: 'adres',
    },
  ],
  [
    /date_of_birth|\bdob\b/,
    {
      de: 'Geburtsdatum',
      en: 'date of birth',
      fr: 'date de naissance',
      it: 'data di nascita',
      es: 'fecha de nacimiento',
      pt: 'data de nascimento',
      nl: 'geboortedatum',
    },
  ],
  [
    /given_name|surname|first_name|last_name/,
    { de: 'Name', en: 'name', fr: 'nom', it: 'nome', es: 'nombre', pt: 'nome', nl: 'naam' },
  ],
  [
    /phone/,
    {
      de: 'Telefonnummer',
      en: 'phone number',
      fr: 'numéro de téléphone',
      it: 'numero di telefono',
      es: 'número de teléfono',
      pt: 'número de telefone',
      nl: 'telefoonnummer',
    },
  ],
  [
    /email/,
    {
      de: 'E-Mail-Adresse',
      en: 'email address',
      fr: 'adresse e-mail',
      it: 'indirizzo e-mail',
      es: 'correo electrónico',
      pt: 'e-mail',
      nl: 'e-mailadres',
    },
  ],
  [
    /id_number|tax_id|nationalit/,
    {
      de: 'Angaben zur Person',
      en: 'personal details',
      fr: 'informations personnelles',
      it: 'dati personali',
      es: 'datos personales',
      pt: 'dados pessoais',
      nl: 'persoonsgegevens',
    },
  ],
  [
    /^defaults\.profile|business/,
    {
      de: 'Angaben zur Tätigkeit',
      en: 'details about your activity',
      fr: 'informations sur votre activité',
      it: 'informazioni sulla tua attività',
      es: 'datos de tu actividad',
      pt: 'dados da sua atividade',
      nl: 'gegevens over je activiteit',
    },
  ],
];
const OTHER = {
  de: 'weitere Angaben',
  en: 'further details',
  fr: 'autres informations',
  it: 'altre informazioni',
  es: 'más información',
  pt: 'mais informações',
  nl: 'overige gegevens',
};

/** Was noch fehlt, in Worten und ohne Wiederholung; Unbekanntes steht zuletzt. */
export function missingDetails(requirements: string[], locale: Locale) {
  const labels = requirements.map(
    (path) => (KINDS.find(([pattern]) => pattern.test(path))?.[1] ?? OTHER)[locale],
  );
  const unique = [...new Set(labels)];
  return [...unique.filter((l) => l !== OTHER[locale]), ...unique.filter((l) => l === OTHER[locale])];
}
