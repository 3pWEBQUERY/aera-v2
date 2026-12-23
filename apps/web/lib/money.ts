export { formatPrice } from '@aera/core/money';

/** Eingabe wie «7», «7.5» oder «7,50» in Rappen; null, wenn sie kein Betrag ist. */
export function parsePrice(input: string): number | null {
  const match = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}

/** Betrag für ein Eingabefeld: «7» oder «7.50». */
export const priceText = (minor: number) => (minor % 100 ? (minor / 100).toFixed(2) : String(minor / 100));
