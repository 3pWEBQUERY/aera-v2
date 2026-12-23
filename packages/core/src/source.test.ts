import { describe, expect, it } from 'vitest';
import { cleanUtm, targetPath, trafficSource } from './source';

describe('Herkunft', () => {
  it('nimmt zuerst die UTM-Angabe, dann die verweisende Seite', () => {
    expect(trafficSource({ utm_source: ' Instagram ', referrer: 'https://www.google.ch/' })).toBe(
      'instagram',
    );
    expect(trafficSource({ referrer: 'https://l.instagram.com/' })).toBe('instagram');
    expect(trafficSource({ referrer: 'https://www.google.co.uk/' })).toBe('google');
    expect(trafficSource({ referrer: 'https://www.blog.example/a?b=c' })).toBe('blog.example');
    expect(trafficSource({ referrer: 'https://notgoogle.example/' })).toBe('notgoogle.example');
    expect(trafficSource({ referrer: 'kaputt' })).toBe('direct');
    expect(trafficSource({ utm_source: '???' })).toBe('direct');
  });
  it('vereinheitlicht Angaben', () => {
    expect(cleanUtm('  Frühling 2027 / Teil 1 ')).toBe('frühling-2027-teil-1');
    expect(cleanUtm('a'.repeat(99))).toHaveLength(40);
  });
  it('führt nur auf die eigene Seite', () => {
    for (const path of ['/', '/links', '/beitrag/neues-lied'])
      expect(targetPath.safeParse(path).success).toBe(true);
    for (const path of [
      '',
      '//boese.example',
      '/konto',
      '/beitrag/a?b',
      'https://boese.example',
      '/links/..',
    ])
      expect(targetPath.safeParse(path).success).toBe(false);
  });
});
