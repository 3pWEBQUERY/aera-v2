// Offline build of the vector basemap. Run manually with Natural Earth's map units GeoJSON.
import { readFile, writeFile } from 'node:fs/promises';

const source = JSON.parse(await readFile(process.argv[2], 'utf8'));
// Coordinates in hundredths of a degree. Keep shared borders aligned on the same grid.
const outlines = {};
for (const { geometry, properties } of source.features) {
  const regions = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  // Belgium has one national association. Natural Earth splits it into three regions.
  const code = properties.ADM0_A3 === 'BEL' ? 'BEL' : properties.GU_A3;
  let path = '';
  for (const polygon of regions) {
    for (const ring of polygon) {
      const points = [];
      for (const [lon, lat] of ring) {
        const step = lon > -18 && lon < 42 && lat > 34 && lat < 68 ? 1 : 9;
        const x = Math.round((lon * 100) / step) * step,
          y = Math.round((-lat * 100) / step) * step;
        const prev = points.at(-1),
          other = points.at(-2);
        if (prev && prev[0] === x && prev[1] === y) continue;
        if (other && (prev[0] - other[0]) * (y - prev[1]) === (prev[1] - other[1]) * (x - prev[0]))
          points.pop();
        points.push([x, y]);
      }
      if (points.length < 4) continue;
      path +=
        'M' +
        points[0].join(' ') +
        'l' +
        points
          .slice(1, -1)
          .map(([x, y], i) => x - points[i][0] + ' ' + (y - points[i][1]))
          .join(' ') +
        'z';
    }
  }
  if (path) outlines[code] = (outlines[code] ?? '') + path;
}
await writeFile(new URL('../public/fm-reader/atlas.json', import.meta.url), JSON.stringify(outlines));
