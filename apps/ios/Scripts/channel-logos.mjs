// Uses the same Simple Icons paths (CC0) as the unframed logos in the web app.
// Run "node apps/ios/Scripts/channel-logos.mjs" after adding a network.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const source = readFileSync(new URL('../../web/components/social-icons.tsx', import.meta.url), 'utf8');
const definitions = readFileSync(new URL('../../../packages/core/src/link-page.ts', import.meta.url), 'utf8');
const logos = new URL('../Ovateo/Assets.xcassets/Channels/', import.meta.url);
const info = { author: 'xcode', version: 1 };
const paths = new Map([...source.matchAll(/^ {2}(\w+):\s*'(M[^']+)'/gm)].map(([, key, path]) => [key, path]));
const networks = definitions.split('export const NETWORKS = {')[1].split('} as const')[0];
const colors = {
  spotify: '#1DB954',
  applemusic: '#FA243C',
  applepodcasts: '#A63BDB',
  soundcloud: '#FF5500',
  bandcamp: '#1DA0C3',
  bluesky: '#0085FF',
  mastodon: '#6364FF',
  facebook: '#0866FF',
  linkedin: '#0A66C2',
  pinterest: '#E60023',
  reddit: '#FF4500',
  whatsapp: '#25D366',
  telegram: '#26A5E4',
  signal: '#3A76F0',
  behance: '#1769FF',
  dribbble: '#EA4C89',
  substack: '#FF6719',
  etsy: '#F1641E',
  vimeo: '#1AB7EA',
};
const details = new Map();
for (const [, key, color, detail] of source.matchAll(
  /^ {2}(\w+): \{ color: '(#[\da-f]+)'(?:, under: '([^']+)')? \}/gim,
)) {
  colors[key] = color;
  if (detail) details.set(key, detail);
}

// CoreSVG needs explicit separators between the two arc flags and the next coordinate.
// Web paths can use the compact spelling, for example "0 005.34" for "0 0 0 5.34".
function nativePath(path) {
  return path.replace(/[aA][^a-zA-Z]*/g, (arcs) => arcs.replace(/ 0 ([01])([01])/g, ' 0 $1 $2 '));
}

function mark(key, path, dark) {
  if (key === 'instagram') {
    return (
      '<defs><linearGradient id="ig" x1="20%" y1="100%" x2="80%" y2="0%">' +
      '<stop offset="0" stop-color="#ffb700"/><stop offset=".34" stop-color="#ff3737"/>' +
      '<stop offset=".68" stop-color="#e6008e"/><stop offset="1" stop-color="#7538ef"/>' +
      '</linearGradient></defs><path fill="url(#ig)" d="' +
      path +
      '"/>'
    );
  }
  if (key === 'tiktok') {
    return (
      '<g transform="translate(1 1) scale(.91667)">' +
      '<path fill="#25f4ee" transform="translate(-.9 -.9)" d="' +
      path +
      '"/>' +
      '<path fill="#fe2c55" transform="translate(.9 .9)" d="' +
      path +
      '"/>' +
      '<path fill="' +
      (dark ? '#fff' : '#000') +
      '" d="' +
      path +
      '"/></g>'
    );
  }
  const detail = details.has(key) ? '<path fill="#fff" d="' + details.get(key) + '"/>' : '';
  return detail + '<path fill="' + (colors[key] ?? '#000') + '" d="' + path + '"/>';
}

function writeCatalog(directory, contents) {
  mkdirSync(directory, { recursive: true });
  writeFileSync(new URL('Contents.json', directory), JSON.stringify({ ...contents, info }, null, 2) + '\n');
}

writeCatalog(logos, {});
for (const [, key] of networks.matchAll(/^ {2}(\w+): \{ name:/gm)) {
  if (key === 'email' || key === 'website') continue;
  const path = paths.get(key);
  if (!path) throw Error('Missing web logo for ' + key);
  const directory = new URL('channel-' + key + '.imageset/', logos);
  const images = [{ filename: key + '.svg', idiom: 'universal' }];
  if (key === 'tiktok') {
    images.push({
      filename: key + '-dark.svg',
      idiom: 'universal',
      appearances: [{ appearance: 'luminosity', value: 'dark' }],
    });
  }
  const template = !colors[key] && !['instagram', 'tiktok'].includes(key);
  writeCatalog(directory, {
    images,
    properties: {
      'preserves-vector-representation': true,
      'template-rendering-intent': template ? 'template' : 'original',
    },
  });
  for (const image of images) {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
      mark(key, nativePath(path), Boolean(image.appearances)) +
      '</svg>\n';
    writeFileSync(new URL(image.filename, directory), svg);
  }
}
