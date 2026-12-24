import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import type { Env } from '../env';

type HasSecret = Pick<Env, 'APP_SECRET'>;

const key = (env: HasSecret, purpose: string) =>
  Buffer.from(hkdfSync('sha256', Buffer.from(env.APP_SECRET, 'base64'), '', purpose, 32));

/** Jeder Zweck hat seinen eigenen Schlüssel. */
type Purpose = 'mfa' | 'license';

/** AES-256-GCM. `context` bindet den Wert an seinen Platz: Auf ein anderes Konto kopiert, lässt er sich nicht öffnen. */
export function encrypt(env: HasSecret, context: string, plain: string, purpose: Purpose = 'mfa') {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(env, purpose), iv).setAAD(Buffer.from(context));
  return new Uint8Array(
    Buffer.concat([iv, cipher.update(plain, 'utf8'), cipher.final(), cipher.getAuthTag()]),
  );
}

export function decrypt(env: HasSecret, context: string, value: Uint8Array, purpose: Purpose = 'mfa') {
  const data = Buffer.from(value);
  const decipher = createDecipheriv('aes-256-gcm', key(env, purpose), data.subarray(0, 12), {
    authTagLength: 16,
  })
    .setAAD(Buffer.from(context))
    .setAuthTag(data.subarray(-16));
  return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString('utf8');
}

/** Findet doppelte Lizenzschlüssel, ohne sie zu öffnen. Mit Schlüssel, weil sich kurze Werte sonst erraten liessen. */
export const licenseHash = (env: HasSecret, productId: string, value: string) =>
  new Uint8Array(createHmac('sha256', key(env, 'license-hash')).update(`${productId}:${value}`).digest());

/** Schlüssel zum Unterschreiben, je Zweck ein eigener. */
export const secretKey = (env: HasSecret, purpose: 'playback' | 'podcast') => key(env, purpose);

export const csrfToken = (env: HasSecret, sessionId: string) =>
  createHmac('sha256', key(env, 'csrf')).update(sessionId).digest('base64url');

/** Dieselbe Anfrage mit demselben Schlüssel führt zur selben Zahlung. */
export const checkoutToken = (env: HasSecret, idempotencyKey: string, body: unknown) =>
  createHmac('sha256', key(env, 'checkout'))
    .update(`${idempotencyKey}\n${JSON.stringify(body)}`)
    .digest('base64url');

/** Dieselbe Anfrage mit demselben Schlüssel legt nur eine Zeile an: Ihre Kennung steht damit fest (UUID, Version 8). */
export function stableId(env: HasSecret, purpose: string, ...parts: string[]) {
  const hash = createHmac('sha256', key(env, purpose)).update(parts.join('\n')).digest();
  hash[6] = (hash[6]! & 0x0f) | 0x80;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  return hash.toString('hex', 0, 16).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
