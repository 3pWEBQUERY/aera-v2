import { z } from 'zod';
import { BOOKING_AHEAD, BOOKING_GAPS, BOOKING_MINUTES, BOOKING_NOTICE, HOURS_MAX, WEEKDAYS } from './booking';
import { FAQ_MAX, webAddress } from './page';
import { contrast, MIN_CONTRAST, mix, PAGE_FONTS, textOn } from './theme';

/** Regeln der Link-Seite (S-5), die API und Web gemeinsam nutzen. Jeder Baustein ist eine Zeile in `page_sections`. */

export const LINK_BLOCKS_MAX = 100;
export const LINK_TITLE_MAX = 80;
export const LINK_NOTE_MAX = 140;
export const LINK_TEXT_MAX = 1000;
export const LINK_CODE_MAX = 40;
export const SOCIALS_MAX = 20;
export const FOLDER_MAX = 24;
export const QUOTES_MAX = 12;
export const PICTURES_MAX = 12;
export const DATES_MAX = 50;
export const QUESTIONS_MAX = 5;
export const QUESTION_MAX = 120;
export const ANSWER_MAX = 500;
export const MESSAGE_MAX = 3000;
/** So lange bleiben Anfragen und vergangene Termine gespeichert. */
export const REQUEST_DAYS = 365;

const url = z
  .string()
  .max(2000)
  .refine((v) => webAddress(v) === v, 'muss eine Adresse im Web sein');
const optionalUrl = url.optional();
const image = z.uuid().optional();
const text = (max: number) => z.string().trim().max(max);
const title = text(LINK_TITLE_MAX).optional();
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const window = z
  .strictObject({ weekday: z.enum(WEEKDAYS), from: clock, to: clock })
  .refine(({ from, to }) => from < to, 'das Ende liegt vor dem Anfang');
/** Von wann bis wann ein Baustein auf der Seite steht. */
const plan = { from: z.iso.datetime().optional(), until: z.iso.datetime().optional() };

// ------------------------------------------------------------------ Soziale Profile

/** Dienste mit dem Anfang ihrer Profiladresse. Ohne ihn braucht es die ganze Adresse. */
export const NETWORKS = {
  instagram: { name: 'Instagram', base: 'https://www.instagram.com/', host: /(^|\.)instagram\.com$/ },
  tiktok: { name: 'TikTok', base: 'https://www.tiktok.com/@', host: /(^|\.)tiktok\.com$/ },
  youtube: { name: 'YouTube', base: 'https://www.youtube.com/@', host: /(^|\.)(youtube\.com|youtu\.be)$/ },
  spotify: { name: 'Spotify', base: '', host: /(^|\.)spotify\.(com|link)$/ },
  applemusic: { name: 'Apple Music', base: '', host: /^(geo\.)?(music|itunes)\.apple\.com$/ },
  applepodcasts: { name: 'Apple Podcasts', base: '', host: /^podcasts\.apple\.com$/ },
  soundcloud: { name: 'SoundCloud', base: 'https://soundcloud.com/', host: /(^|\.)soundcloud\.com$/ },
  bandcamp: { name: 'Bandcamp', base: '', host: /(^|\.)bandcamp\.com$/ },
  tidal: { name: 'TIDAL', base: '', host: /(^|\.)tidal\.com$/ },
  twitch: { name: 'Twitch', base: 'https://www.twitch.tv/', host: /(^|\.)twitch\.tv$/ },
  kick: { name: 'Kick', base: 'https://kick.com/', host: /(^|\.)kick\.com$/ },
  discord: { name: 'Discord', base: 'https://discord.gg/', host: /(^|\.)discord\.(gg|com)$/ },
  x: { name: 'X', base: 'https://x.com/', host: /(^|\.)(x|twitter)\.com$/ },
  threads: { name: 'Threads', base: 'https://www.threads.com/@', host: /(^|\.)threads\.(net|com)$/ },
  bluesky: { name: 'Bluesky', base: 'https://bsky.app/profile/', host: /^bsky\.app$/ },
  mastodon: { name: 'Mastodon', base: '', host: /(^|\.)mastodon\.[a-z]+$/ },
  facebook: { name: 'Facebook', base: 'https://www.facebook.com/', host: /(^|\.)(facebook\.com|fb\.me)$/ },
  linkedin: { name: 'LinkedIn', base: 'https://www.linkedin.com/in/', host: /(^|\.)linkedin\.com$/ },
  pinterest: { name: 'Pinterest', base: 'https://www.pinterest.com/', host: /(^|\.)pinterest\.[a-z.]+$/ },
  snapchat: { name: 'Snapchat', base: 'https://www.snapchat.com/add/', host: /(^|\.)snapchat\.com$/ },
  reddit: { name: 'Reddit', base: 'https://www.reddit.com/user/', host: /(^|\.)reddit\.com$/ },
  whatsapp: { name: 'WhatsApp', base: 'https://wa.me/', host: /(^|\.)(whatsapp\.com|wa\.me)$/ },
  telegram: { name: 'Telegram', base: 'https://t.me/', host: /^(t\.me|telegram\.me)$/ },
  signal: { name: 'Signal', base: '', host: /^signal\.(me|group)$/ },
  github: { name: 'GitHub', base: 'https://github.com/', host: /^github\.com$/ },
  behance: { name: 'Behance', base: 'https://www.behance.net/', host: /(^|\.)behance\.net$/ },
  dribbble: { name: 'Dribbble', base: 'https://dribbble.com/', host: /(^|\.)dribbble\.com$/ },
  medium: { name: 'Medium', base: 'https://medium.com/@', host: /(^|\.)medium\.com$/ },
  substack: { name: 'Substack', base: '', host: /(^|\.)substack\.com$/ },
  etsy: { name: 'Etsy', base: 'https://www.etsy.com/shop/', host: /(^|\.)etsy\.com$/ },
  vimeo: { name: 'Vimeo', base: 'https://vimeo.com/', host: /(^|\.)vimeo\.com$/ },
  email: { name: 'E-Mail', base: '', host: null },
  website: { name: 'Website', base: '', host: null },
} as const satisfies Record<string, { name: string; base: string; host: RegExp | null }>;
export type Network = keyof typeof NETWORKS;
export const NETWORK_KEYS = Object.keys(NETWORKS) as [Network, ...Network[]];

/** Der Dienst, zu dem eine Adresse gehört. */
export function networkOf(address: string): Network | null {
  if (/^mailto:/.test(address)) return 'email';
  if (!URL.canParse(address)) return null;
  const host = new URL(address).hostname.replace(/^www\./, '');
  return NETWORK_KEYS.find((key) => NETWORKS[key].host?.test(host)) ?? null;
}

export const EMAIL = /^[^\s@?&<>"]+@[^\s@?&<>"]+\.[^\s@?&<>"]+$/;
/** Macht aus «@mira», einer Telefonnummer, einer E-Mail oder einer Adresse den Link zum Profil; sonst null. */
export function socialUrl(network: Network, input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (network === 'email') {
    const address = value.replace(/^mailto:/i, '');
    return EMAIL.test(address) ? `mailto:${address}` : null;
  }
  const { base, host } = NETWORKS[network];
  const looksLikeAddress = /^https?:\/\//i.test(value) || value.includes('/');
  const address = webAddress(value);
  if (address && (looksLikeAddress || !base || host?.test(new URL(address).hostname.replace(/^www\./, ''))))
    return !host || network === 'mastodon' || host.test(new URL(address).hostname.replace(/^www\./, ''))
      ? address
      : null;
  if (!base || looksLikeAddress) return null;
  if (network === 'whatsapp') {
    const number = value.replace(/^(\+|00)/, '').replace(/[\s()./-]/g, '');
    return /^[1-9]\d{6,14}$/.test(number) ? base + number : null;
  }
  const name = value.replace(/^@/, '');
  return /^[\p{L}\p{N}._-]{1,100}$/u.test(name) ? base + encodeURIComponent(name) : null;
}

/** Die Profilzeile der Creator-Seite. Nur Profiladressen, keine Weiterleitungen oder beliebigen Links. */
export const PROFILE_NETWORKS = ['instagram', 'x', 'facebook', 'tiktok'] as const;
export type ProfileNetwork = (typeof PROFILE_NETWORKS)[number];
export type ProfileLink = { network: ProfileNetwork; url: string };

export function profileUrl(network: ProfileNetwork, input: string): string | null {
  const raw = socialUrl(network, input);
  if (!raw || raw.length > 500) return null;
  const url = new URL(raw);
  const host = url.hostname.replace(/^(www|m)\./, '');
  if (
    url.port ||
    !['http:', 'https:'].includes(url.protocol) ||
    (host !== new URL(NETWORKS[network].base).hostname.replace(/^www\./, '') &&
      !(network === 'x' && host === 'twitter.com'))
  )
    return null;
  const path = url.pathname.replace(/\/$/, '');
  if (network === 'facebook') {
    if (path === '/profile.php') {
      const id = url.searchParams.get('id');
      return id && /^\d{1,25}$/.test(id) ? NETWORKS.facebook.base + 'profile.php?id=' + id : null;
    }
    if (/^\/app_scoped_user_id\/\d{1,25}$/.test(path)) return 'https://www.facebook.com' + path + '/';
  }
  const name = path.slice(1).replace(/^@/, '');
  if (!/^[a-z0-9_.-]{1,100}$/i.test(name) || !/[a-z0-9_]/i.test(name)) return null;
  if (network === 'x' && !/^[a-z0-9_]{1,15}$/i.test(name)) return null;
  if (network === 'instagram' && !/^[a-z0-9_.]{1,30}$/i.test(name)) return null;
  return NETWORKS[network].base + name;
}
export const profileLink = z
  .strictObject({ network: z.enum(PROFILE_NETWORKS), url: z.string().max(500) })
  .refine(({ network, url }) => profileUrl(network, url) === url);
export const profileLinks = z
  .array(profileLink)
  .max(PROFILE_NETWORKS.length)
  .refine((rows) => new Set(rows.map((row) => row.network)).size === rows.length);

const social = z
  .strictObject({ network: z.enum(NETWORK_KEYS), url: z.string().max(2000) })
  .refine(({ network, url }) => socialUrl(network, url) === url, 'gehört nicht zu diesem Dienst');
export type Social = z.infer<typeof social>;

// ------------------------------------------------------------------ Player anderer Dienste

export interface Embed {
  provider: 'youtube' | 'vimeo' | 'spotify' | 'applemusic' | 'soundcloud' | 'tiktok' | 'twitch';
  name: string;
  src: string;
  /** Feste Höhe in Pixeln oder ein Seitenverhältnis. */
  height?: number;
  ratio?: string;
}
/** Adressen, die in einem Rahmen laufen dürfen (Content-Security-Policy). */
export const EMBED_ORIGINS = [
  'https://www.youtube-nocookie.com',
  'https://player.vimeo.com',
  'https://open.spotify.com',
  'https://embed.music.apple.com',
  'https://embed.podcasts.apple.com',
  'https://w.soundcloud.com',
  'https://www.tiktok.com',
  'https://player.twitch.tv',
];
const WIDE = '16 / 9';

/** Player zu einer Adresse, etwa zu einem Video auf YouTube. Ergibt null, wenn wir keinen kennen. */
export function embedOf(address: string): Embed | null {
  const full = webAddress(address);
  if (!full) return null;
  const { hostname, pathname, searchParams } = new URL(full);
  const host = hostname.replace(/^(www|m)\./, '');
  const parts = pathname.split('/').filter(Boolean);
  const player = (
    provider: Embed['provider'],
    name: string,
    src: string,
    size: Pick<Embed, 'height' | 'ratio'>,
  ) => ({ provider, name, src, ...size });

  if (host === 'youtube.com' || host === 'youtu.be' || host === 'music.youtube.com') {
    const name = 'YouTube';
    const list = searchParams.get('list');
    if (parts[0] === 'playlist' && list && /^[\w-]{10,60}$/.test(list))
      return player(
        'youtube',
        name,
        `https://www.youtube-nocookie.com/embed/videoseries?list=${list}&autoplay=1`,
        { ratio: WIDE },
      );
    const id =
      host === 'youtu.be'
        ? parts[0]
        : ['shorts', 'live', 'embed'].includes(parts[0] ?? '')
          ? parts[1]
          : searchParams.get('v');
    return id && /^[\w-]{11}$/.test(id)
      ? player('youtube', name, `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`, {
          ratio: parts[0] === 'shorts' ? '9 / 16' : WIDE,
        })
      : null;
  }
  if (host === 'vimeo.com') {
    const [id, key] = parts;
    return id && /^\d+$/.test(id)
      ? player(
          'vimeo',
          'Vimeo',
          `https://player.vimeo.com/video/${id}?autoplay=1&dnt=1${key && /^[\da-f]+$/.test(key) ? `&h=${key}` : ''}`,
          { ratio: WIDE },
        )
      : null;
  }
  if (host === 'open.spotify.com') {
    // Adressen tragen je nach Land einen Teil wie «intl-de».
    const [kind, id] = parts[0]?.startsWith('intl-') ? parts.slice(1) : parts;
    return kind &&
      id &&
      ['track', 'album', 'playlist', 'artist', 'episode', 'show'].includes(kind) &&
      /^\w+$/.test(id)
      ? player('spotify', 'Spotify', `https://open.spotify.com/embed/${kind}/${id}`, {
          height: ['track', 'episode', 'show'].includes(kind) ? 152 : 352,
        })
      : null;
  }
  if (host === 'music.apple.com' || host === 'podcasts.apple.com') {
    const song = searchParams.get('i');
    const one = song && /^\d+$/.test(song) ? `?i=${song}` : '';
    return /^\/[a-z]{2}\/(album|playlist|song|podcast)\/[^?#]+$/.test(pathname)
      ? player('applemusic', 'Apple', `https://embed.${host}${pathname}${one}`, {
          height: one || parts[1] === 'song' ? 175 : 450,
        })
      : null;
  }
  if (host === 'soundcloud.com') {
    return parts.length >= 2
      ? player(
          'soundcloud',
          'SoundCloud',
          `https://w.soundcloud.com/player/?${new URLSearchParams({ url: `https://soundcloud.com${pathname}`, auto_play: 'true' })}`,
          { height: parts[1] === 'sets' ? 400 : 166 },
        )
      : null;
  }
  if (host === 'tiktok.com') {
    const id = parts[1] === 'video' ? parts[2] : undefined;
    return id && /^\d+$/.test(id)
      ? player('tiktok', 'TikTok', `https://www.tiktok.com/player/v1/${id}?autoplay=1&rel=0`, {
          ratio: '9 / 16',
        })
      : null;
  }
  if (host === 'twitch.tv') {
    const [first, second] = parts;
    const target =
      first === 'videos' && second && /^\d+$/.test(second)
        ? `video=${second}`
        : first && !second && /^\w{2,30}$/.test(first)
          ? `channel=${first}`
          : null;
    // Twitch verlangt den Namen der Seite; ihn ergänzt der Browser als «parent».
    return target
      ? player('twitch', 'Twitch', `https://player.twitch.tv/?${target}&autoplay=true`, { ratio: WIDE })
      : null;
  }
  return null;
}

// ------------------------------------------------------------------ Bausteine

export const LOCKS = ['code', 'age', 'follow'] as const;
export type LinkLock = (typeof LOCKS)[number];
/** Zeile mit kleinem Bild, Karte mit grossem Bild oder halbe Breite, zwei nebeneinander. */
export const LINK_LAYOUTS = ['row', 'card', 'half'] as const;
export const ATTENTION = ['pulse', 'shake', 'shine'] as const;
export const PICTURE_LAYOUTS = ['full', 'grid', 'scroll'] as const;

const date = z.strictObject({
  title: text(120).min(1),
  date: z.iso.date(),
  place: text(120).optional(),
  url: optionalUrl,
});
const question = z.strictObject({ question: text(200), answer: text(2000) });

const blocks = {
  header: z.strictObject({}),
  link: z
    .strictObject({
      title: text(LINK_TITLE_MAX).min(1),
      url,
      note: text(LINK_NOTE_MAX).optional(),
      image_media_id: image,
      layout: z.enum(LINK_LAYOUTS).optional(),
      attention: z.enum(ATTENTION).optional(),
      lock: z.enum(LOCKS).optional(),
      /** Steht lesbar in der Datenbank: Der Creator gibt ihn weiter und muss ihn nachsehen können. */
      code: text(LINK_CODE_MAX).optional(),
      ...plan,
    })
    .refine((v) => v.lock !== 'code' || v.code, { path: ['code'], message: 'fehlt' }),
  spotlight: z.strictObject({
    title: text(LINK_TITLE_MAX).min(1),
    note: text(LINK_NOTE_MAX).optional(),
    image_media_id: image,
    label: text(40).min(1).optional(),
    url,
    ...plan,
  }),
  folder: z.strictObject({
    title: text(LINK_TITLE_MAX).min(1),
    items: z
      .array(
        z.strictObject({
          id: z.uuid(),
          title: text(LINK_TITLE_MAX).min(1),
          url,
          note: text(LINK_NOTE_MAX).optional(),
        }),
      )
      .min(1)
      .max(FOLDER_MAX)
      .refine((items) => new Set(items.map((item) => item.id)).size === items.length),
    ...plan,
  }),
  quotes: z.strictObject({
    title,
    items: z
      .array(z.strictObject({ quote: text(500).min(1), author: text(80).min(1) }))
      .min(1)
      .max(QUOTES_MAX),
    ...plan,
  }),
  compare: z.strictObject({
    title,
    items: z.array(z.strictObject({ image_media_id: z.uuid(), alt: text(200).optional() })).length(2),
    ...plan,
  }),
  heading: z.strictObject({ title: text(LINK_TITLE_MAX).min(1), ...plan }),
  text: z.strictObject({ text: text(LINK_TEXT_MAX).min(1), ...plan }),
  socials: z.strictObject({ items: z.array(social).max(SOCIALS_MAX).default([]), ...plan }),
  embed: z.strictObject({
    url: url.refine((v) => embedOf(v) !== null, 'dafür gibt es keinen Player'),
    title,
    ...plan,
  }),
  pictures: z.strictObject({
    layout: z.enum(PICTURE_LAYOUTS).optional(),
    items: z
      .array(z.strictObject({ image_media_id: z.uuid(), alt: text(200).optional(), url: optionalUrl }))
      .max(PICTURES_MAX)
      .default([]),
    ...plan,
  }),
  follow: z.strictObject({ title, note: text(LINK_NOTE_MAX).optional(), ...plan }),
  offers: z.strictObject({ title, ...plan }),
  posts: z.strictObject({ title, ...plan }),
  dates: z.strictObject({ title, items: z.array(date).max(DATES_MAX).default([]), ...plan }),
  faq: z.strictObject({ title, items: z.array(question).max(FAQ_MAX).default([]), ...plan }),
  countdown: z.strictObject({
    title: text(LINK_TITLE_MAX).min(1),
    at: z.iso.datetime(),
    url: optionalUrl,
    ...plan,
  }),
  code: z.strictObject({
    title: text(LINK_TITLE_MAX).min(1),
    code: text(LINK_CODE_MAX).min(1),
    note: text(LINK_NOTE_MAX).optional(),
    url: optionalUrl,
    ...plan,
  }),
  contact: z.strictObject({
    name: text(120).min(1),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[\d\s()./-]{6,30}$/)
      .optional(),
    email: z.string().trim().max(200).regex(EMAIL).optional(),
    address: text(300).optional(),
    ...plan,
  }),
  /** Kontaktformular: Name und E-Mail immer, eine Nachricht, ausser sie ist ausgeschaltet, und eigene Fragen. */
  form: z.strictObject({
    title: text(LINK_TITLE_MAX).min(1),
    note: text(LINK_NOTE_MAX).optional(),
    ask_phone: z.boolean().optional(),
    no_message: z.boolean().optional(),
    items: z
      .array(z.strictObject({ question: text(QUESTION_MAX).min(1) }))
      .max(QUESTIONS_MAX)
      .default([]),
    ...plan,
  }),
  /** Termine zum Buchen. Die Zeitfenster gelten in der Zeitzone des Creators. */
  booking: z.strictObject({
    title: text(LINK_TITLE_MAX).min(1),
    note: text(LINK_NOTE_MAX).optional(),
    /** Ort oder Link zum Gespräch. Ihn erfährt nur, wer gebucht hat. */
    place: text(300).optional(),
    minutes: z.literal(BOOKING_MINUTES).optional(),
    gap: z.literal(BOOKING_GAPS).optional(),
    notice: z.literal(BOOKING_NOTICE).optional(),
    ahead: z.literal(BOOKING_AHEAD).optional(),
    away_from: z.iso.date().optional(),
    away_until: z.iso.date().optional(),
    items: z.array(window).max(HOURS_MAX).default([]),
    ...plan,
  }),
};
export const linkBlockContent = blocks satisfies Record<string, z.ZodType>;
export type LinkBlockKind = keyof typeof blocks;
export const LINK_BLOCKS = Object.keys(blocks) as [LinkBlockKind, ...LinkBlockKind[]];
/** Diese Bausteine ergeben nur einmal Sinn. */
export const SINGLE_BLOCKS: readonly LinkBlockKind[] = ['header', 'follow', 'offers', 'posts'];
/** Womit eine neue Link-Seite beginnt. */
export const FIRST_BLOCKS = ['header', 'offers', 'posts'] as const satisfies LinkBlockKind[];

const line = (max: number) =>
  z
    .string()
    .transform((v) => v.replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(max));
/** Anfrage über ein Kontaktformular. Die Antworten stehen in der Reihenfolge der Fragen. */
export const linkRequest = z.strictObject({
  name: line(120).pipe(z.string().min(1)),
  email: z.string().trim().max(200).regex(EMAIL),
  phone: line(40).optional(),
  message: text(MESSAGE_MAX).optional(),
  answers: z.array(text(ANSWER_MAX)).max(QUESTIONS_MAX).default([]),
  /** Dieses Feld sieht niemand. Nur Programme füllen es aus. */
  website: z.string().max(500).optional(),
});
/** Buchung eines Termins auf der Link-Seite. */
export const linkBooking = z.strictObject({
  start: z.iso.datetime(),
  name: line(120).pipe(z.string().min(1)),
  email: z.string().trim().max(200).regex(EMAIL),
  message: text(MESSAGE_MAX).optional(),
  time_zone: z
    .string()
    .max(60)
    .refine((zone) => {
      try {
        return Boolean(new Intl.DateTimeFormat('de', { timeZone: zone }));
      } catch {
        return false;
      }
    }, 'keine Zeitzone'),
  /** Unsichtbar, siehe `linkRequest`. */
  website: z.string().max(500).optional(),
});
export type LinkBookingInput = z.input<typeof linkBooking>;
export type LinkRequestInput = z.input<typeof linkRequest>;

type Contents = { [K in LinkBlockKind]: z.input<(typeof blocks)[K]> };
export type LinkContent<K extends LinkBlockKind = LinkBlockKind> = Contents[K];

/** Bilder, auf die ein Baustein verweist. */
export function blockImages(content: object): string[] {
  const { image_media_id, items } = content as {
    image_media_id?: string;
    items?: { image_media_id?: string }[];
  };
  return [image_media_id, ...(items ?? []).map((item) => item.image_media_id)].filter(
    (id) => id !== undefined,
  );
}

export type PlanState = 'planned' | 'over' | 'live';
/** Steht der Baustein jetzt auf der Seite? */
export function planState({ from, until }: { from?: string; until?: string }, now = new Date()): PlanState {
  if (from && new Date(from) > now) return 'planned';
  return until && new Date(until) <= now ? 'over' : 'live';
}

// ------------------------------------------------------------------ Aussehen

export const LINK_SHAPES = ['round', 'soft', 'square'] as const;
export const LINK_STYLES = ['card', 'fill', 'outline', 'shadow', 'glass'] as const;
export const LINK_HEADERS = ['avatar', 'banner', 'portrait'] as const;
/** Dunkler Schleier über einem Hintergrundbild. Darunter wäre weisse Schrift auf hellen Stellen nicht lesbar. */
export const DIM_MIN = 55;
export const DIM_MAX = 90;

const color = z
  .string()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/);
const background = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('color'), color }),
  z.strictObject({ kind: z.literal('gradient'), from: color, to: color }),
  z.strictObject({
    kind: z.literal('image'),
    image_media_id: z.uuid(),
    dim: z
      .number()
      .int()
      .min(DIM_MIN)
      .max(DIM_MAX)
      .default(DIM_MIN + 5),
  }),
]);
export type LinkBackground = z.infer<typeof background>;

/** Schrift, die auf dem ganzen Hintergrund lesbar ist, oder null, wenn es keine gibt. */
export function backgroundText(value: LinkBackground): string | null {
  if (value.kind === 'image') return '#ffffff';
  const colors =
    value.kind === 'color' ? [value.color] : [value.from, value.to, mix(value.from, value.to, 0.5)];
  return (
    [...colors.map(textOn), '#ffffff', '#0f1115', '#000000'].find((text) =>
      colors.every((c) => contrast(c, text) >= MIN_CONTRAST),
    ) ?? null
  );
}

export const linkSettings = z.strictObject({
  /** Fehlt etwas, gilt das Design der ganzen Seite (S-4). */
  background: background
    .refine((value) => backgroundText(value) !== null, 'die Schrift wäre nicht lesbar')
    .optional(),
  accent_color: color.optional(),
  font: z.enum(PAGE_FONTS).optional(),
  shape: z.enum(LINK_SHAPES).optional(),
  style: z.enum(LINK_STYLES).optional(),
  header: z.enum(LINK_HEADERS).optional(),
  intro: text(200).optional(),
  hide_tools: z.boolean().optional(),
  directory: z.enum(['auto', 'list']).optional(),
  /** Schaltfläche «Zur ganzen Seite» ausblenden. */
  hide_home: z.boolean().optional(),
  /** Führt alle Besucher vorübergehend direkt dorthin. */
  redirect_url: optionalUrl,
});
export type LinkSettings = z.infer<typeof linkSettings>;

type Preset = Pick<LinkSettings, 'background' | 'accent_color' | 'font' | 'shape' | 'style'>;
/** Fertige Vorlagen. Danach lässt sich alles einzeln ändern. */
export const LINK_PRESETS = {
  page: {},
  paper: {
    background: { kind: 'color', color: '#f6f1e7' },
    accent_color: '#8a3b1f',
    font: 'newsreader',
    shape: 'soft',
    style: 'outline',
  },
  night: {
    background: { kind: 'gradient', from: '#0b1026', to: '#2b1a5a' },
    accent_color: '#a48bff',
    font: 'grotesk',
    shape: 'round',
    style: 'glass',
  },
  sunset: {
    background: { kind: 'gradient', from: '#ffd9a0', to: '#ff9a9e' },
    accent_color: '#8f1d3f',
    font: 'nunito',
    shape: 'round',
    style: 'card',
  },
  forest: {
    background: { kind: 'gradient', from: '#0d2b24', to: '#1f4a3a' },
    accent_color: '#d8f3a2',
    font: 'fraunces',
    shape: 'soft',
    style: 'fill',
  },
  pop: {
    background: { kind: 'color', color: '#ffe14d' },
    accent_color: '#0f1115',
    font: 'archivo',
    shape: 'square',
    style: 'shadow',
  },
  sky: {
    background: { kind: 'gradient', from: '#dff1ff', to: '#c9d4ff' },
    accent_color: '#1f3fae',
    font: 'grotesk',
    shape: 'soft',
    style: 'glass',
  },
  mono: {
    background: { kind: 'color', color: '#0f1115' },
    accent_color: '#ffffff',
    font: 'archivo',
    shape: 'square',
    style: 'outline',
  },
} as const satisfies Record<string, Preset>;
export type LinkPreset = keyof typeof LINK_PRESETS;

// ------------------------------------------------------------------ Adresse und Zählung

export const linkSlug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/);
/** Öffentliche Adresse einer Link-Seite: kurz.example/mira, sobald es die kurze Domain gibt, sonst <Seite>/links. */
export const linkPageUrl = (short: string | undefined, handle: string, site: string, slug = '') =>
  `${short ? `${short}/${handle}` : `${site}/links`}${slug && `/${slug}`}`;

export const DEVICES = ['mobile', 'tablet', 'desktop'] as const;
/** Grobe Art des Geräts, mehr halten wir nicht fest. */
export function deviceOf(agent = ''): (typeof DEVICES)[number] {
  if (/ipad|tablet|android(?!.*mobile)/i.test(agent)) return 'tablet';
  return /mobi|iphone|ipod|android/i.test(agent) ? 'mobile' : 'desktop';
}
