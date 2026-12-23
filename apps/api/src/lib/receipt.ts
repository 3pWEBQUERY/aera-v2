import { vatPercent } from '@aera/core/vat';
import { BOLD, createSheet, FONT, pdfMoney, TAGS } from './pdf';

export interface Receipt {
  locale: 'de' | 'en';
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
};
const METHODS: Record<string, { de: string; en: string }> = {
  card: { de: 'Karte', en: 'Card' },
  apple_pay: { de: 'Apple Pay', en: 'Apple Pay' },
  google_pay: { de: 'Google Pay', en: 'Google Pay' },
  twint: { de: 'TWINT', en: 'TWINT' },
  sepa_debit: { de: 'Lastschrift', en: 'Direct debit' },
};

/** Beleg zu einer Zahlung als PDF, eine Seite A4 (F-5). */
export function renderReceipt(receipt: Receipt): Promise<Buffer> {
  const { locale, seller, vat, gross } = receipt;
  const t = texts[locale];
  const tag = TAGS[locale];
  const date = (at: Date) =>
    new Intl.DateTimeFormat(tag, { dateStyle: 'long', timeZone: 'Europe/Zurich' }).format(at);
  const money = pdfMoney(receipt.currency);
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
  row(t.method, METHODS[receipt.method]?.[locale] ?? receipt.method);
  line();
  row(receipt.item, money(gross));
  line();
  if (vat) {
    row(t.net, money(gross - vat.amount));
    row(t.vat(vatPercent(vat.rateBps)), money(vat.amount));
  }
  row(t.total, money(gross), true);
  if (receipt.refunds.length) {
    for (const refund of receipt.refunds) row(t.refund(date(refund.at)), `-${money(refund.amount)}`);
    const back = receipt.refunds.reduce((sum, r) => sum + r.amount, 0);
    row(t.rest, money(gross - back), true);
    if (vat && back < gross) {
      // Gerundet wie im Kontobuch.
      const left = vat.amount - Math.round((vat.amount * back) / gross);
      row(t.restVat(vatPercent(vat.rateBps)), money(left));
    }
  }
  return finish();
}
