/** «CHF 7» oder «CHF 7.50», mit festem Leerzeichen. */
export function formatPrice(minor: number, currency = 'CHF') {
  const digits = minor % 100 === 0 ? 0 : 2;
  return `${currency}\u00a0${new Intl.NumberFormat('de-CH', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(minor / 100)}`;
}
