// Generates native string tables from the same reviewed static text as the website.
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { helpContent } from '../../web/app/hilfe/inhalt';
import { loadMessages, type Locale } from '../../web/messages/index';

const locales: Locale[] = ['de', 'en', 'fr', 'it', 'es', 'pt', 'nl'];
const catalogs = await Promise.all(locales.map(loadMessages));
const phrases = new Map<string, string[]>();
const translations = new Map<string, string[][]>();
function collect(values: unknown[]) {
  const original = values[0];
  if (
    typeof original === 'string' &&
    original.trim() &&
    values.every((value) => typeof value === 'string' && value.length)
  ) {
    const rows = translations.get(original) ?? [];
    rows.push(values as string[]);
    translations.set(original, rows);
  } else if (original && typeof original === 'object') {
    for (const key of Object.keys(original)) {
      collect(
        values.map((value) =>
          value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined,
        ),
      );
    }
  }
}
collect(catalogs);
// Several screens share a label but differ in capitalisation or wording.
// Accept a translation only if a strict majority agrees in every language.
for (const [key, rows] of translations) {
  const choices = locales.map((locale, i) => {
    const candidates = new Map<string, string[]>();
    for (const row of rows) {
      const label = row[i]!;
      const normalized = label.trim().toLocaleLowerCase(locale);
      const bucket = candidates.get(normalized) ?? [];
      bucket.push(label);
      candidates.set(normalized, bucket);
    }
    return [...candidates.values()].find((group) => group.length * 2 > rows.length)?.[0];
  });
  if (choices.every((label) => label !== undefined)) phrases.set(key, choices as string[]);
}
const manual = 'Scripts/Labels.txt';
if (existsSync(manual)) {
  for (const line of readFileSync(manual, 'utf8').split('\n').filter(Boolean)) {
    const values = line.split('|');
    if (values.length !== locales.length || values.includes(''))
      throw new Error('Missing translations: ' + values[0]);
    phrases.set(values[0], values);
  }
}
const native = new Set<string>(JSON.parse(readFileSync('Scripts/SwiftKeys.json', 'utf8')));
const literal =
  /(?:Text|Label|Button|Section|Menu|Toggle|ActionButton|Picker|CommandMenu|TextField|SecureField|ContentUnavailableView|navigationTitle|help|ProgressView|NavigationLink|DisclosureGroup|MemberLink|DeskArea|LabeledContent|\.init|GroupBox|alert|confirmationDialog|Link|ShareLink|DatePicker|TextEditor|accessibilityLabel|figure|group|color)\(\s*"([^"\\\n]+)"/g;
for (const folder of ['Sources', '../ios/Ovateo']) {
  for (const filename of readdirSync(folder, { recursive: true, encoding: 'utf8' })) {
    if (!filename.endsWith('.swift')) continue;
    const source = readFileSync(folder + '/' + filename, 'utf8');
    for (const match of source.matchAll(
      /(?:(?:EditFailure|LocalizedStringKey)\(|\bconfirm: |\badd\()\s*"([^"\\\n]+)"/g,
    )) {
      if (/[A-ZÄÜÖ]/.test(match[1]!)) native.add(match[1]!);
    }
    if (filename === 'DeskText.swift') {
      for (const match of source.matchAll(/(?:[a-z_]+=|"[a-z_]+": ")([A-ZÄÜÖ][^|"\\\n]+)/g))
        native.add(match[1]!);
    }
    if (filename === 'LinkPageBlocks.swift') {
      for (const match of source.matchAll(/"[a-z]+": "([^"\\\n]+)"/g)) native.add(match[1]!);
    }
    if (filename === 'DeskActions.swift') {
      for (const match of source.matchAll(/"([A-ZÄÖÜ][^"\\\n]{2,})"/g)) native.add(match[1]!);
    }
    for (const match of source.matchAll(literal)) native.add(match[1]!);
    for (const match of source.matchAll(/"([^"\\\n]{2,100})"/g)) {
      if (phrases.has(match[1]!) && /[A-ZÄÜÖ]/.test(match[1]!)) native.add(match[1]!);
    }
  }
}
// Names read from the shared website catalog are not visible to Xcode's extractor.
const website = JSON.parse(readFileSync('Config/Website.json', 'utf8'));
for (const group of ['presets', 'styles', 'fonts', 'kinds']) {
  for (const entry of Object.values(website[group]) as (string | { name: string })[]) {
    native.add(typeof entry === 'string' ? entry : entry.name);
  }
}
const names = [...native].sort();
const cache = 'Scripts/GeneratedLabels.json';
const generated: Record<string, string[]> = existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : {};
const formats = (label: string) => (label.match(/%(?:lld|@|%)/g) ?? []).join(' ');
for (const key of names) {
  if (!phrases.has(key) && generated[key]) phrases.set(key, [key, ...generated[key]!]);
  const values = phrases.get(key);
  if (
    values &&
    (values.length !== locales.length ||
      values.some((value) => !value.trim() || formats(value) !== formats(key)))
  ) {
    throw new Error('Invalid localized string or arguments: ' + key);
  }
}
const missing = names.filter((key) => !phrases.has(key));
mkdirSync('dist', { recursive: true });
writeFileSync('dist/missing.log', missing.join('\n'));
writeFileSync('dist/missing.json', JSON.stringify(missing, null, 2));
console.log('UI strings:', names.length, 'mapped:', names.length - missing.length);
if (process.argv.includes('--check') && missing.length)
  throw new Error('Untranslated UI strings in dist/missing.log');
const escape = (value: string) =>
  JSON.stringify(value.replace(/%lld|%@|%%|%/g, (token) => (token === '%' ? '%%' : token)));
for (const [i, locale] of locales.entries()) {
  const dir = 'Config/Languages/' + locale + '.lproj';
  mkdirSync(dir, { recursive: true });
  const content = names
    .filter((key) => phrases.has(key))
    .map((key) => JSON.stringify(key) + ' = ' + escape(phrases.get(key)![i]!) + ';');
  writeFileSync(dir + '/Localizable.strings', content.join('\n') + '\n');
}

// Keep articles, time codes and subtitles in the app. AVKit fetches the selected movie on demand.
function readCaptions(file: string) {
  function seconds(value: string) {
    return value.split(':').reduce((t, part) => t * 60 + Number(part), 0);
  }
  return readFileSync('../web/public/tutorials/' + file + '.vtt', 'utf8')
    .trim()
    .split(/\r?\n\r?\n/)
    .slice(1)
    .map((block) => {
      const [when, ...lines] = block.split(/\r?\n/);
      const [start, end] = when!.split(' --> ').map(seconds);
      if (start === undefined || end === undefined || !(end > start)) throw new Error('Invalid subtitles');
      return { start, end, text: lines.join('\n') };
    });
}
const help = Object.fromEntries(
  locales.map((language, i) => {
    const { topics, popular, articles, guides } = helpContent(catalogs[i]!.help);
    const t = catalogs[i]!.help;
    const keywords: Record<string, string> = {
      erweiterungen: 'API developer extensions',
      marktplatz: 'Sponsoring brand marketplace collaborations',
      sponsoring: 'sponsoring media kit',
      'zweiter-faktor': '2FA MFA',
    };
    return [
      language,
      {
        title: t.label,
        search: t.search,
        tutorials: t.guides.title,
        topics: topics.map(({ slug, title, audience }) => ({ slug, title, audience })),
        articles: articles.map((a) => ({
          ...a,
          keywords: [
            keywords[a.slug],
            a.video ? [t.guides.title, t.guides.nav, t.guides.keywords].join(' ') : '',
          ]
            .filter(Boolean)
            .join(' '),
        })),
        popular: popular.map((a) => a.slug),
        guides: guides.map((a) => a.slug),
        captions: readCaptions(language === 'de' ? 'tutorial-de' : 'tutorial-en'),
        music: readCaptions(language === 'de' ? 'music-de' : 'music-en'),
      },
    ];
  }),
);
writeFileSync('Config/Help.json', JSON.stringify(help) + '\n');
// Include the actual Next.js pages in the test bundle, never in the application bundle.
const routes = readdirSync('../web/app', { recursive: true, encoding: 'utf8' })
  .filter((name) => /(^|\/)page\.tsx$/.test(name))
  .map(
    (name) =>
      '/' +
      name
        .split('/')
        .slice(0, -1)
        .filter((segment) => !segment.startsWith('('))
        .join('/'),
  )
  .sort();
writeFileSync('Tests/WebPages.json', JSON.stringify(routes, null, 2) + '\n');
