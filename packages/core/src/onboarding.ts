/** Regeln und Startwerte des Onboardings, die API und Web gemeinsam nutzen. */

export const CREATOR_TYPES = [
  'streamer',
  'video',
  'podcast',
  'music',
  'art',
  'photography',
  'writing',
  'gaming',
  'education',
  'coaching',
  'fitness',
  'community',
  'other',
] as const;
export type CreatorType = (typeof CREATOR_TYPES)[number];

export const FEATURES = [
  'posts',
  'memberships',
  'shop',
  'tips',
  'inbox',
  'stream_tools',
  'forum',
  'courses',
] as const;
export type Feature = (typeof FEATURES)[number];

/** Bereiche, die schon angekündigt, aber noch nicht gebaut sind. Zurzeit keine. */
const LATER: Feature[] = [];
export const isAvailable = (feature: Feature) => !LATER.includes(feature);

interface Preset {
  features: Feature[];
  /** Vorschlag für den Monatspreis und die Auswahl darum herum, in Rappen. */
  price: number;
  prices: number[];
}
const DEFAULT: Preset = { features: ['posts', 'memberships'], price: 500, prices: [300, 500, 800] };
const STREAMER: Preset = { ...DEFAULT, features: ['posts', 'memberships', 'tips', 'stream_tools'] };
const VIDEO: Preset = { ...DEFAULT, price: 700, prices: [500, 700, 1200] };
const ART: Preset = {
  features: ['posts', 'shop', 'memberships'],
  price: 1000,
  prices: [600, 1000, 1500],
};
const KNOWLEDGE: Preset = {
  features: ['posts', 'memberships', 'inbox'],
  price: 2500,
  prices: [1500, 2500, 4000],
};

/** Vorbelegung nach Creator-Typ, PRD Abschnitt 8. */
const PRESETS: Record<CreatorType, Preset> = {
  streamer: STREAMER,
  gaming: STREAMER,
  video: VIDEO,
  podcast: VIDEO,
  music: { features: ['posts', 'shop', 'tips'], price: 800, prices: [500, 800, 1200] },
  art: ART,
  photography: ART,
  writing: { ...DEFAULT, price: 600, prices: [400, 600, 900] },
  education: KNOWLEDGE,
  coaching: KNOWLEDGE,
  fitness: KNOWLEDGE,
  community: { ...DEFAULT, features: ['memberships', 'forum'] },
  other: DEFAULT,
};
const isType = (value: string): value is CreatorType => value in PRESETS;

export function suggestedFeatures(types: string[]): Feature[] {
  const known = types.filter(isType);
  const wanted = new Set(known.length ? known.flatMap((t) => PRESETS[t].features) : DEFAULT.features);
  return FEATURES.filter((f) => isAvailable(f) && wanted.has(f));
}

/** Der zuerst genannte Typ bestimmt den Preisvorschlag. */
export function suggestedPrices(types: string[]) {
  const { price, prices } = PRESETS[types.find(isType) ?? 'other'];
  return { price, prices };
}

export const NAME_MAX = 40;
/** Längste Probezeit in Tagen (E-10). Kürzer als ein Monat, damit Rabattcodes für die ersten Monate ganz ankommen. */
export const TRIAL_DAYS_MAX = 14;
/** In diesen Währungen gibt es Preise (E-7). */
export const CURRENCIES = ['CHF', 'EUR', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const PRICE_MIN = 100;
export const PRICE_MAX = 100_000;
export const DEFAULT_COLOR = '#3057ee';

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const IMAGE_MAX_BYTES = 15 * 1024 * 1024;

// «xn--» und Ähnliches ist für Domains mit Umlauten reserviert, darum kein doppelter Bindestrich an dieser Stelle.
const HANDLE = /^(?!..--)[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
export const isHandle = (value: string) => HANDLE.test(value);

const RESERVED = new Set(
  `about admin aera ovateo agb alerts anmelden api app assets auth beta billing blog cdn checkout cdn-cgi community
  dashboard datenschutz demo dev developer docs einwilligung email explore faq feedback fotos ftp help hilfe home
  images imap impressum info intern jobs kontakt konto kurse legal live login mail media moderation news
  nutzungsbedingungen payments pop postmaster presse press preview privacy pro registrieren root security seite
  shop sicherheit smtp sponsoring staging start static status stripe studio support system team terms test webhooks
  webmail webmaster www`
    .split(/\s+/)
    .filter(Boolean),
);
export const isReserved = (handle: string) => RESERVED.has(handle);

/** Vorschlag für die Adresse aus dem Namen: «Zoë Müller» wird zu «zoemueller». */
export const toHandle = (name: string) =>
  name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 30);
