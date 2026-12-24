import { expect, it } from 'vitest';
import { podcastApps, podcastXml } from './podcast';

const feed = {
  url: 'https://aera.example/v1/podcast/abc',
  title: 'Mira & Co',
  text: 'Musik <aus> Bern\u0000',
  link: 'https://mira.aera.example',
  image: 'https://mira.aera.example/podcastbild',
  author: 'Mira',
  locale: 'de',
  episodes: [
    {
      id: 'p:m',
      title: 'Folge «eins»',
      text: 'Hallo 👋 ]]>',
      link: 'https://mira.aera.example/beitrag/eins',
      published_at: new Date('2026-12-24T08:00:00Z'),
      audio: { url: 'https://aera.example/v1/podcast/abc/m.m4a', type: 'audio/mp4', size_bytes: 1234 },
      duration_ms: 61_400,
    },
  ],
};

it('schreibt einen Feed, den Podcast-Apps lesen', () => {
  const xml = podcastXml(feed);
  expect(xml).toContain('<title>Mira &amp; Co</title>');
  expect(xml).toContain('<description>Musik &lt;aus&gt; Bern</description>');
  expect(xml).toContain('<description>Hallo 👋 ]]&gt;</description>');
  expect(xml).toContain('<pubDate>Thu, 24 Dec 2026 08:00:00 GMT</pubDate>');
  expect(xml).toContain(
    '<enclosure url="https://aera.example/v1/podcast/abc/m.m4a" length="1234" type="audio/x-m4a"/>',
  );
  expect(xml).toContain('<itunes:duration>61</itunes:duration>');
  expect(xml).toContain('<itunes:block>Yes</itunes:block>');
});

it('kennt die Adressen der Apps', () => {
  expect(podcastApps(feed.url)).toEqual({
    pocketcasts: 'pktc://subscribe/aera.example/v1/podcast/abc',
    overcast: 'overcast://x-callback-url/add?url=https%3A%2F%2Faera.example%2Fv1%2Fpodcast%2Fabc',
  });
});
