import type { Locale, Messages } from '@/messages';
import type { IconName } from '@/components/icons';

type Audience = 'Creator' | 'Mitglieder' | 'Konto';

// Die Zeitmarken folgen den eingeblendeten Schritten beider Sprachfassungen.
const videos = [
  { slug: 'seite-veroeffentlichen', id: 'tutorial', duration: 136, times: [0, 17, 34, 51, 68, 85, 102, 119] },
  { slug: 'umfrage', id: 'poll', duration: 36, times: [3, 7, 11, 17, 20, 26, 29] },
  { slug: 'download', id: 'shop', duration: 36, times: [3, 7, 11, 15, 19, 23, 28, 32] },
  { slug: 'willkommensnachricht', id: 'auto', duration: 33, times: [3, 7, 10, 15, 19, 24, 28] },
  { slug: 'finanzierungsziel', id: 'goal', duration: 36, times: [3, 7, 11, 15, 18, 22, 26, 31] },
  { slug: 'linkseite', id: 'links', duration: 36, times: [3, 7, 10, 14, 18, 22, 27, 30] },
] as const;
export type HelpVideo = (typeof videos)[number];
export const videoLocale = (locale: Locale) => (locale === 'de' ? 'de' : 'en');
export const videoTime = (seconds: number) =>
  Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');

export interface Article {
  slug: string;
  title: string;
  intro: string;
  steps: string[];
  path: string;
  action: string;
  hint?: string;
  video?: HelpVideo;
}

function topic(slug: string, title: string, icon: IconName, audience: Audience, articles: Article[]) {
  return {
    slug,
    title,
    icon,
    audience,
    articles: articles.map((a) => ({ ...a, video: videos.find((v) => v.slug === a.slug) })),
  };
}

export function helpContent(t: Messages['help']) {
  const topics = [
    topic('einstieg', t.topics['einstieg'], 'discover', 'Creator', [
      { slug: 'seite-veroeffentlichen', path: '/seite', ...t.articles['seite-veroeffentlichen'] },
      { slug: 'studio', path: '/studio', ...t.articles['studio'] },
      { slug: 'abschnitte', path: '/seite', ...t.articles['abschnitte'] },
    ]),
    topic('gestaltung', t.topics['gestaltung'], 'art', 'Creator', [
      { slug: 'bilder', path: '/seite', ...t.articles['bilder'] },
      { slug: 'logo', path: '/studio/design', ...t.articles['logo'] },
      { slug: 'farben', path: '/studio/design', ...t.articles['farben'] },
    ]),
    topic('beitraege', t.topics['beitraege'], 'writing', 'Creator', [
      { slug: 'erster-beitrag', path: '/studio/beitraege', ...t.articles['erster-beitrag'] },
      { slug: 'umfrage', path: '/studio/beitraege', ...t.articles.umfrage },
      { slug: 'zugang', path: '/studio/beitraege', ...t.articles['zugang'] },
      { slug: 'sammlung', path: '/studio/sammlungen', ...t.articles['sammlung'] },
    ]),
    topic('angebote', t.topics['angebote'], 'memberships', 'Creator', [
      { slug: 'marktplatz', path: '/kooperationen', ...t.articles['marktplatz'] },
      { slug: 'sponsoring', path: '/studio/erweiterungen?bereich=sponsoring', ...t.articles['sponsoring'] },
      { slug: 'mitgliedschaft', path: '/studio/angebote', ...t.articles['mitgliedschaft'] },
      { slug: 'probezeit', path: '/studio/angebote', ...t.articles['probezeit'] },
      { slug: 'kartenbild', path: '/studio/angebote', ...t.articles['kartenbild'] },
    ]),
    topic('netzwerke', t.topics['netzwerke'], 'stream_tools', 'Creator', [
      { slug: 'social-media', path: '/studio/design#netzwerke', ...t.articles['social-media'] },
      { slug: 'streaming', path: '/studio/kanaele', ...t.articles['streaming'] },
      { slug: 'erweiterungen', path: '/studio/erweiterungen?bereich=api', ...t.articles['erweiterungen'] },
      { slug: 'live-shopping', path: '/studio/serien', ...t.articles['live-shopping'] },
      { slug: 'linkseite', path: '/studio/links', ...t.articles['linkseite'] },
    ]),
    topic('domains', t.topics['domains'], 'globe', 'Creator', [
      { slug: 'eigene-domain', path: '/studio/domain', ...t.articles['eigene-domain'] },
      { slug: 'dns-pruefen', path: '/studio/domain', ...t.articles['dns-pruefen'] },
      { slug: 'suchmaschinen', path: '/studio/suche', ...t.articles['suchmaschinen'] },
    ]),
    topic('verkaufen', t.topics['verkaufen'], 'shop', 'Creator', [
      { slug: 'rabattcodes', path: '/studio/rabatte', ...t.articles.rabattcodes },
      { slug: 'auszahlung', path: '/seite', ...t.articles['auszahlung'] },
      { slug: 'waren', path: '/studio/versand', ...t.articles['waren'] },
      { slug: 'monatspaket', path: '/studio/angebote', ...t.articles['monatspaket'] },
      { slug: 'download', path: '/studio/angebote', ...t.articles['download'] },
      { slug: 'wunschliste', path: '/studio/wunschliste', ...t.articles.wunschliste },
      { slug: 'finanzierungsziel', path: '/studio/ziel', ...t.articles.finanzierungsziel },
    ]),
    topic('community', t.topics['community'], 'community', 'Creator', [
      { slug: 'forenmeldungen', path: '/studio/forum', ...t.articles.forenmeldungen },
      { slug: 'mitglieder', path: '/studio/mitglieder', ...t.articles['mitglieder'] },
      { slug: 'postfach', path: '/studio/postfach', ...t.articles['postfach'] },
      { slug: 'willkommensnachricht', path: '/studio/automationen', ...t.articles.willkommensnachricht },
    ]),
    topic('mitglied-sein', t.topics['mitglied-sein'], 'heart', 'Mitglieder', [
      { slug: 'folgen', path: '/mitgliedschaften', ...t.articles['folgen'] },
      { slug: 'kuendigen', path: '/mitgliedschaften', ...t.articles['kuendigen'] },
    ]),
    topic('bibliothek', t.topics['bibliothek'], 'library', 'Mitglieder', [
      { slug: 'fan-pass', path: '/fan-pass', ...t.articles['fan-pass'] },
      { slug: 'kauf-finden', path: '/kaeufe', ...t.articles['kauf-finden'] },
      { slug: 'gesperrt', path: '/mitgliedschaften', ...t.articles['gesperrt'] },
    ]),
    topic('sicherheit', t.topics['sicherheit'], 'shield', 'Konto', [
      { slug: 'zweiter-faktor', path: '/konto/sicherheit', ...t.articles['zweiter-faktor'] },
      { slug: 'anmeldung', path: '/anmelden', ...t.articles['anmeldung'] },
    ]),
  ];
  const articles = topics.flatMap((t) =>
    t.articles.map((article) => ({ ...article, topic: t.slug, category: t.title })),
  );
  const guides = videos.map((video) => ({ ...articles.find((a) => a.slug === video.slug)!, video }));
  const popular = [
    'seite-veroeffentlichen',
    'mitgliedschaft',
    'social-media',
    'eigene-domain',
    'auszahlung',
    'anmeldung',
  ].map((slug) => articles.find((a) => a.slug === slug)!);

  function normalize(text: string) {
    return text
      .toLowerCase()
      .replaceAll('ä', 'ae')
      .replaceAll('ö', 'oe')
      .replaceAll('ü', 'ue')
      .replaceAll('ß', 'ss')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }
  function search(query: string) {
    const phrase = normalize(query);
    const words = phrase.split(' ').filter(Boolean);
    if (!words.length) return [];
    return articles
      .map((article) => {
        const title = normalize(article.title);
        const content = normalize(
          [
            article.category,
            article.intro,
            ...article.steps,
            article.hint,
            article.video ? [t.guides.title, t.guides.nav, t.guides.keywords].join(' ') : '',
            article.slug === 'erweiterungen' ? 'API developer extensions' : '',
            article.slug === 'marktplatz' ? 'Sponsoring brand marketplace collaborations' : '',
            article.slug === 'sponsoring' ? 'sponsoring media kit' : '',
            article.slug === 'zweiter-faktor' ? '2FA MFA' : '',
          ].join(' '),
        );
        const score = words.reduce(
          (sum, word) => sum + (title.includes(word) ? 5 : content.includes(word) ? 1 : 0),
          words.length > 1 && content.includes(phrase) ? 5 : 0,
        );
        return {
          article,
          score,
          matches: words.every((word) => title.includes(word) || content.includes(word)),
        };
      })
      .filter((row) => row.matches)
      .sort((a, b) => b.score - a.score)
      .map((row) => row.article);
  }

  return { topics, articles, guides, popular, search };
}
