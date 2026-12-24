import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/** Leitet aus einem Geheimnis einen Schlüssel für genau einen Zweck ab. */
export const deriveKey = (secret: string | Buffer, purpose: string) =>
  Buffer.from(hkdfSync('sha256', secret, '', purpose, 32));

/** Verschlüsselt Tokens für die Datenbank (AES-256-GCM). `subject` bindet einen Wert an seine Zeile. */
export const createSeal = (key: Buffer) => ({
  seal(subject: string, token: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(subject));
    return new Uint8Array(
      Buffer.concat([iv, cipher.update(token, 'utf8'), cipher.final(), cipher.getAuthTag()]),
    );
  },

  /** Ergibt null, wenn das Geheimnis inzwischen gewechselt hat. */
  open(subject: string, value: Uint8Array) {
    const data = Buffer.from(value);
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12), { authTagLength: 16 })
        .setAAD(Buffer.from(subject))
        .setAuthTag(data.subarray(-16));
      return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString('utf8');
    } catch {
      return null;
    }
  },
});
