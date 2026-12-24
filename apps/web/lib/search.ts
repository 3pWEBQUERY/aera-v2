/** Kleinschreibung ohne Akzente, damit «cafe» auch «Café» findet. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase();

export const SEARCH_MIN = 2;

/** Ob jedes Wort der Suche irgendwo im Text vorkommt. */
export function matches(query: string, ...texts: string[]) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const text = plain(texts.join(' '));
  return words.length > 0 && words.every((word) => text.includes(word));
}
