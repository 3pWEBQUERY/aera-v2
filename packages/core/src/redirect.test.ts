import { expect, it } from 'vitest';
import { safeRedirectPath } from './redirect';

it.each([
  ['/konto', '/konto'],
  ['/konto?a=1#b', '/konto?a=1#b'],
  ['//fremd.ch', null],
  ['/\\fremd.ch', null],
  ['/\t/fremd.ch', null],
  ['/.//fremd.ch', null],
  ['https://fremd.ch', null],
  ['javascript:alert(1)', null],
  ['', null],
  [undefined, null],
])('%s ergibt %s', (input, expected) => expect(safeRedirectPath(input)).toBe(expected));
