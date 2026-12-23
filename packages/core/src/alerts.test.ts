import { expect, it } from 'vitest';
import { alertText } from './alerts';

it('füllt Namen und Betrag ein, ohne Eingaben als Vorlage zu lesen', () => {
  expect(alertText('{name} gibt {betrag}', 'de', 'Noa', 'CHF 5')).toBe('Noa gibt CHF 5');
  expect(alertText('{Name} tipped {amount}', 'en', ' ', 'CHF 5')).toBe('Someone tipped CHF 5');
  expect(alertText('Danke {name}{betrag}', 'de', '{betrag} $&', null)).toBe('Danke {betrag} $&');
  expect(alertText('{name} {anderes}', 'de', '', null)).toBe('Jemand {anderes}');
});
