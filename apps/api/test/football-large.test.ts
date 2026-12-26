import { expect, it } from 'vitest';
import { season } from '../../../packages/core/test/fm-fixture';
import { creator } from './fans';
import { createHarness } from './harness';

it.runIf(process.env.FM_MEASURE === '1')(
  'misst eine grosse Karriere mit zwölf Spielzeiten in einer eigenen Testdatenbank',
  async () => {
    const h = await createHarness();
    try {
      const owner = await creator(h),
        edit = (body: object) => owner.request('POST', '/v1/fm/studio', body);
      await edit({ op: 'enable', enabled: true });
      const book = (await edit({ op: 'book', input: { title: 'Langzeitmessung', slug: 'langzeit' } })).json()
        .id;
      const base = season(8);
      const players = Array.from({ length: 1500 }, (_, i) => ({
        ...base.players[i % 14]!,
        id: 'p' + i,
        name: 'Spieler ' + i,
      }));
      const stats = players.flatMap((p, id) =>
        ['league', 'cup', 'continental', 'overall'].map((kind) => ({
          ...base.stats[id % 14],
          kind,
          player: p.id,
        })),
      );
      const matches = Array.from({ length: 1000 }, (_, i) => ({
        ...base.matches[0]!,
        id: 'm' + i,
        day: new Date(Date.UTC(2023, 1, 1 + i)).toISOString().slice(0, 10),
      }));
      const peak = () => process.resourceUsage().maxRSS;
      const initial = peak(),
        start = performance.now();
      let size = 0;
      for (let i = 0; i < 36; i++) {
        const day = new Date(Date.UTC(2028 + Math.floor(i / 3), 2 + (i % 3), 1)).toISOString().slice(0, 10);
        const packet = {
          ...base,
          players: i ? players.slice(0, -1) : players,
          stats: i ? stats.slice(0, -4) : stats.map((r) => (r.player === 'p1' ? { ...r, rating: 9.9 } : r)),
          matches,
          day,
          season: day.slice(0, 4),
        };
        size = Buffer.byteLength(JSON.stringify(packet));
        const result = await edit({ op: 'import', packet, book, episode: i + 1, confirm: true });
        expect(result.statusCode, result.body.slice(0, 120)).toBe(200);
        expect((await edit({ op: 'release', book, stand: result.json().id })).statusCode).toBe(200);
      }
      const writeTime = performance.now() - start;
      const guest = h.browser(),
        url = '/v1/fm/read?handle=' + owner.handle + '&slug=langzeit';
      const timings = [];
      for (const search of [
        '&episode=1',
        '&season=2039',
        '',
        '&q=2028-03-01',
        '&history=season',
        '&history=profiles&player=p13',
        '&history=profiles&player=p13&episode=14',
      ]) {
        const then = performance.now(),
          data = await guest.request('GET', url + search);
        expect(data.statusCode).toBe(200);
        if (search.startsWith('&q=')) {
          expect(data.json().archive.map((a: { episode: number }) => a.episode)).toEqual([1]);
          expect(data.json().frames.length).toBeLessThan(36);
        }
        if (search.startsWith('&history=')) {
          const { earlier, frames, historyLimited } = data.json();
          expect(historyLimited).toBeUndefined();
          expect(earlier.length + frames.length).toBe(search.endsWith('14') ? 14 : 36);
          expect(earlier[0].data.players.length).toBe(search.includes('profiles') ? 1 : 0);
          if (search.includes('profiles')) {
            expect(earlier[0].data.players[0]).toMatchObject({ id: 'p13' });
            expect(earlier[0].data.players[0].wage).toBeUndefined();
            expect(earlier[0].data.stats).toHaveLength(4);
            expect(earlier[0].data.matches).toEqual([]);
          } else {
            expect(earlier.flatMap((e: { data: { tables: unknown[] } }) => e.data.tables)).toHaveLength(20);
          }
        }
        timings.push({
          search,
          ms: Math.round(performance.now() - then),
          bytes: data.rawPayload.length,
          frames: data.json().frames.length,
        });
      }
      const first = (await guest.request('GET', url + '&episode=1')).json().frames[0];
      const t = performance.now();
      const large = await guest.request('GET', url + '&history=lineup&vs=' + first.lineage);
      expect(large.statusCode, large.body.slice(0, 100)).toBe(200);
      const { comparison, lineupPool } = large.json();
      expect(comparison.episode).toBe(1);
      expect(lineupPool.teams).toHaveLength(36);
      expect(lineupPool.players).toHaveLength(1500);
      expect(lineupPool.players[1].best.rating).toBe(9.9);
      expect(lineupPool.players[1].current.rating).toBeLessThan(9.9);
      timings.push({
        search: 'lineup + vs',
        ms: Math.round(performance.now() - t),
        bytes: large.rawPayload.length,
      });
      const roster = await guest.request('GET', url + '&history=squad');
      expect(roster.json().earlier[0].data.players).toEqual([expect.objectContaining({ id: 'p1499' })]);
      expect(roster.json().historyLimited).toBeUndefined();
      const together = performance.now();
      const bytes = await Promise.all(
        [2, 6, 8, 14, 21, 36].map(async (n) => {
          const res = await h.browser().request('GET', url + '&episode=' + n + '&history=profiles&player=p1');
          expect(res.statusCode).toBe(200);
          const v = res.json();
          expect(v.frames.at(-1).episode).toBe(n);
          expect(v.index).toHaveLength(n);
          expect((v.earlier?.length ?? 0) + v.frames.length).toBe(n);
          return res.rawPayload.length;
        }),
      );
      timings.push({
        search: '6 concurrent',
        ms: Math.round(performance.now() - together),
        bytes: bytes.reduce((a, b) => a + b, 0),
      });
      console.log(
        'FM_MEASURE',
        JSON.stringify({
          size,
          writesMs: Math.round(writeTime),
          peakKiB: peak(),
          initialKiB: initial,
          timings,
        }),
      );
    } finally {
      await h.close();
    }
  },
  180000,
);
