/** Hängt eine Zahl an, wenn es die Adresse schon gibt. Der Aufrufer sorgt dafür, dass niemand gleichzeitig schreibt. */
export async function uniqueSlug(wanted: string, find: (prefix: string) => Promise<{ slug: string }[]>) {
  const used = new Set((await find(wanted)).map((row) => row.slug));
  if (!used.has(wanted)) return wanted;
  let n = 2;
  while (used.has(`${wanted}-${n}`)) n += 1;
  return `${wanted}-${n}`;
}
