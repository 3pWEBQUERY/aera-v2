/** Herkunft eines Besuchs oder Kaufs (V-8, W-3): ein kurzer Name wie «instagram», nie eine ganze Adresse. */

const NETWORKS: Record<string, string[]> = {
  instagram: ['instagram.com'],
  youtube: ['youtube.com', 'youtu.be'],
  tiktok: ['tiktok.com'],
  twitch: ['twitch.tv'],
  x: ['x.com', 't.co', 'twitter.com'],
  facebook: ['facebook.com', 'fb.com', 'fb.me'],
  threads: ['threads.net', 'threads.com'],
  bluesky: ['bsky.app'],
  linkedin: ['linkedin.com', 'lnkd.in'],
  pinterest: ['pinterest.com', 'pin.it'],
  reddit: ['reddit.com'],
  discord: ['discord.com', 'discord.gg'],
  patreon: ['patreon.com'],
  linktree: ['linktr.ee'],
  spotify: ['spotify.com'],
  soundcloud: ['soundcloud.com'],
  bing: ['bing.com'],
  duckduckgo: ['duckduckgo.com'],
};
const DIRECT = 'direct';

/** `home` ist die Hauptdomain; Seiten darunter gelten als «aera». */
export function sourceOf(
  { utmSource, referrer }: { utmSource?: string | null; referrer?: string | null },
  home: string,
): string {
  const named = utmSource?.trim().toLowerCase();
  if (named && /^[a-z0-9][a-z0-9_.-]{0,39}$/.test(named)) return named;
  if (!referrer || !URL.canParse(referrer)) return DIRECT;
  const { protocol, hostname } = new URL(referrer);
  if (!/^https?:$/.test(protocol)) return DIRECT;
  const under = (domain: string) => hostname === domain || hostname.endsWith(`.${domain}`);
  if (under(home)) return 'aera';
  const network = Object.keys(NETWORKS).find((name) => NETWORKS[name]!.some(under));
  if (network) return network;
  if (/(^|\.)google\.[a-z.]{2,6}$/.test(hostname)) return 'google';
  const host = hostname.replace(/^www\./, '');
  return host.length <= 60 && host.includes('.') ? host : DIRECT;
}
