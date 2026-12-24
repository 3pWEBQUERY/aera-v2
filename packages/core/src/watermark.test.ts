import { expect, it } from 'vitest';
import { MARK_MAX_BYTES, markableType, markCode, readCode, showCode } from './watermark';

it('zeichnet nur PDF und Bilder bis zur Grenze', () => {
  const type = (file_name: string, size_bytes = 1000) => markableType({ file_name, size_bytes });
  expect(type('Noten.PDF')).toBe('application/pdf');
  expect(type('druck.final.jpeg')).toBe('image/jpeg');
  expect(type('probe.zip')).toBeNull();
  expect(type('ohne-endung')).toBeNull();
  expect(type('gross.pdf', MARK_MAX_BYTES + 1)).toBeNull();
});

it('liest Codes, wie Menschen sie abtippen', () => {
  const code = markCode(new Uint8Array([0, 1, 31, 32, 255, 10, 200, 77]));
  expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);
  expect(readCode(showCode(code).toLowerCase())).toBe(code);
  expect(readCode(' o1ab-cdel ')).toBe('01ABCDE1');
  for (const wrong of ['', 'ABC', 'ABCDEFGU', 'ABCDEFGHJ']) expect(readCode(wrong)).toBeNull();
});
