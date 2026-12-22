import { createHash, randomBytes } from 'node:crypto';

/** Zufälliges Geheimnis für Cookies und Links; 256 Bit. */
export const createToken = () => randomBytes(32).toString('base64url');

/** In der Datenbank steht nur dieser Wert, nie das Token selbst. */
export const hashToken = (token: string) => new Uint8Array(createHash('sha256').update(token).digest());
