import { expect, it } from 'vitest';
import { isPushEndpoint, vapidPublicKey } from './push';

it('nimmt nur die Dienste der Browser an', () => {
  expect(isPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
  expect(isPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
  expect(isPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
  expect(isPushEndpoint('https://wns2-par02p.notify.windows.com/w/?token=abc')).toBe(true);
  for (const wrong of [
    'http://fcm.googleapis.com/abc',
    'https://fcm.googleapis.com:8080/abc',
    'https://fcm.googleapis.com.example/abc',
    'https://xpush.apple.com/abc',
    'https://localhost/abc',
    'https://x@fcm.googleapis.com/abc',
    'abc',
  ])
    expect(isPushEndpoint(wrong), wrong).toBe(false);
});

it('leitet den öffentlichen Schlüssel ab', () => {
  const key = Buffer.from(vapidPublicKey(Buffer.alloc(32, 7).toString('base64url')), 'base64url');
  expect(key.length).toBe(65);
  expect(key[0]).toBe(4);
});
