import { expect, it } from 'vitest';
import { parseChapters, toVtt } from './video';

it('liest Kapitel und lehnt ab, was nicht passt', () => {
  expect(parseChapters('0:00 Anfang\n\n 1:05 – Die Skizze \n1:02:03 Schluss', null)).toEqual([
    { starts_at_ms: 0, title: 'Anfang' },
    { starts_at_ms: 65_000, title: 'Die Skizze' },
    { starts_at_ms: 3_723_000, title: 'Schluss' },
  ]);
  expect(parseChapters('', null)).toEqual([]);
  for (const wrong of ['Anfang', '0:00', '0:75 X', '1:00 A\n0:30 B', '1:00 A\n1:00 B'])
    expect(parseChapters(wrong, null)).toBeNull();
  expect(parseChapters('2:00 Zu spät', 120_000)).toBeNull();
});

it('macht aus SubRip WebVTT', () => {
  const srt = '\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\nHallo, 1,234 mal\r\n';
  expect(toVtt(srt)).toBe('WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.500\nHallo, 1,234 mal\n');
  const vtt = 'WEBVTT\n\n00:01.000 --> 00:02.000\nHallo';
  expect(toVtt(vtt)).toBe(vtt);
  expect(toVtt('Nur Text')).toBeNull();
});
