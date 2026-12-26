import { formatLocale, type PageLocale } from '@aera/core/translation';
import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';

const { resolve } = createRequire(import.meta.url);
/** Enthält auch Griechisch und Kyrillisch; ins PDF kommen nur die benutzten Zeichen. */
export const FONT = resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
export const BOLD = resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');
const LEFT = 56;

export const pdfMoney = (currency: string, locale: PageLocale) => {
  const amounts = new Intl.NumberFormat(formatLocale(locale), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return (minor: number) => `${currency} ${amounts.format(minor / 100)}`;
};

/** Die fertige Datei, sobald `end` aufgerufen ist. */
export const collect = (pdf: InstanceType<typeof PDFDocument>) =>
  new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });

/** Eine Seite A4 mit Zeilen: Text links, Wert rechts. `finish` ergibt die Datei. */
export function createSheet({
  lang,
  title,
  author,
  compact = false,
  bufferPages = false,
}: {
  lang: string;
  title: string;
  author: string;
  compact?: boolean;
  bufferPages?: boolean;
}) {
  const pdf = new PDFDocument({
    size: 'A4',
    margin: LEFT,
    lang,
    bufferPages,
    info: { Title: title, Author: author },
  });
  const done = collect(pdf);
  const width = pdf.page.width - 2 * LEFT;
  return {
    pdf,
    /** Lange Namen brechen um. */
    row(label: string, value: string, bold = false) {
      const { y } = pdf;
      pdf.font(bold ? BOLD : FONT).fontSize(bold ? 12 : 10);
      pdf.text(value, LEFT + width * 0.45, y, { width: width * 0.55, align: 'right' });
      const end = pdf.y;
      pdf.text(label, LEFT, y, { width: width * 0.42 });
      pdf.y = Math.max(end, pdf.y) + (compact ? 3 : 8);
    },
    line() {
      pdf
        .moveTo(LEFT, pdf.y + 4)
        .lineTo(LEFT + width, pdf.y + 4)
        .lineWidth(0.5)
        .stroke('#c8ccd4');
      pdf.y += compact ? 12 : 18;
    },
    finish() {
      pdf.end();
      return done;
    },
  };
}
