import PDFDocument from 'pdfkit';
import { BOLD, collect, FONT, TAGS } from './pdf';

const texts = {
  de: {
    title: 'Zertifikat',
    holder: 'Dieses Zertifikat bestätigt, dass',
    done: 'den folgenden Kurs vollständig abgeschlossen hat:',
    by: (creator: string) => `Ein Kurs von ${creator}`,
    issued: 'Ausgestellt am',
    number: 'Nummer',
  },
  en: {
    title: 'Certificate',
    holder: 'This certifies that',
    done: 'has completed the following course in full:',
    by: (creator: string) => `A course by ${creator}`,
    issued: 'Issued on',
    number: 'Number',
  },
};

export interface CertificateSheet {
  locale: 'de' | 'en';
  number: string;
  holder: string;
  course: string;
  creator: string;
  issuedAt: Date;
  timeZone: string;
  /** Farbe der Seite des Creators. */
  color: string;
  platform: string;
}

/** Abschluss-Zertifikat als PDF, eine Seite A4 quer (K-2). */
export function renderCertificate(sheet: CertificateSheet) {
  const t = texts[sheet.locale];
  const pdf = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margin: 72,
    lang: TAGS[sheet.locale],
    info: { Title: `${t.title}: ${sheet.course}`, Author: sheet.creator },
  });
  const done = collect(pdf);
  const { width, height } = pdf.page;
  const inner = width - 2 * 96;
  /** Zeile in der Mitte, so gross wie möglich und nie höher als vorgesehen. */
  const centered = (text: string, y: number, font: string, size: number, most: number, color = '#15181e') => {
    pdf.font(font).fillColor(color);
    let fit = size;
    while (fit > 9 && pdf.fontSize(fit).heightOfString(text, { width: inner }) > most) fit -= 1;
    pdf.fontSize(fit).text(text, 96, y, { width: inner, height: most, align: 'center', ellipsis: true });
  };

  pdf
    .rect(28, 28, width - 56, height - 56)
    .lineWidth(1)
    .stroke('#c8ccd4');
  pdf.rect(28, 28, width - 56, 10).fill(sheet.color);
  centered(t.title, 84, BOLD, 34, 44);
  centered(t.holder, 152, FONT, 12, 18, '#5b616d');
  centered(sheet.holder, 180, BOLD, 28, 70);
  centered(t.done, 262, FONT, 12, 18, '#5b616d');
  centered(sheet.course, 290, BOLD, 22, 84);
  centered(t.by(sheet.creator), 386, FONT, 12, 36, '#5b616d');

  const date = new Intl.DateTimeFormat(TAGS[sheet.locale], {
    dateStyle: 'long',
    timeZone: sheet.timeZone,
  }).format(sheet.issuedAt);
  const foot = height - 104;
  pdf
    .moveTo(96, foot - 14)
    .lineTo(width - 96, foot - 14)
    .lineWidth(0.5)
    .stroke('#c8ccd4');
  pdf.font(FONT).fontSize(10).fillColor('#5b616d');
  pdf.text(`${t.issued} ${date}`, 96, foot, { width: inner / 2 });
  pdf.text(`${t.number} ${sheet.number}`, 96 + inner / 2, foot, { width: inner / 2, align: 'right' });
  pdf.fontSize(8.5).text(sheet.platform, 96, foot + 18, { width: inner, align: 'center' });
  pdf.end();
  return done;
}
