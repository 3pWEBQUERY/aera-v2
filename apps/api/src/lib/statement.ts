import { lastDay, statementResult, type StatementTotals } from '@aera/db/statements';
import { BOLD, createSheet, FONT, pdfMoney, TAGS } from './pdf';

export interface StatementSheet {
  locale: 'de' | 'en';
  issuer: { name: string; address: string | null };
  creator: string;
  /** Erster Tag des Monats, JJJJ-MM-TT. */
  periodStart: string;
  currency: string;
  totals: StatementTotals;
}

const texts = {
  de: {
    title: 'Monatsabrechnung',
    creator: 'Für',
    period: 'Zeitraum',
    sales: 'Verkäufe',
    kinds: {
      subscription: 'Mitgliedschaften',
      post: 'Einzelne Beiträge',
      product: 'Digitale Produkte',
      tip: 'Trinkgeld',
      paid_message: 'Bezahlte Nachrichten',
      request: 'Wunsch-Anfragen',
      booking: 'Video-Calls',
      group_session: 'Gruppen-Sessions',
      question: 'Bezahlte Fragen',
      message_unlock: 'Bezahlte Anhänge',
      gift: 'Geschenke',
      course: 'Kurse',
      bundle: 'Bundles',
      pass: 'Zeitpässe',
    } as Record<string, string>,
    other: 'Anderes',
    gross: 'Total Verkäufe',
    processing: 'Gebühren für die Zahlung',
    platform: 'Gebühr der Plattform',
    tax: 'MWST',
    net: 'Dein Anteil an den Verkäufen',
    returned: 'Erstattungen und Rückbuchungen',
    returnedGross: 'An Fans zurückgezahlt',
    returnedNet: 'Davon aus deinem Anteil',
    referral: 'Dein Anteil für geworbene Creator',
    shared: 'An andere weitergegeben',
    received: 'Anteile von anderen Seiten',
    result: 'Dein Anteil in diesem Monat',
    transferred: 'Auf dein Auszahlungskonto überwiesen',
    note: 'Erstattungen zählen in dem Monat, in dem sie geschehen. Überweisungen folgen einige Tage nach dem Verkauf, darum weichen sie vom Anteil ab. Die Tage gelten in Schweizer Zeit.',
  },
  en: {
    title: 'Monthly statement',
    creator: 'For',
    period: 'Period',
    sales: 'Sales',
    kinds: {
      subscription: 'Memberships',
      post: 'Single posts',
      product: 'Digital products',
      tip: 'Tips',
      paid_message: 'Paid messages',
      request: 'Requests',
      booking: 'Video calls',
      group_session: 'Group sessions',
      question: 'Paid questions',
      message_unlock: 'Paid attachments',
      gift: 'Gifts',
      course: 'Courses',
      bundle: 'Bundles',
      pass: 'Passes',
    } as Record<string, string>,
    other: 'Other',
    gross: 'Total sales',
    processing: 'Payment fees',
    platform: 'Platform fee',
    tax: 'VAT',
    net: 'Your share of sales',
    returned: 'Refunds and chargebacks',
    returnedGross: 'Paid back to fans',
    returnedNet: 'Of which from your share',
    referral: 'Your share for referred creators',
    shared: 'Shared with others',
    received: 'Shares from other pages',
    result: 'Your share this month',
    transferred: 'Transferred to your payout account',
    note: 'Refunds count in the month they happen. Transfers follow a few days after a sale, so they differ from your share. Days are in Swiss time.',
  },
};

/** Monatsabrechnung als PDF, eine Seite A4 (ST-5). */
export function renderStatement({ locale, issuer, creator, periodStart, currency, totals }: StatementSheet) {
  const t = texts[locale];
  const money = pdfMoney(currency);
  const minus = (minor: number) => (minor ? money(-minor) : money(0));
  const day = (date: string) =>
    new Intl.DateTimeFormat(TAGS[locale], { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date));
  const { pdf, row, line, finish } = createSheet({
    lang: TAGS[locale],
    title: `${t.title} ${periodStart.slice(0, 7)}`,
    author: issuer.name,
  });
  const heading = (text: string) => pdf.font(BOLD).fontSize(12).text(text, 56).moveDown(0.6);

  pdf.font(BOLD).fontSize(12).text(issuer.name);
  if (issuer.address) pdf.font(FONT).fontSize(10).text(issuer.address);
  pdf.moveDown(3).font(BOLD).fontSize(22).text(t.title).moveDown(1);
  row(t.creator, creator);
  row(t.period, `${day(periodStart)} – ${day(lastDay(periodStart))}`);
  line();
  heading(t.sales);
  for (const { kind, count, gross_minor } of totals.sales)
    row(`${t.kinds[kind] ?? t.other} (${count})`, money(gross_minor));
  row(t.gross, money(totals.gross_minor), true);
  row(t.processing, minus(totals.processing_fee_minor));
  row(t.platform, minus(totals.platform_fee_minor));
  if (totals.tax_minor) row(t.tax, minus(totals.tax_minor));
  row(t.net, money(totals.net_minor), true);
  if (totals.returned_gross_minor || totals.returned_net_minor) {
    line();
    heading(t.returned);
    row(t.returnedGross, minus(totals.returned_gross_minor));
    row(t.returnedNet, minus(totals.returned_net_minor));
  }
  line();
  if (totals.referral_minor) row(t.referral, money(totals.referral_minor));
  if (totals.shared_minor) row(t.shared, minus(totals.shared_minor));
  if (totals.received_minor) row(t.received, money(totals.received_minor));
  row(t.result, money(statementResult(totals)), true);
  row(t.transferred, money(totals.transferred_minor));
  pdf.moveDown(2).font(FONT).fontSize(8.5).fillColor('#5b616d').text(t.note, 56);
  return finish();
}
