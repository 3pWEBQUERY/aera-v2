/** Dauer oder Stelle in einem Video, etwa «1:05» oder «1:02:05». */
export function clock(ms: number) {
  const all = Math.round(ms / 1000);
  const [hours, minutes, seconds] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
  const two = (value: number) => String(value).padStart(2, '0');
  return hours ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
}

/** Stelle auf eine Zehntelsekunde genau, zum Bearbeiten: «1:05.3». */
export function exactClock(ms: number) {
  const tenths = Math.round(ms / 100);
  return `${clock(Math.floor(tenths / 10) * 1000)}.${tenths % 10}`;
}

/** Liest «1:05.3», «1:02:05» oder «65,3» in Millisekunden. Null, wenn es keine Zeit ist. */
export function parseClock(text: string): number | null {
  const [, front = '', seconds] = /^((?:\d{1,3}:){0,2})(\d{1,4}(?:[.,]\d{1,3})?)$/.exec(text.trim()) ?? [];
  if (!seconds) return null;
  const minutes = front
    .split(':')
    .filter(Boolean)
    .reduce((sum, part) => sum * 60 + Number(part), 0);
  const last = Number(seconds.replace(',', '.'));
  if (front && last >= 60) return null;
  return Math.round((minutes * 60 + last) * 1000);
}
