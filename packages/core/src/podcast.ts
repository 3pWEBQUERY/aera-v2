/** Privater Podcast-Feed je Mitglied (I-9). */

export interface PodcastEpisode {
  /** Bleibt für immer gleich, sonst erscheint die Folge in der App nochmals. */
  id: string;
  title: string;
  text: string;
  /** Seite des Beitrags. */
  link: string;
  published_at: Date;
  audio: { url: string; type: string; size_bytes: number };
  duration_ms: number | null;
}
export interface PodcastFeed {
  url: string;
  title: string;
  text: string;
  link: string;
  image: string;
  author: string;
  locale: string;
  episodes: PodcastEpisode[];
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
const escape = (text: string) =>
  text
    // Steuerzeichen sind in XML verboten und liessen den ganzen Feed scheitern.
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[&<>"']/g, (sign) => ESCAPES[sign]!);
const tag = (name: string, text: string | number) => `<${name}>${escape(String(text))}</${name}>`;

/** Podcast-Apps kennen «audio/x-m4a» besser als die anderen Namen für dieselbe Art. */
export const feedAudioType = (type: string) => (type === 'audio/mp4' ? 'audio/x-m4a' : type);

/** RSS 2.0 mit den Angaben von Apple. `itunes:block` hält den Feed aus öffentlichen Verzeichnissen. */
export function podcastXml(feed: PodcastFeed) {
  const items = feed.episodes.map((episode) =>
    [
      '<item>',
      tag('title', episode.title),
      tag('description', episode.text),
      tag('link', episode.link),
      `<guid isPermaLink="false">${escape(episode.id)}</guid>`,
      tag('pubDate', episode.published_at.toUTCString()),
      `<enclosure url="${escape(episode.audio.url)}" length="${episode.audio.size_bytes}" type="${escape(feedAudioType(episode.audio.type))}"/>`,
      ...(episode.duration_ms === null
        ? []
        : [tag('itunes:duration', Math.max(1, Math.round(episode.duration_ms / 1000)))]),
      '<itunes:explicit>false</itunes:explicit>',
      '</item>',
    ].join(''),
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom">',
    '<channel>',
    tag('title', feed.title),
    tag('description', feed.text),
    tag('link', feed.link),
    tag('language', feed.locale),
    `<atom:link href="${escape(feed.url)}" rel="self" type="application/rss+xml"/>`,
    tag('itunes:author', feed.author),
    `<itunes:image href="${escape(feed.image)}"/>`,
    `<image>${tag('url', feed.image)}${tag('title', feed.title)}${tag('link', feed.link)}</image>`,
    '<itunes:block>Yes</itunes:block>',
    '<itunes:explicit>false</itunes:explicit>',
    ...items,
    '</channel>',
    '</rss>',
    '',
  ].join('\n');
}

/**
 * Öffnet den Feed in einer App auf diesem Gerät. «podcast://» von Apple fehlt mit Absicht: Die App lädt die Adresse
 * dann ohne Verschlüsselung, und der Link ist das Geheimnis.
 */
export const podcastApps = (url: string) => ({
  pocketcasts: `pktc://subscribe/${url.replace(/^https?:\/\//, '')}`,
  overcast: `overcast://x-callback-url/add?url=${encodeURIComponent(url)}`,
});
