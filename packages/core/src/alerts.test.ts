import { expect, it } from 'vitest';
import { ALERT_TEXTS, alertText, countText } from './alerts';

it('füllt Namen und Betrag ein, ohne Eingaben als Vorlage zu lesen', () => {
  expect(alertText('{name} gibt {betrag}', 'de', { name: 'Noa', amount: 'CHF 5' })).toBe('Noa gibt CHF 5');
  expect(alertText('{Name} tipped {amount}', 'en', { name: ' ', amount: 'CHF 5' })).toBe(
    'Someone tipped CHF 5',
  );
  expect(alertText('Danke {name}{betrag}', 'de', { name: '{betrag} $&' })).toBe('Danke {betrag} $&');
  expect(alertText('{name} {anderes}', 'de', { name: '' })).toBe('Jemand {anderes}');
});

it('nennt Plattform und Menge mit der richtigen Einheit', () => {
  const kick = { name: 'Noa', platform: 'Kick', count: countText('channel_gift', 1, 'kick', 'de') };
  expect(alertText(ALERT_TEXTS.de.channel_gift, 'de', kick)).toBe('Noa verschenkt 1 Abo auf Kick');
  expect(countText('channel_cheer', 1500, 'twitch', 'de')).toMatch(/^1['’]500 Bits$/);
  expect(countText('channel_cheer', 20, 'kick', 'en')).toBe('20 Kicks');
  expect(countText('channel_sub', 3, 'twitch', 'en')).toBe('3 months');
});
