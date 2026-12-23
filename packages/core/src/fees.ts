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
  /** Creator wirbt Creator (W-2): Anteil an der Plattformgebühr des geworbenen Creators. */
  referralBps: 2000,
} as const;

/** So lange gilt der Anteil nach der Anmeldung des geworbenen Creators. */
export const REFERRAL_MONTHS = 12;

/** Was von einem Betrag in Rappen nach der Plattformgebühr bleibt; die Gebühr wird kaufmännisch gerundet. */
export const afterFee = (minor: number, bps: number) => minor - Math.round((minor * bps) / 10_000);

/** Verteilt eine Zahlung. Die Plattformgebühr rechnet auf dem Betrag ohne Steuer (AN-1), der Rest gehört dem Creator. */
export function splitPayment(payment: { gross: number; tax: number; processingFee: number; feeBps: number }) {
  const { gross, tax, processingFee, feeBps } = payment;
  const platformFee = Math.round(((gross - tax) * feeBps) / 10_000);
  return { platformFee, creatorNet: gross - tax - processingFee - platformFee };
}
