import { createHash, createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { connect, type ClientHttp2Session } from 'node:http2';
import { appleHost, parseAppleDevice, type IosPush } from '@aera/core/push';
import type { PushText, SendPush } from './push';

type Environment = IosPush['environment'];
export interface ApplePushConfig {
  APNS_TEAM_ID?: string;
  APNS_SANDBOX_KEY_ID?: string;
  APNS_PRODUCTION_KEY_ID?: string;
  APNS_KEY_DIR?: string;
}

export const appleTopic = 'com.ovateo.members';
export const macTopic = 'com.ovateo.mac';
type Topic = typeof appleTopic | typeof macTopic;
export function appleDelivery(endpoint: string) {
  const device = parseAppleDevice(endpoint);
  if (!device) throw new Error('APNs: ungültiges Gerät');
  return { ...device, topic: device.platform === 'mac' ? macTopic : appleTopic } as const;
}
const lifetime = 24 * 3600;
const now = () => Math.floor(Date.now() / 1000);
const invalid = new Set(['BadDeviceToken', 'DeviceTokenNotForTopic', 'Unregistered']);

export function applePayload(text: PushText, topic: Topic = appleTopic) {
  // Auf dem Sperrbildschirm keine privaten Nachrichten und keine Gesprächsinhalte.
  const message = /^\/(?:studio\/)?postfach(?:\/|$)/.test(text.path);
  const title = message || topic === macTopic ? 'Ovateo' : text.title;
  const body = message
    ? 'Du hast eine neue Nachricht.'
    : topic === macTopic
      ? 'Du hast eine neue Mitteilung.'
      : text.body;
  const payload = JSON.stringify({ aps: { alert: { title, body }, sound: 'default' }, path: text.path });
  if (Buffer.byteLength(payload) <= 4096) return payload;
  return JSON.stringify({ aps: { alert: 'Ovateo', sound: 'default' }, path: '/uebersicht' });
}

export function appleResult(status: number, reason: string): 'sent' | 'gone' {
  if (status === 200) return 'sent';
  if (status === 410 || (status === 400 && invalid.has(reason))) return 'gone';
  throw new Error('APNs: ' + status + ' ' + (/^[A-Za-z]{1,60}$/.test(reason) ? reason : 'Fehler'));
}

/** Verbindungen und kurzlebige Provider-Tokens sind je Umgebung getrennt. */
function channel(environment: Environment, team: string, keyId: string, folder: string) {
  const key = createPrivateKey(readFileSync(folder + '/' + keyId + '.p8'));
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1')
    throw new Error('APNs: ungültiger Schlüsseltyp');
  let connection: ClientHttp2Session | undefined;
  let cached: { issued: number; jwt: string } | undefined;
  const authorization = () => {
    const issued = now();
    if (!cached || issued - cached.issued >= 3000) {
      const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
      const data = encode({ alg: 'ES256', kid: keyId }) + '.' + encode({ iss: team, iat: issued });
      const signature = sign('sha256', Buffer.from(data), { key, dsaEncoding: 'ieee-p1363' });
      cached = { issued, jwt: data + '.' + signature.toString('base64url') };
    }
    return 'bearer ' + cached.jwt;
  };
  function client() {
    if (connection && !connection.closed && !connection.destroyed) return connection;
    const session = connect('https://' + appleHost(environment));
    session.on('error', () => session.destroy());
    session.on('goaway', () => session.close());
    session.setTimeout(120_000, () => session.close());
    connection = session;
    return session;
  }
  return async (token: string, text: PushText, topic: Topic) => {
    const result = await new Promise<{ status: number; reason: string }>((resolve, reject) => {
      const stream = client().request({
        ':method': 'POST',
        ':path': '/3/device/' + token,
        authorization: authorization(),
        'apns-topic': topic,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'apns-expiration': String(now() + lifetime),
        'apns-collapse-id': createHash('sha256').update(text.tag).digest('hex'),
        'content-type': 'application/json',
      });
      let status = 0;
      let data = '';
      const fail = () => reject(new Error('APNs: Verbindung unterbrochen'));
      stream.on('response', (headers) => {
        status = Number(headers[':status']);
      });
      stream.setEncoding('utf8');
      stream.on('data', (part: string) => {
        data += part;
      });
      stream.on('end', () => {
        try {
          const payload = data ? (JSON.parse(data) as { reason?: string }) : {};
          resolve({ status, reason: payload.reason ?? '' });
        } catch {
          fail();
        }
      });
      stream.on('error', fail);
      stream.on('aborted', fail);
      stream.setTimeout(12_000, () => {
        fail();
        stream.close();
      });
      stream.end(applePayload(text, topic));
    });
    if (result.reason === 'ExpiredProviderToken') cached = undefined;
    return appleResult(result.status, result.reason);
  };
}

export function createApplePush(env: ApplePushConfig): SendPush | null {
  const {
    APNS_TEAM_ID: team,
    APNS_KEY_DIR: dir,
    APNS_SANDBOX_KEY_ID: sandbox,
    APNS_PRODUCTION_KEY_ID: production,
  } = env;
  if (!team && !dir && !sandbox && !production) return null;
  if (!team || !dir || !sandbox || !production) throw new Error('APNs: Konfiguration unvollständig');
  const channels = {
    sandbox: channel('sandbox', team, sandbox, dir),
    production: channel('production', team, production, dir),
  };
  return async ({ endpoint }, text) => {
    const device = appleDelivery(endpoint);
    return channels[device.environment](device.token, text, device.topic);
  };
}
