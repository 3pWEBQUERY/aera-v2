import { statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, openArea, publishPage, send, test } from './helpers';
import { fillCatalog } from './studio-fixture';

const paths = ['/studio', '/studio/auswertungen', '/studio/angebote', '/studio/beitraege', '/studio/design'];

/** Ein Aufwärmaufruf und sieben Messungen, abwechselnd je Ansicht. Anleitung in docs/studio-performance.md. */
test('misst die Studio-Antworten und die Zahl interner GET-Anfragen', async ({ page, isMobile }) => {
  const dir = process.env.STUDIO_BENCHMARK;
  test.skip(!dir || isMobile, 'Isoliert mit STUDIO_BENCHMARK und einem Worker ausführen.');
  test.setTimeout(180_000);
  const log = join(dir!, 'studio-requests');
  const handle = await openArea(page);
  await publishPage(page);
  if (process.env.STUDIO_LARGE === '1') {
    await send(page, 'PATCH', '/creators/me/features/shop', { enabled: true });
    await fillCatalog(handle);
  }
  await page.goto('about:blank');
  const samples = [];
  for (let round = 0; round <= 7; round++) {
    for (const path of paths) {
      writeFileSync(log, '');
      const start = performance.now();
      const response = await page.request.get(path);
      const html = await response.text();
      const ms = Math.round(performance.now() - start);
      const count = statSync(log).size;
      expect(response.status()).toBe(200);
      expect(new URL(response.url()).pathname).toBe(path);
      expect(html).toContain('studio-shell');
      expect(count).toBeGreaterThan(0);
      if (round) samples.push({ path, ms, count, bytes: Buffer.byteLength(html) });
    }
  }
  writeFileSync(join(dir!, 'studio.json'), JSON.stringify(samples, null, 2));
  for (const path of paths) {
    const rows = samples.filter((row) => row.path === path);
    const median = (field: 'ms' | 'count' | 'bytes') =>
      rows.map((row) => row[field]).sort((a, b) => a - b)[3];
    console.log(path, median('ms'), 'ms', median('count'), 'GET', median('bytes'), 'Bytes HTML');
  }
});
