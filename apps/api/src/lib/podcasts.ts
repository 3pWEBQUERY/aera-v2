import { createHmac } from 'node:crypto';
import type { Env } from '../env';
import { safeEqual, secretKey } from './secrets';

/**
 * Geheimer Teil der Adresse eines Podcast-Feeds (I-9): Kennung des Feeds und Unterschrift. Er lässt sich jederzeit
 * wieder anzeigen, ohne dass er in der Datenbank steht. Eine neue Fassung macht ihn ungültig.
 */
interface Feed {
  id: string;
  version: number;
}
const sign = (env: Env, { id, version }: Feed) =>
  createHmac('sha256', secretKey(env, 'podcast')).update(`${id}:${version}`).digest('base64url');

export const feedToken = (env: Env, feed: Feed) =>
  Buffer.from(feed.id.replaceAll('-', ''), 'hex').toString('base64url') + sign(env, feed);

/** 16 Bytes Kennung ergeben 22 Zeichen, 32 Bytes Unterschrift 43. */
const TOKEN = /^([\w-]{22})[\w-]{43}$/;
export function feedIdOf(token: string): string | null {
  const id = TOKEN.exec(token)?.[1];
  if (!id) return null;
  const hex = Buffer.from(id, 'base64url').toString('hex');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}
export const isFeedToken = (env: Env, feed: Feed, token: string) => safeEqual(token, feedToken(env, feed));
