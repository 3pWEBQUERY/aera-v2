import { expect, it } from 'vitest';
import { sourceOf } from './sources';

const from = (referrer?: string, utmSource?: string) => sourceOf({ referrer, utmSource }, 'aera.example');

it('nennt die Herkunft kurz und ohne Adresse', () => {
  expect(from()).toBe('direct');
  expect(from('https://l.instagram.com/?u=geheim')).toBe('instagram');
  expect(from('https://www.google.ch/')).toBe('google');
  expect(from('https://google.com.boese.example/')).toBe('google.com.boese.example');
  expect(from('https://mira.aera.example/beitrag/x')).toBe('aera');
  expect(from('https://www.blog.example/artikel?mail=a@b.ch')).toBe('blog.example');
  expect(from('javascript:alert(1)')).toBe('direct');
});
it('zieht den angegebenen Namen vor und lehnt Unfug ab', () => {
  expect(from('https://instagram.com', 'Newsletter')).toBe('newsletter');
  expect(from('https://instagram.com', '<b>x</b>')).toBe('instagram');
  expect(from(undefined, 'a'.repeat(41))).toBe('direct');
});
