import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
  type KeyObject,
} from 'node:crypto';
import { z } from 'zod';

/*
 * Zugang zur Anmeldung mit Apple. Die API meldet damit an, der Cron widerruft beim Löschen eines Kontos den Zugang.
 * Apple verlangt das und gibt dafür bei jeder Anmeldung ein Token heraus, siehe TN3194 in Apples Dokumentation.
 */

export const appleEnv = {
  APPLE_CLIENT_ID: z.string().optional(),
  APPLE_TEAM_ID: z.string().optional(),
  APPLE_KEY_ID: z.string().optional(),
  APPLE_PRIVATE_KEY: z
    .string()
    .transform((v) => v.replaceAll('\\n', '\n'))
    .optional(),
};
type AppleEnv = Partial<Record<keyof typeof appleEnv, string>>;

const ISSUER = 'https://appleid.apple.com';
const json = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Ohne vollständige Angaben gibt es keine Anmeldung mit Apple. */
export function createApple(env: AppleEnv, revokeUrl = `${ISSUER}/auth/revoke`) {
  const { APPLE_CLIENT_ID: clientId, APPLE_TEAM_ID: team, APPLE_KEY_ID: kid, APPLE_PRIVATE_KEY: pem } = env;
  if (!clientId || !team || !kid || !pem) return null;
  let key: KeyObject;
  try {
    key = createPrivateKey(pem);
  } catch {
    // Ohne den Fehler selbst, er könnte Teile des Schlüssels nennen. Alles andere läuft weiter.
    console.error('APPLE_PRIVATE_KEY ist kein gültiger Schlüssel, die Anmeldung mit Apple bleibt aus');
    return null;
  }
  // Das Token nützt nur zusammen mit dem Schlüssel von Apple. Mit ihm verschlüsselt, braucht der Cron kein weiteres Geheimnis.
  const sealing = Buffer.from(
    hkdfSync('sha256', key.export({ type: 'pkcs8', format: 'der' }), '', 'apple-token', 32),
  );

  function clientSecret() {
    const iat = Math.floor(Date.now() / 1000);
    const text = `${json({ alg: 'ES256', kid })}.${json({ iss: team, sub: clientId, aud: ISSUER, iat, exp: iat + 300 })}`;
    return `${text}.${sign('sha256', Buffer.from(text), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
  }

  return {
    clientId,
    clientSecret,

    /** Verschlüsselt ein Token für die Datenbank. `subject` bindet es an seine Zeile. */
    seal(subject: string, token: string) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', sealing, iv).setAAD(Buffer.from(subject));
      return new Uint8Array(
        Buffer.concat([iv, cipher.update(token, 'utf8'), cipher.final(), cipher.getAuthTag()]),
      );
    },

    /** Ergibt null, wenn der Schlüssel bei Apple inzwischen gewechselt hat. */
    open(subject: string, value: Uint8Array) {
      const data = Buffer.from(value);
      try {
        const decipher = createDecipheriv('aes-256-gcm', sealing, data.subarray(0, 12), { authTagLength: 16 })
          .setAAD(Buffer.from(subject))
          .setAuthTag(data.subarray(-16));
        return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString('utf8');
      } catch {
        return null;
      }
    },

    /** Hebt die Verbindung bei Apple auf. Ein schon widerrufenes Token gilt auch als Erfolg. */
    async revoke(token: string) {
      const response = await fetch(revokeUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret(),
          token,
          token_type_hint: 'refresh_token',
        }),
      });
      if (!response.ok) throw new Error(`Widerruf bei Apple ergab ${response.status}`);
    },
  };
}
export type Apple = NonNullable<ReturnType<typeof createApple>>;
