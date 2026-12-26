export const LEGAL_PAGES = ['impressum', 'datenschutz', 'inhaltsrichtlinie', 'nutzungsbedingungen'] as const;
export type LegalPage = (typeof LEGAL_PAGES)[number];

/** Name und Adresse kommen wie in der Kasse aus der Umgebung. */
export interface Operator {
  name: string;
  address?: string;
  vatNumber?: string;
  email: string;
  site: string;
}

/** Ein Absatz, eine Liste oder eine Tabelle mit Kopfzeile. Links stehen als [Text](Adresse) im Text. */
export type LegalBlock = string | { list: string[] } | { table: [string, string][] };
export interface LegalText {
  title: string;
  lead: string;
  sections: { title: string; body: LegalBlock[] }[];
}
export interface LegalTexts {
  contents: string;
  updated: string;
  others: string;
  names: Record<LegalPage, string>;
  pages: Record<LegalPage, LegalText>;
}

/** Dieselben Anbieterangaben im Impressum, in der Datenschutzerklärung und im Vertrag. */
export function legalTexts(
  render: (details: { operator: string; imprint: string[]; contact: string }) => LegalTexts,
) {
  return ({ name, address, vatNumber, email, site }: Operator): LegalTexts =>
    render({
      operator: [name, address].filter(Boolean).join(', '),
      imprint: [name, ...(address ? [address] : []), ...(vatNumber ? [vatNumber] : []), `[${site}](${site})`],
      contact: `[${email}](mailto:${email})`,
    });
}
