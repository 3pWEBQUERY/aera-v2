import { expect, it } from 'vitest';
import { deviceInfo } from './device';

it.each([
  ['Windows NT 10.0 Chrome/130 Safari/537 Edg/131', 'Edge, Windows', 'windows', 'edge'],
  ['iPhone like Mac OS X CriOS/98 Safari/537', 'Chrome, iPhone', 'apple', 'chrome'],
  ['iPad like Mac OS X Safari/605', 'Safari, iPad', 'apple', 'safari'],
  ['Macintosh Firefox/110', 'Firefox, Mac', 'apple', 'firefox'],
  [
    'Linux; Android 12; SM-G991B SamsungBrowser/17 Chrome/99 Safari/537',
    'Samsung Internet, Samsung, Android',
    'samsung',
    'samsung-internet',
  ],
  [
    'Android 13; Redmi Note 11 Chrome/100 MiuiBrowser/17',
    'Mi Browser, Xiaomi, Android',
    'xiaomi',
    'mi-browser',
  ],
  ['Android 10; K SamsungBrowser/25 Chrome/120', 'Samsung Internet, Android', 'android', 'samsung-internet'],
  ['Linux; Android 14; Pixel 8 Chrome/130', 'Chrome, Google Pixel, Android', 'google', 'chrome'],
  ['Linux Ubuntu Chrome/120 OPR/87', 'Opera, Ubuntu', 'ubuntu', 'opera'],
  ['OvateoMac/1.0 (Macintosh)', 'Mac', 'apple', undefined],
  [null, null, undefined, undefined],
])('ordnet die Logos für %s zu', (ua, name, logo, browser) => {
  expect(deviceInfo(ua)).toEqual({ name, logo, browser });
});
