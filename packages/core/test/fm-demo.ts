import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { season } from './fm-fixture';

// Deliberately file-only. No dependency on the server, credentials or a running database.
if (process.env.FM_DEMO !== '1' || process.env.NODE_ENV === 'production') {
  throw new Error('Für die lokalen Beispieldateien ist FM_DEMO=1 erforderlich.');
}
const directory = resolve(process.argv[2] ?? 'docs/fm/beispiele');
mkdirSync(directory, { recursive: true });
const style = await resolveConfig(import.meta.filename);
for (const episode of [8, 21, 22]) {
  writeFileSync(
    resolve(directory, 'demo-folge-' + episode + '.json'),
    await format(JSON.stringify(season(episode), null, 2), { ...style, parser: 'json' }),
  );
}
