import { isIPv6 } from 'node:net';
import type { Redis } from 'ioredis';
import { Problem } from './problem';

// Zählen und Ablauf in einem Schritt, damit kein Zähler ohne Ablauf zurückbleibt.
const COUNT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return { n, redis.call('TTL', KEYS[1]) }`;

export async function rateLimit(
  redis: Redis,
  key: string,
  max: number,
  windowSeconds: number,
  code = 'too_many_requests',
) {
  const [count, ttl] = (await redis.eval(COUNT, 1, `limit:${key}`, windowSeconds)) as [number, number];
  if (count > max) {
    throw new Problem(429, code, 'Zu viele Anfragen', undefined, {
      'retry-after': String(Math.max(ttl, 1)),
    });
  }
}

/** Ein IPv6-Anschluss hat meist ein ganzes /64-Netz, darum zählt das Netz und nicht die einzelne Adresse. */
export function ipKey(ip: string) {
  if (!isIPv6(ip)) return ip;
  if (ip.toLowerCase().startsWith('::ffff:') && ip.includes('.')) return ip.slice(7);
  const [head = '', tail] = ip.split('::');
  const left = head.split(':').filter(Boolean);
  const right = tail?.split(':').filter(Boolean) ?? [];
  const zeros =
    tail === undefined ? [] : Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0');
  return [...left, ...zeros, ...right].slice(0, 4).join(':');
}
