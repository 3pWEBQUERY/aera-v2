import { expect, it } from 'vitest';
import { domainUrl, hostname, isApex, relativeDnsName } from './domain';

it('liest eine Domain aus dem, was Leute eintippen', () => {
  expect(hostname(' https://Mira.CH/musik?a=b ')).toBe('mira.ch');
  expect(hostname('www.mira.ch.')).toBe('www.mira.ch');
  expect(hostname('müller.ch')).toBe('xn--mller-kva.ch');
  for (const wrong of [
    '',
    'mira',
    'localhost',
    '127.0.0.1',
    '1.2.3',
    '[::1]',
    'mira.ch:8080',
    'a b.ch',
    'x@mira.ch',
    'haus.local',
    '-a.ch',
    'a..ch',
    '*.mira.ch',
  ])
    expect(hostname(wrong), wrong).toBeNull();
});
it('unterscheidet die Domain selbst von einem Namen darunter', () => {
  expect(['mira.ch', 'mira.co.uk'].map(isApex)).toEqual([true, true]);
  expect(['www.mira.ch', 'www.mira.co.uk'].map(isApex)).toEqual([false, false]);
});
it('kürzt die DNS-Namen für das Host-Feld bei Namecheap', () => {
  expect(
    ['mira.ch', '_ovateo.mira.ch', 'www.mira.co.uk', '_ovateo.www.mira.co.uk'].map(relativeDnsName),
  ).toEqual(['@', '_ovateo', 'www', '_ovateo.www']);
});
it('behält Protokoll und Port', () => {
  expect(domainUrl('https://aera.example', 'mira.ch')).toBe('https://mira.ch');
  expect(domainUrl('http://localhost:3000', 'mira.test')).toBe('http://mira.test:3000');
});
