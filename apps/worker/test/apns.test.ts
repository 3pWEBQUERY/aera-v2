import { iosEndpoint, parseIosEndpoint } from '@aera/core/push';
import { expect, it } from 'vitest';
import { applePayload, appleResult, createApplePush } from '../src/apns';

it('trennt APNs-Umgebungen und lehnt andere Server ab', () => {
  for (const environment of ['production', 'sandbox'] as const) {
    const device = { environment, token: 'ab'.repeat(32) };
    expect(parseIosEndpoint(iosEndpoint(device))).toEqual(device);
    expect(parseIosEndpoint(iosEndpoint(device).replace('apple.com', 'example.com'))).toBeNull();
  }
  expect(createApplePush({})).toBeNull();
  expect(() => createApplePush({ APNS_TEAM_ID: 'team' })).toThrow();
});

it('hält private Nachrichten vom Sperrbildschirm fern und begrenzt die Nutzlast', () => {
  const text = { path: '/postfach/1', title: 'Testperson', body: 'Nachrichteninhalt', tag: 'm' };
  const message = applePayload(text);
  expect(message).not.toContain(text.title);
  expect(message).not.toContain(text.body);
  expect(JSON.parse(message).path).toBe(text.path);
  const data = applePayload({ ...text, path: '/c/name', body: 'ä'.repeat(4500) });
  expect(Buffer.byteLength(data)).toBeLessThanOrEqual(4096);
});

it('entfernt nur ungültige Geräte und wiederholt temporäre Fehler', () => {
  expect(appleResult(200, '')).toBe('sent');
  expect(appleResult(400, 'BadDeviceToken')).toBe('gone');
  expect(appleResult(410, 'Unregistered')).toBe('gone');
  expect(() => appleResult(403, 'InvalidProviderToken')).toThrow();
  expect(() => appleResult(503, 'ServiceUnavailable')).toThrow();
});
