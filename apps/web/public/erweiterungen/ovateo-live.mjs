// Ovateo Live · OBS-Textquelle. Node.js 22+, keine zusätzlichen Pakete.
// OVATEO_KEY als Umgebungsvariable setzen. Nur das Leserecht „Folgen“ ist nötig.
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

export async function liveTitle(key, request = fetch) {
  const response = await request('https://ovateo.com/v1/extensions/feed', {
    headers: { Authorization: 'Bearer ' + key },
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error('Feed nicht verfügbar');
  const feed = await response.json();
  if (feed.version !== 1 || !Array.isArray(feed.episodes)) return null;
  const episode = feed.episodes.find((item) => item.live === true);
  return episode ? episode.title.replace(/\s+/gu, ' ').trim() : '';
}

async function run() {
  const key = process.env.OVATEO_KEY;
  if (!key) throw new Error('Die Umgebungsvariable OVATEO_KEY fehlt.');
  const folder = join(homedir(), '.ovateo');
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const file = join(folder, 'live.txt');
  let last;
  async function display(text) {
    if (last === text) return;
    const temporary = file + '.' + process.pid;
    await writeFile(temporary, text, { mode: 0o600, flag: 'wx' });
    await rename(temporary, file);
    last = text;
  }
  const stop = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stop.abort());
  await display('');
  console.log('OBS · Text aus Datei lesen → ' + file);
  try {
    while (!stop.signal.aborted) {
      let text;
      try {
        text = await liveTitle(key);
      } catch {
        await display('');
        console.warn('Verbindung unterbrochen. Neuer Versuch in 30 Sekunden.');
        await wait(30000, undefined, { signal: stop.signal });
        continue;
      }
      if (text === null) throw new Error('Schlüssel, Seitenstatus und Leserecht für Folgen prüfen.');
      if (stop.signal.aborted) break;
      await display(text);
      await wait(10000, undefined, { signal: stop.signal });
    }
  } finally {
    await display('');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    if (error.name === 'AbortError') return;
    console.error(error.message);
    process.exitCode = 1;
  });
}
