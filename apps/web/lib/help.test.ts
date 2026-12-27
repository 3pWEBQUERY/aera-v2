import { existsSync } from 'node:fs';
import { PAGE_LOCALES } from '@aera/core/translation';
import { expect, it } from 'vitest';
import { helpContent, videoLocale } from '../app/hilfe/inhalt';
import { loadMessages } from '../messages';

it('findet die Hilfe zu Studio-Funktionen in jeder Sprache', async () => {
  for (const locale of PAGE_LOCALES) {
    const { help } = await loadMessages(locale);
    const { articles, search } = helpContent(help);
    for (const slug of [
      'fan-pass',
      'sponsoring',
      'erweiterungen',
      'marktplatz',
      'rabattcodes',
      'forenmeldungen',
    ]) {
      expect(articles.filter((a) => a.slug === slug)).toHaveLength(1);
    }
    expect(search('OVATEO_KEY')[0]?.slug).toBe('erweiterungen');
    expect(articles.filter((a) => a.slug === 'live-shopping')).toHaveLength(1);
    expect(search('OBS Streamlabs')[0]).toMatchObject({ slug: 'live-shopping', path: '/studio/serien' });
  }
});

it('verknüpft jede Videoanleitung mit genau einem Artikel und einer Zeitmarke pro Schritt', async () => {
  for (const locale of PAGE_LOCALES) {
    const { help } = await loadMessages(locale);
    const { articles, guides, search } = helpContent(help);
    const matches = search(help.guides.title);
    expect(guides).toHaveLength(6);
    for (const { slug, steps, video } of guides) {
      expect(articles.filter((a) => a.slug === slug)).toHaveLength(1);
      expect(matches.some((a) => a.slug === slug)).toBe(true);
      expect(steps).toHaveLength(video.times.length);
      expect(video.times.every((t, i) => t > (video.times[i - 1] ?? -1) && t < video.duration)).toBe(true);
      const lang = videoLocale(locale);
      const assets = [`${video.id}-${lang}.mp4`, `${video.id}-${lang}.webp`, `music-${lang}.vtt`];
      if (video.id === 'tutorial') assets.push(`tutorial-${lang}.vtt`, `tutorial-music-${lang}.mp4`);
      for (const name of assets)
        expect(existsSync(new URL('../public/tutorials/' + name, import.meta.url)), name).toBe(true);
    }
  }
});
