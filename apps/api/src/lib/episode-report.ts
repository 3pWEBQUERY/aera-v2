import { formatPrice } from '@aera/core/money';
import { creatorUrl } from '@aera/core/page';
import type { reportData } from './episode-partners';
import { BOLD, FONT, createSheet } from './pdf';

export function episodeReport(data: Awaited<ReturnType<typeof reportData>>, origin: string, de: boolean) {
  const title = de ? 'Folgenbericht' : 'Episode report';
  const { pdf, finish } = createSheet({ title, author: 'Ovateo', lang: de ? 'de' : 'en' });
  const ink = '#171c38',
    muted = '#475275',
    accent = '#384bbb';
  const link = creatorUrl(origin, data.handle) + '/serie/' + data.id;
  const stamp = (date: Date) => date.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const { votes, completed, saved, goal, impressions, clicks, active } = data.totals;
  const numbers = new Intl.NumberFormat(de ? 'de-CH' : 'en');
  const left = 44,
    width = pdf.page.width - 2 * left;
  pdf.rect(0, 0, pdf.page.width, 112).fill(ink);
  pdf
    .font(BOLD)
    .fillColor('#ccd1ff')
    .fontSize(11)
    .text('OVATEO    /    ' + title.toUpperCase(), left, 31);
  pdf
    .fillColor('#ffffff')
    .fontSize(20)
    .text('@' + data.handle, left, 57, { width, height: 49, ellipsis: true });
  function field(label: string, value: string, y: number, size: number) {
    pdf.font(BOLD).fontSize(10).fillColor(accent).text(label.toUpperCase(), left, y);
    pdf
      .fillColor(ink)
      .fontSize(size)
      .text(value, left, y + 20, { width, height: 81, ellipsis: true, lineGap: 1 });
  }
  field(de ? 'Bezahlte Partnerschaft mit' : 'Paid partnership with', data.brand, 144, 17);
  field(de ? 'Kampagne' : 'Campaign', data.campaign, 230, 16);
  field(de ? 'Folge' : 'Episode', data.title, 326, 18);
  pdf
    .font(FONT)
    .fontSize(10)
    .fillColor(muted)
    .text((de ? 'Freigegeben am ' : 'Approved on ') + stamp(data.approved), left, 430);
  const metrics: [string, number | null][] = [
    [de ? 'Stimmen' : 'Votes', votes],
    [de ? 'Gespeichert' : 'Saves', saved],
    [de ? 'Abschlüsse' : 'Completions', completed],
  ];
  const cell = (width - 18) / 3;
  for (const [i, [label, value]] of metrics.entries()) {
    const x = left + i * (cell + 9);
    pdf.roundedRect(x, 466, cell, 82, 9).fill('#eef0fa');
    pdf
      .font(FONT)
      .fontSize(10)
      .fillColor(muted)
      .text(label, x + 13, 480);
    pdf
      .font(BOLD)
      .fontSize(19)
      .fillColor(ink)
      .text(value === null ? '–' : numbers.format(value), x + 13, 502);
  }
  if (goal && completed !== null) {
    pdf
      .font(BOLD)
      .fontSize(11)
      .fillColor(ink)
      .text(
        (de ? 'Community-Ziel' : 'Community goal') +
          '    ' +
          numbers.format(completed) +
          ' / ' +
          numbers.format(goal),
        left,
        571,
      );
    pdf.roundedRect(left, 595, width, 7, 3).fill('#e3e6f4');
    if (completed) pdf.rect(left, 595, width * Math.min(completed / goal, 1), 7).fill(accent);
  }
  const summary = [
    (de ? 'Einblendungen ' : 'Impressions ') + numbers.format(impressions),
    ...(clicks === null ? [] : [(de ? 'Klicks ' : 'Clicks ') + numbers.format(clicks)]),
    ...(clicks
      ? [(de ? 'Je Klick ' : 'Per click ') + formatPrice(Math.round(data.amount / clicks), data.currency)]
      : []),
    (de ? 'Aktive Konten ' : 'Active accounts ') + numbers.format(active),
  ];
  pdf.font(BOLD).fontSize(10).fillColor(ink).text(summary.join('   ·   '), left, 614, { width });
  pdf
    .font(FONT)
    .fontSize(9)
    .fillColor(muted)
    .text(
      de
        ? 'Einblendungen und Klicks ab Freigabe inkl. Mehrfachaufrufen. Kosten pro Klick auf Basis des ersten Paketpreises. Aktive Konten mit Stimme oder Speicherung zählen einmal. Alle Interaktionen der Folge inkl. der Zeit vor Freigabe, Speicherungen und Abschlüsse nur für die aktuelle Anleitung. Ein Strich steht für fehlende Werte.'
        : 'Impressions and clicks since approval may include repeat visits. Cost per click uses the first package price. Accounts voting or saving count once. Episode activity includes the time before approval. Saves and completions refer to the current guide. A dash means unavailable.',
      left,
      647,
      { width, lineGap: 3 },
    );
  pdf
    .font(BOLD)
    .fontSize(11)
    .fillColor(accent)
    .text(de ? 'Folge auf Ovateo öffnen' : 'View episode on Ovateo', left, 715, { link, underline: true });
  pdf
    .font(FONT)
    .fontSize(9)
    .fillColor(muted)
    .text((de ? 'Stand · ' : 'As of · ') + stamp(new Date()), left, 753);
  return finish();
}
