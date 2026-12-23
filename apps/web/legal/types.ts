export const LEGAL_PAGES = ['impressum', 'datenschutz', 'inhaltsrichtlinie', 'nutzungsbedingungen'] as const;
export type LegalPage = (typeof LEGAL_PAGES)[number];

/** Angaben der Betreiberin. Name und Adresse kommen aus der Umgebung und stehen nie im Repository. */
export interface Operator {
  name?: string;
  address?: string;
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
  draft: string;
  updated: string;
  others: string;
  names: Record<LegalPage, string>;
  pages: Record<LegalPage, LegalText>;
}
