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

/** Zerlegt einen Text in Stücke, damit die gesuchten Wörter darin hervorstehen. */
export function marked(query: string, text: string): { text: string; hit: boolean }[] {
  const letters = [...text];
  // Ohne Akzente kann ein Zeichen verschwinden oder länger werden; `from` merkt sich, woher es kam.
  const from: number[] = [];
  let all = '';
  letters.forEach((letter, at) => {
    const bare = plain(letter);
    all += bare;
    for (let i = 0; i < bare.length; i++) from.push(at);
  });
  const hits = new Set<number>();
  for (const word of plain(query).split(/\s+/).filter(Boolean))
    for (let at = all.indexOf(word); at >= 0; at = all.indexOf(word, at + word.length))
      for (let i = at; i < at + word.length; i++) hits.add(from[i]!);
  const parts: { text: string; hit: boolean }[] = [];
  letters.forEach((letter, at) => {
    const last = parts.at(-1);
    if (last?.hit === hits.has(at)) last.text += letter;
    else parts.push({ text: letter, hit: hits.has(at) });
  });
  return parts;
}
