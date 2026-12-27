import { describe, expect, it } from 'vitest';
import { isReserved } from './onboarding';
import { appPath, sponsoringUrl, creatorUrl, handleOf, sectionContent, toSlug, webAddress } from './page';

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

it('behält Heft, Lesestand und Sprungziel in der installierten Web-App bei', () => {
  const origin = 'https://aera.example';
  const fm = 'https://fm.aera.example';
  expect(appPath(origin, fm + '/')).toBe('/fm');
  expect(handleOf(origin, fm)).toBeNull();
  expect(handleOf(origin, fm + '/mira/anpfiff')).toBe('mira');
  for (const url of [fm + '/mira/anpfiff/', 'https://mira.aera.example/vereinsheft/anpfiff']) {
    expect(appPath(origin, url + '?episode=8#team')).toBe('/c/mira/vereinsheft/anpfiff?episode=8#team');
  }
  expect(appPath(origin, fm + '/mira/anpfiff/extra')).toBeNull();
  expect(appPath(origin, fm + '/mira/%2F')).toBeNull();
});

it('hält Creator-Seiten in der Web-App auf der Hauptdomain', () => {
  const path = (address: string) => appPath('https://aera.example', address);
  expect(path('https://mira.aera.example/')).toBe('/c/mira');
  expect(path('https://mira.aera.example/?suche=x#neu')).toBe('/c/mira?suche=x#neu');
  expect(path('https://mira.aera.example/beitrag/hallo#kommentare')).toBe('/c/mira/beitrag/hallo#kommentare');
  expect(path('https://mira.aera.example/links')).toBe('/c/mira/links');
  expect(path('https://mira.aera.example/konto')).toBe('/konto');
  for (const other of ['https://aera.example/', 'https://example.com/', 'https://a.b.aera.example/', 'x'])
    expect(path(other), other).toBeNull();
});

it('trennt das Sponsoring-Portal von Creator-Seiten und erhält lokale Entwicklungspfade', () => {
  const origin = 'https://ovateo.com';
  const kit = sponsoringUrl(origin, 'mira');
  expect(kit).toBe('https://sponsoring.ovateo.com/kit/mira');
  expect(sponsoringUrl('http://localhost:3100')).toBe('http://sponsoring.localhost:3100/');
  expect(sponsoringUrl('http://127.0.0.1:3100', 'mira')).toBe(
    'http://127.0.0.1:3100/sponsoring?creator=mira',
  );
  expect(appPath(origin, kit)).toBeNull();
  expect(handleOf(origin, kit)).toBe('mira');
  expect(handleOf(origin, sponsoringUrl(origin))).toBeNull();
  expect(isReserved('sponsoring')).toBe(true);
});
