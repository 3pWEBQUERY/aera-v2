import { expect, it } from 'vitest';
import { fillName } from './automations';

it('setzt den Namen ein oder lässt ihn weg', () => {
  expect(fillName('Hallo {name}!', 'Lea')).toBe('Hallo Lea!');
  expect(fillName('{name}, schön, bist du da, {name}', '$& Lea')).toBe('$& Lea, schön, bist du da, $& Lea');
  expect(fillName('Hallo {name}!\n{name}', null)).toBe('Hallo!');
});
