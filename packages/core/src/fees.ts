/**
 * Gebührenmodell aus PRD v2, Abschnitt 9, in Basispunkten und Rappen. Diese Werte sind für Texte und
 * Beispielrechnungen. Was eine Zahlung kostet, bestimmt die Tabelle `fee_rules`.
 */
export const FEES = {
  standardBps: 500,
  proBps: 200,
  proMonthlyMinor: 3900,
  /** Vergleichswert der Beispielrechnung: 10 %. */
  comparisonBps: 1000,
} as const;

/** Was von einem Betrag in Rappen nach der Plattformgebühr bleibt; die Gebühr wird kaufmännisch gerundet. */
export const afterFee = (minor: number, bps: number) => minor - Math.round((minor * bps) / 10_000);
