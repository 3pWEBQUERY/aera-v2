/** Bereiche des Kontos in der Reihenfolge der Liste. Der Schlüssel steht in der Adresse: «/konto/geraete». */
export const ACCOUNT_SECTIONS = [
  'profil',
  'darstellung',
  'benachrichtigungen',
  'sicherheit',
  'geraete',
  'zahlungsarten',
  'datenschutz',
  'seite',
] as const;
export type AccountSection = (typeof ACCOUNT_SECTIONS)[number];

/** Bereich zum Teil der Adresse nach «/konto»; null, wenn keiner gewählt ist oder es ihn nicht gibt. */
export const accountSection = (value: string | undefined) =>
  ACCOUNT_SECTIONS.find((section) => section === value) ?? null;
