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
