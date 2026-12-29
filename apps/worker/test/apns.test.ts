import { iosEndpoint, macEndpoint, parseIosEndpoint } from '@aera/core/push';
import { expect, it } from 'vitest';
import { appleDelivery, applePayload, macTopic, appleResult, createApplePush } from '../src/apns';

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

it('wählt das APNs-Thema nur anhand des serverseitigen Gerätetyps', () => {
  for (const environment of ['production', 'sandbox'] as const) {
    const device = { environment, token: 'ad'.repeat(32) };
    const endpoint = macEndpoint(device);
    expect(parseIosEndpoint(endpoint)).toBeNull();
    expect(appleDelivery(iosEndpoint(device)).topic).toBe('com.ovateo.members');
    expect(appleDelivery(endpoint)).toEqual({ ...device, topic: 'com.ovateo.mac', platform: 'mac' });
    expect(() => appleDelivery(endpoint.replace('apple.com', 'example.com'))).toThrow();
    expect(() => appleDelivery(endpoint + '/extra')).toThrow();
    expect(() => appleDelivery(endpoint.replace('/mac/', '/other/'))).toThrow();
  }
  for (const path of ['/studio/postfach/1', '/studio/calls/1', '/c/lina/beitrag/1']) {
    const note = applePayload({ path, title: 'Privat', body: 'Testinhalt', tag: 'a' }, macTopic);
    expect(JSON.parse(note).path).toBe(path);
    expect(note).not.toContain('Privat');
    expect(note).not.toContain('Testinhalt');
  }
});
