import { formatLocale, PAGE_LOCALES } from '@aera/core/translation';
import { it, expect } from 'vitest';
import { renderCertificate } from '../src/lib/certificate';
import { renderReceipt } from '../src/lib/receipt';
import { renderStatement } from '../src/lib/statement';
import { pdfMoney } from '../src/lib/pdf';

it.each(PAGE_LOCALES)('erstellt einseitige Dokumente mit Sprachkennung %s', async (locale) => {
  const seller = { name: 'Ovateo', address: 'Via Roma 12\n6600 Locarno\nCH' };
  const creator = 'Andréa García',
    currency = 'CHF',
    holder = 'François Müller',
    course = 'Fotografia e creatività',
    date = new Date('2026-09-25T10:00Z');
  const sales =
    'subscription post product tip paid_message request booking group_session question message_unlock gift course bundle pass'
      .split(' ')
      .map((kind) => ({ kind, count: 5, gross_minor: 10000 }));
  const files = await Promise.all([
    renderStatement({
      locale,
      issuer: seller,
      creator,
      currency,
      periodStart: '2026-09-01',
      totals: {
        sales,
        gross_minor: 140000,
        processing_fee_minor: 3000,
        platform_fee_minor: 1500,
        tax_minor: 7000,
        net_minor: 128500,
        returned_gross_minor: 1050,
        returned_net_minor: 1000,
        shared_minor: 500,
        received_minor: 600,
        referral_minor: 1500,
        transferred_minor: 130000,
      },
    }),
    renderReceipt({
      locale,
      number: 'OV-234567',
      seller,
      creator,
      buyer: holder,
      currency,
      paidAt: date,
      item: course,
      method: 'sepa_debit',
      gross: 123456,
      vat: { number: 'CHE-123.456.789', rateBps: 810, amount: 9251 },
      refunds: [{ at: date, amount: 1845 }],
    }),
    renderCertificate({
      locale,
      number: 'OE-2026-008',
      holder,
      course,
      creator,
      issuedAt: date,
      timeZone: 'Europe/Zurich',
      color: '#346fce',
      platform: 'Ovateo',
    }),
  ]);
  for (const file of files) {
    const pdf = file.toString('latin1');
    expect(pdf).toContain(`/Lang (${formatLocale(locale)})`);
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);
  }
  expect(pdfMoney(currency, locale)(1234)).toBe(
    locale === 'de' || locale === 'en' ? 'CHF 12.34' : 'CHF 12,34',
  );
});
