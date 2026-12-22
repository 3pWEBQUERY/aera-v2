import { z } from 'zod';

/** Herkunft eines Besuchs (W-3): ein Kanal wie «instagram», ohne Angaben zur Person. */

export const UTM_MAX = 40;
export const LINK_LABEL_MAX = 80;
/** So viele Kurzlinks kann eine Seite gleichzeitig führen. */
export const TRACKING_LINKS_MAX = 200;
export const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign'] as const;
export type Utm = Partial<Record<(typeof UTM_KEYS)[number], string>>;
/** Im Browser trägt die Adresse den Kurzlink als «?l=abc» weiter. Gespeichert wird auf dem Gerät nichts. */
export const LINK_PARAM = 'l';

/** Klein geschrieben und ohne Sonderzeichen, damit «Instagram » und «instagram» derselbe Kanal sind. */
export const cleanUtm = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .slice(0, UTM_MAX)
    .replace(/^-+|-+$/g, '');

/** Ziel auf der eigenen Seite: die Startseite, die Link-Seite oder ein Beitrag. */
export const targetPath = z
  .string()
  .max(200)
  .regex(/^\/(links|beitrag\/[a-z0-9-]+)?$/, 'muss auf der eigenen Seite liegen');

/** Adressen, die zum selben Dienst gehören. */
const SERVICES: [name: string, hosts: RegExp][] = [
  ['instagram', /(^|\.)instagram\.com$/],
  ['facebook', /(^|\.)(facebook\.com|fb\.com|fb\.me)$/],
  ['threads', /(^|\.)threads\.(net|com)$/],
  ['tiktok', /(^|\.)tiktok\.com$/],
  ['youtube', /(^|\.)(youtube\.com|youtu\.be)$/],
  ['x', /(^|\.)(x\.com|twitter\.com|t\.co)$/],
  ['twitch', /(^|\.)twitch\.tv$/],
  ['discord', /(^|\.)discord(app)?\.com$/],
  ['whatsapp', /(^|\.)(whatsapp\.com|wa\.me)$/],
  ['linkedin', /(^|\.)(linkedin\.com|lnkd\.in)$/],
  ['reddit', /(^|\.)reddit\.com$/],
  ['pinterest', /(^|\.)(pinterest\.[a-z.]+|pin\.it)$/],
  ['bluesky', /(^|\.)bsky\.app$/],
  ['google', /(^|\.)google\.[a-z.]+$/],
  ['bing', /(^|\.)bing\.com$/],
  ['duckduckgo', /(^|\.)duckduckgo\.com$/],
  ['ecosia', /(^|\.)ecosia\.org$/],
];

export const DIRECT = 'direct';
/** Der Kanal aus der UTM-Angabe, sonst aus der verweisenden Seite. */
export function trafficSource({ utm_source, referrer }: { utm_source?: string | null; referrer?: string }) {
  const named = cleanUtm(utm_source ?? '');
  if (named) return named;
  if (!referrer || !URL.canParse(referrer)) return DIRECT;
  const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, '');
  return SERVICES.find(([, hosts]) => hosts.test(host))?.[0] ?? (host.slice(0, 80) || DIRECT);
}
