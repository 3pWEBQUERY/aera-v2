import { expect, it } from 'vitest';
import { CHAT_COMMAND, CHAT_DEFAULTS, hasLink, isCommand } from './channels';

it('erkennt den Befehl nur als erstes Wort', () => {
  expect(isCommand('!Support bitte', '!support')).toBe(true);
  expect(isCommand('schreib !support', '!support')).toBe(false);
  expect(isCommand('!supporter', '!support')).toBe(false);
  expect(['!support', '!unterstützen', '!a1'].every((c) => CHAT_COMMAND.test(c))).toBe(true);
  expect(['support', '!', '!zwei worte', '/ban'].some((c) => CHAT_COMMAND.test(c))).toBe(false);
});

it('findet Links im Text für den Chat', () => {
  for (const text of ['https://a.ch', 'www.beispiel', 'komm auf twitch.tv/mira', 'mira.live jetzt'])
    expect(hasLink(text), text).toBe(true);
  for (const text of [
    'Hallo. Danke!',
    'z.B. mit Trinkgeld',
    'Ab 5.50',
    ...Object.values(CHAT_DEFAULTS).map((d) => d.text),
  ])
    expect(hasLink(text), text).toBe(false);
});
