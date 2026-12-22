import { expect, it } from 'vitest';
import { ipKey } from '../src/lib/rate-limit';

it.each([
  ['192.0.2.1', '192.0.2.1'],
  ['::ffff:192.0.2.1', '192.0.2.1'],
  ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'],
  ['2001:db8::1', '2001:db8:0:0'],
  ['::1', '0:0:0:0'],
])('%s zählt als %s', (ip, key) => expect(ipKey(ip)).toBe(key));
