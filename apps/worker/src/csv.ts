export type Cell = string | number | null | undefined;

/**
 * Tabelle für Excel, Numbers und Google Sheets: Strichpunkte und die Kennung am Anfang, damit Umlaute stimmen. Texte
 * stammen auch von Fremden; beginnt einer wie eine Formel, macht ihn der Apostroph zu reinem Text.
 */
export function toCsv(head: string[], rows: Cell[][]) {
  const cell = (value: Cell) => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number') return String(value);
    const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return Buffer.from(`\uFEFF${[head, ...rows].map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`);
}
