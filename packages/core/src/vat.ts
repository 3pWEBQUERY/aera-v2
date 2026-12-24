/*
 * Ausgeschaltet, solange VAT_NUMBER leer ist: Ovateo weist MWST erst ab CHF 100'000 Umsatz aus.
 * Danach: Schweizer MWST, in jedem Preis enthalten (AN-2). Verkäuferin ist die Plattform, darum steuert sie die ganze Zahlung ab.
 * Annahmen bis zur Bestätigung durch die Treuhand, alle hier an einer Stelle:
 * - Der Normalsatz gilt für jede Zahlung, auch für Trinkgeld.
 * - Massgebend ist der Wohnort des Fans. Ohne Angabe gilt die Schweiz; im Ausland fällt keine Schweizer MWST an.
 *   Die Steuer anderer Länder ist noch nicht gebaut.
 */

/** Liechtenstein gehört zum Mehrwertsteuergebiet der Schweiz. */
const INLAND = ['CH', 'LI'];

export interface Vat {
  country: string;
  rateBps: number;
  number: string;
}

/**
 * MWST auf Zahlungen aus diesem Land. Ohne MWST-Nummer gibt es keine; wer sie vorher ausweist, schuldet sie trotzdem
 * (Art. 27 MWSTG).
 */
export function vatFor(
  env: { VAT_NUMBER?: string; VAT_RATE_BPS: number },
  country: string | null | undefined,
): Vat | null {
  const home = country ?? 'CH';
  if (!env.VAT_NUMBER || !INLAND.includes(home)) return null;
  return { country: home, rateBps: env.VAT_RATE_BPS, number: env.VAT_NUMBER };
}

/** Steuer, die in einem Betrag steckt, auf den Rappen gerundet. */
export const includedVat = (gross: number, rateBps: number) =>
  Math.round((gross * rateBps) / (10_000 + rateBps));

export const vatPercent = (rateBps: number) => `${rateBps / 100}\u00a0%`;
