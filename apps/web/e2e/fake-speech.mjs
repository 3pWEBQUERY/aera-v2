/** Nachbildung der Spracherkennung (transcribe.js): eine Minute mit sechs Sätzen, unabhängig vom Ton. */
const text =
  'Jeden Morgen setze ich mich hin und zeichne fünf Minuten. Einfach drauflos, ohne Plan und ohne Ziel, nur für mich. Das hat meine Arbeit mehr verändert als jeder Kurs.';
const words = Array.from({ length: 2 }, () => text.split(' ')).flat();
const step = 60_000 / words.length;
console.log(
  JSON.stringify({
    done_ms: 60_000,
    words: words.map((word, i) => ({
      from: Math.round(i * step),
      to: Math.round(i * step + step * 0.8),
      text: word,
    })),
  }),
);
