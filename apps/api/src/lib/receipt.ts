import { vatPercent } from '@aera/core/vat';
import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';

const { resolve } = createRequire(import.meta.url);
/** Enthält auch Griechisch und Kyrillisch; ins PDF kommen nur die benutzten Zeichen. */
const FONT = resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
const BOLD = resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');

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
  const tag = locale === 'de' ? 'de-CH' : 'en-GB';
  const date = (at: Date) =>
    new Intl.DateTimeFormat(tag, { dateStyle: 'long', timeZone: 'Europe/Zurich' }).format(at);
  const money = (minor: number) =>
    `${receipt.currency} ${new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2 }).format(minor / 100)}`;

  const pdf = new PDFDocument({
    size: 'A4',
    margin: 56,
    lang: tag,
    info: { Title: `${t.title} ${receipt.number}`, Author: seller.name },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });
  const left = 56;
  const width = pdf.page.width - 2 * left;
  /** Text links, Wert rechts; lange Namen brechen um. */
  const row = (label: string, value: string, bold = false) => {
    const { y } = pdf;
    pdf.font(bold ? BOLD : FONT).fontSize(bold ? 12 : 10);
    pdf.text(value, left + width * 0.45, y, { width: width * 0.55, align: 'right' });
    const end = pdf.y;
    pdf.text(label, left, y, { width: width * 0.42 });
    pdf.y = Math.max(end, pdf.y) + 8;
  };
  const line = () => {
    pdf
      .moveTo(left, pdf.y + 4)
      .lineTo(left + width, pdf.y + 4)
      .lineWidth(0.5)
      .stroke('#c8ccd4');
    pdf.y += 18;
  };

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
  pdf.end();
  return done;
}
