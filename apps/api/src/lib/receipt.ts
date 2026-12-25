import { formatLocale, type PageLocale } from '@aera/core/translation';
import { BOLD, createSheet, FONT, pdfMoney } from './pdf';

export interface Receipt {
  locale: PageLocale;
  number: string;
  paidAt: Date;
  seller: { name: string; address: string | null };
  buyer: string;
  creator: string;
  item: string;
  method: string;
  currency: string;
  gross: number;
  vat: { amount: number; rateBps: number; number: string | null } | null;
  refunds: { amount: number; at: Date }[];
}

const texts = {
  de: {
    title: 'Beleg',
    number: 'Belegnummer',
    date: 'Bezahlt am',
    buyer: 'Käufer',
    creator: 'Angebot von',
    method: 'Zahlungsart',
    net: 'Betrag ohne MWST',
    vat: (rate: string) => `MWST ${rate}`,
    restVat: (rate: string) => `Darin enthalten: MWST ${rate}`,
    total: 'Total',
    refund: (date: string) => `Erstattet am ${date}`,
    rest: 'Verbleibender Betrag',
  },
  en: {
    title: 'Receipt',
    number: 'Receipt number',
    date: 'Paid on',
    buyer: 'Buyer',
    creator: 'Offered by',
    method: 'Payment method',
    net: 'Amount excluding VAT',
    vat: (rate: string) => `VAT ${rate}`,
    restVat: (rate: string) => `Includes VAT ${rate}`,
    total: 'Total',
    refund: (date: string) => `Refunded on ${date}`,
    rest: 'Remaining amount',
  },
  es: {
    title: 'Recibo',
    number: 'Número de recibo',
    date: 'Fecha de pago',
    buyer: 'Comprador',
    creator: 'Oferta de',
    method: 'Método de pago',
    net: 'Importe sin IVA',
    vat: (rate: string) => `IVA ${rate}`,
    restVat: (rate: string) => `IVA incluido ${rate}`,
    total: 'Total',
    refund: (date: string) => `Reembolso del ${date}`,
    rest: 'Importe restante',
  },
  fr: {
    title: 'Reçu',
    number: 'Numéro du reçu',
    date: 'Payé le',
    buyer: 'Acheteur',
    creator: 'Proposé par',
    method: 'Moyen de paiement',
    net: 'Montant hors TVA',
    vat: (rate: string) => `TVA ${rate}`,
    restVat: (rate: string) => `Dont TVA à ${rate}`,
    total: 'Total',
    refund: (date: string) => `Remboursé le ${date}`,
    rest: 'Montant restant',
  },
  it: {
    title: 'Ricevuta',
    number: 'Numero ricevuta',
    date: 'Data del pagamento',
    buyer: 'Acquirente',
    creator: 'Offerto da',
    method: 'Metodo di pagamento',
    net: 'Importo IVA esclusa',
    vat: (rate: string) => `IVA ${rate}`,
    restVat: (rate: string) => `Di cui IVA al ${rate}`,
    total: 'Totale',
    refund: (date: string) => `Rimborso del ${date}`,
    rest: 'Importo residuo',
  },
  nl: {
    title: 'Betalingsbewijs',
    number: 'Bewijsnummer',
    date: 'Betaald op',
    buyer: 'Koper',
    creator: 'Aangeboden door',
    method: 'Betaalmethode',
    net: 'Bedrag exclusief btw',
    vat: (rate: string) => `Btw ${rate}`,
    restVat: (rate: string) => `Waarvan btw ${rate}`,
    total: 'Totaal',
    refund: (date: string) => `Terugbetaald op ${date}`,
    rest: 'Resterend bedrag',
  },
  pt: {
    title: 'Recibo',
    number: 'Número do recibo',
    date: 'Data de pagamento',
    buyer: 'Comprador',
    creator: 'Oferta de',
    method: 'Método de pagamento',
    net: 'Montante sem IVA',
    vat: (rate: string) => `IVA ${rate}`,
    restVat: (rate: string) => `IVA incluído a ${rate}`,
    total: 'Total',
    refund: (date: string) => `Reembolso em ${date}`,
    rest: 'Montante restante',
  },
};
const METHODS: Record<string, string | Record<PageLocale, string>> = {
  card: { de: 'Karte', en: 'Card', es: 'Tarjeta', fr: 'Carte', it: 'Carta', nl: 'Kaart', pt: 'Cartão' },
  apple_pay: 'Apple Pay',
  google_pay: 'Google Pay',
  twint: 'TWINT',
  sepa_debit: {
    de: 'Lastschrift',
    en: 'Direct debit',
    es: 'Domiciliación bancaria',
    fr: 'Prélèvement automatique',
    it: 'Addebito diretto',
    nl: 'Automatische incasso',
    pt: 'Débito direto',
  },
};

/** Beleg zu einer Zahlung als PDF, eine Seite A4 (F-5). */
export function renderReceipt(receipt: Receipt): Promise<Buffer> {
  const { locale, seller, vat, gross } = receipt;
  const t = texts[locale];
  const tag = formatLocale(locale);
  const date = (at: Date) =>
    new Intl.DateTimeFormat(tag, { dateStyle: 'long', timeZone: 'Europe/Zurich' }).format(at);
  const money = pdfMoney(receipt.currency, locale);
  const { pdf, row, line, finish } = createSheet({
    lang: tag,
    title: `${t.title} ${receipt.number}`,
    author: seller.name,
  });

  pdf.font(BOLD).fontSize(12).text(seller.name);
  if (seller.address) pdf.font(FONT).fontSize(10).text(seller.address);
  if (vat?.number) pdf.font(FONT).fontSize(10).text(vat.number);
  pdf.moveDown(3).font(BOLD).fontSize(22).text(t.title).moveDown(1);
  row(t.number, receipt.number);
  row(t.date, date(receipt.paidAt));
  row(t.buyer, receipt.buyer);
  row(t.creator, receipt.creator);
  const method = METHODS[receipt.method];
  row(t.method, typeof method === 'string' ? method : (method?.[locale] ?? receipt.method));
  line();
  row(receipt.item, money(gross));
  line();
  const rate =
    vat &&
    new Intl.NumberFormat(tag, { style: 'percent', maximumFractionDigits: 2 }).format(vat.rateBps / 10000);
  if (vat && rate) {
    row(t.net, money(gross - vat.amount));
    row(t.vat(rate), money(vat.amount));
  }
  row(t.total, money(gross), true);
  if (receipt.refunds.length) {
    for (const refund of receipt.refunds) row(t.refund(date(refund.at)), `-${money(refund.amount)}`);
    const back = receipt.refunds.reduce((sum, r) => sum + r.amount, 0);
    row(t.rest, money(gross - back), true);
    if (vat && rate && back < gross) {
      // Gerundet wie im Kontobuch.
      const left = vat.amount - Math.round((vat.amount * back) / gross);
      row(t.restVat(rate), money(left));
    }
  }
  return finish();
}
