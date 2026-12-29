import { createECDH } from 'node:crypto';
import { z } from 'zod';

/** Schlüssel, mit dem sich Ovateo bei den Diensten der Browser ausweist (VAPID). Ohne ihn gibt es keine Mitteilungen. */
export const pushEnv = {
  VAPID_PRIVATE_KEY: z
    .string()
    .refine((key) => Buffer.from(key, 'base64url').length === 32, 'braucht 32 Bytes in Base64url')
    .optional(),
};

/** Der öffentliche Teil ergibt sich aus dem geheimen. Der Browser verlangt ihn beim Einschalten. */
export function vapidPublicKey(privateKey: string) {
  const curve = createECDH('prime256v1');
  curve.setPrivateKey(Buffer.from(privateKey, 'base64url'));
  return curve.getPublicKey('base64url');
}

/** Dienste der Browser: Chrome und Verwandte, Firefox, Safari, Edge. */
const SERVICES = [
  /^fcm\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];
/** Die Adresse kommt vom Gerät. Der Worker ruft sie auf, darum sind nur die bekannten Dienste erlaubt. */
export function isPushEndpoint(value: string) {
  if (value.length > 2000 || !URL.canParse(value)) return false;
  const { protocol, hostname, port, username } = new URL(value);
  return protocol === 'https:' && !port && !username && SERVICES.some((service) => service.test(hostname));
}

/** Interne Geräteadresse, nie eine vom Client frei wählbare APNs-URL. */
export const iosPush = z.strictObject({
  environment: z.enum(['sandbox', 'production']),
  token: z.string().regex(/^(?:[a-f0-9]{2}){16,256}$/),
});
export type IosPush = z.infer<typeof iosPush>;
export const appleHost = (environment: IosPush['environment']) =>
  environment === 'production' ? 'api.push.apple.com' : 'api.sandbox.push.apple.com';
export const iosEndpoint = ({ environment, token }: IosPush) =>
  'apns://' + appleHost(environment) + '/' + token;

export function parseIosEndpoint(endpoint: string): IosPush | null {
  const token = endpoint.split('/').at(-1);
  for (const environment of ['sandbox', 'production'] as const) {
    const result = iosPush.safeParse({ environment, token });
    if (result.success && iosEndpoint(result.data) === endpoint) return result.data;
  }
  return null;
}

/** Mac and iPhone may register identical bytes. The platform is assigned by the route. */
export const macEndpoint = ({ environment, token }: IosPush) =>
  'apns://' + appleHost(environment) + '/mac/' + token;

export function parseAppleDevice(endpoint: string) {
  const ios = parseIosEndpoint(endpoint);
  if (ios) return { ...ios, platform: 'ios' as const };
  const token = endpoint.split('/').at(-1);
  for (const environment of ['sandbox', 'production'] as const) {
    const result = iosPush.safeParse({ environment, token });
    if (result.success && macEndpoint(result.data) === endpoint)
      return { ...result.data, platform: 'mac' as const };
  }
  return null;
}
