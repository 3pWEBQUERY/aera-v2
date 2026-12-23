import { describe, expect, it } from 'vitest';
import { creatorUrl, handleOf, sectionContent, toSlug, webAddress } from './page';

describe('toSlug', () => {
  it('macht aus Titeln lesbare Adressen', () => {
    expect(toSlug('Grüsse aus Zürich!')).toBe('gruesse-aus-zuerich');
    expect(toSlug('  Café – Straße №1 ')).toBe('cafe-strasse-1');
    expect(toSlug('🎵')).toBe('');
    expect(toSlug(`${'a'.repeat(59)} b`)).toBe('a'.repeat(59));
  });
});

describe('Abschnitte', () => {
  it('ergänzt fehlende Listen und lehnt Fremdes ab', () => {
    expect(sectionContent.faq.parse({})).toEqual({ items: [] });
    expect(sectionContent.about.parse({ title: ' Ich ' })).toEqual({ title: 'Ich', text: '' });
    expect(sectionContent.posts.safeParse({ html: '<b>' }).success).toBe(false);
    expect(
      sectionContent.events.safeParse({ items: [{ title: 'Konzert', date: '2027-02-30' }] }).success,
    ).toBe(false);
  });
});

it('bildet die Adresse der Seite, auch ohne Domain', () => {
  expect(creatorUrl('https://aera.example', 'mira')).toBe('https://mira.aera.example');
  expect(creatorUrl('http://localhost:3000', 'mira')).toBe('http://mira.localhost:3000');
  expect(creatorUrl('http://203.0.113.7:3000', 'mira')).toBe('http://203.0.113.7:3000/c/mira');
});

it('erkennt den Creator in einer eingegebenen Adresse', () => {
  const origin = 'https://aera.example';
  for (const text of ['mira', ' @Mira ', 'mira.aera.example', 'https://mira.aera.example/beitrag/x']) {
    expect(handleOf(origin, text)).toBe('mira');
  }
  expect(handleOf('http://203.0.113.7:3000', 'http://203.0.113.7:3000/c/mira')).toBe('mira');
  for (const text of ['https://mira.example', 'aera.example', 'https://aera.example/konto', 'zwei Wörter']) {
    expect(handleOf(origin, text)).toBeNull();
  }
});

it('macht aus einer Eingabe eine Adresse im Web', () => {
  expect(webAddress(' video.example/a ')).toBe('https://video.example/a');
  expect(webAddress('http://video.example')).toBe('http://video.example/');
  expect(webAddress('video.example:8080/x')).toBe('https://video.example:8080/x');
  for (const wrong of ['', 'video', 'javascript:alert(1)', 'mailto:a@b.example', 'https://a:b@c.example'])
    expect(webAddress(wrong), wrong).toBeNull();
});
