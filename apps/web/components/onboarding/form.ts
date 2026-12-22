import { DEFAULT_COLOR, suggestedPrices, type Feature } from '@aera/core/onboarding';
import { parsePrice } from '@/lib/money';
import type { Offer, Onboarding } from '@/lib/types';
import type { Messages } from '@/messages';
import type { PageContent } from '../creator-page';

/** Kacheln in Schritt 2 und die Creator-Typen, für die sie stehen. */
export const TILES = {
  streamer: ['streamer'],
  video: ['video', 'podcast'],
  music: ['music'],
  art: ['art', 'photography'],
  writing: ['writing'],
  education: ['education', 'coaching'],
  community: ['community'],
} as const;
export type Tile = keyof typeof TILES;
export const TILE_NAMES = Object.keys(TILES) as Tile[];

export interface Picture {
  id: string | null;
  url: string;
}
export interface Form {
  name: string;
  handle: string;
  /** Solange die Adresse nicht von Hand geändert wurde, folgt sie dem Namen. */
  handleTouched: boolean;
  birth: [day: string, month: string, year: string];
  fromPatreon: boolean;
  tiles: Tile[];
  features: Onboarding['features'];
  avatar: Picture | null;
  cover: Picture | null;
  color: string;
  offer: { kind: 'tier' | 'tips'; tierName: string; price: string };
}
export type SetForm = (change: Partial<Form>) => void;

const picture = (image: Onboarding['avatar']) => image && { id: image.media_id, url: image.url };
const priceText = (minor: number) => String(minor % 100 ? (minor / 100).toFixed(2) : minor / 100);
export const typesOf = (tiles: Tile[]) => tiles.flatMap((tile) => [...TILES[tile]]);

/** Vorschlag für Schritt 5 nach Tätigkeit und eingeschalteten Funktionen. */
export function suggestOffer(tiles: Tile[], features: Form['features'], t: Messages): Form['offer'] {
  const on = (key: Feature) => features.some((f) => f.key === key && f.enabled);
  return {
    kind: on('tips') && !on('memberships') ? 'tips' : 'tier',
    tierName: t.onboarding.tierNames[tiles[0] ?? 'streamer'],
    price: priceText(suggestedPrices(typesOf(tiles)).price),
  };
}

export function toForm(data: Onboarding, t: Messages): Form {
  const [year = '', month = '', day = ''] = data.birth_date?.split('-') ?? [];
  const tiles = TILE_NAMES.filter((tile) =>
    TILES[tile].some((type) => data.creator_types.includes(type)),
  ).sort((a, b) => data.creator_types.indexOf(TILES[a][0]) - data.creator_types.indexOf(TILES[b][0]));
  const suggested = suggestOffer(tiles, data.features, t);
  const { offer } = data;
  return {
    name: data.name ?? '',
    handle: data.handle ?? '',
    handleTouched: data.handle !== null,
    birth: [day, month, year],
    fromPatreon: data.from_patreon,
    tiles,
    features: data.features,
    avatar: picture(data.avatar),
    cover: picture(data.cover),
    color: data.accent_color ?? DEFAULT_COLOR,
    offer:
      offer && offer.kind !== 'skip'
        ? {
            kind: offer.kind,
            tierName: offer.tier_name ?? suggested.tierName,
            price: offer.monthly_price ? priceText(offer.monthly_price.amount_minor) : suggested.price,
          }
        : suggested,
  };
}

/** Datum als «1996-03-14» oder null, wenn es den Tag nicht gibt. */
export function birthDate([day, month, year]: Form['birth']): string | null {
  if (!/^\d{1,2}$/.test(day) || !/^\d{1,2}$/.test(month) || !/^(19|20)\d{2}$/.test(year)) return null;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) && date < new Date()
    ? iso
    : null;
}

/** Inhalt der Anfrage für einen Schritt. */
export function stepBody(step: number, form: Form): object {
  if (step === 1) {
    return {
      name: form.name.trim(),
      handle: form.handle,
      birth_date: birthDate(form.birth),
      from_patreon: form.fromPatreon,
    };
  }
  if (step === 2) return { creator_types: typesOf(form.tiles) };
  if (step === 3) {
    return {
      features: form.features.filter((f) => f.available).map(({ key, enabled }) => ({ key, enabled })),
    };
  }
  if (step === 4) {
    return {
      avatar_media_id: form.avatar?.id ?? null,
      cover_media_id: form.cover?.id ?? null,
      accent_color: form.color,
    };
  }
  const { kind, tierName, price } = form.offer;
  return kind === 'tips'
    ? { kind }
    : {
        kind,
        tier_name: tierName.trim(),
        monthly_price: { amount_minor: parsePrice(price), currency: 'CHF' },
      };
}

const enabled = (features: Form['features']) => features.filter((f) => f.enabled).map((f) => f.key);

/** Seite, wie sie aus den bisherigen Eingaben entsteht. In Schritt 5 zeigt sie das gewählte Angebot. */
export function previewOf(form: Form, step: number): PageContent {
  const { kind, tierName, price } = form.offer;
  const features = enabled(form.features);
  const offering = step === 5;
  const extra: Feature = kind === 'tier' ? 'memberships' : 'tips';
  return {
    name: form.name,
    avatar: form.avatar?.url ?? null,
    cover: form.cover?.url ?? null,
    color: form.color,
    features: offering && !features.includes(extra) ? [...features, extra] : features,
    tier: offering && kind === 'tier' ? { name: tierName, price: parsePrice(price) } : null,
    tips: offering ? kind === 'tips' : false,
  };
}

export function pageOf(data: Onboarding): PageContent {
  const offer: Offer | null = data.offer;
  return {
    name: data.name ?? '',
    avatar: data.avatar?.url ?? null,
    cover: data.cover?.url ?? null,
    color: data.accent_color ?? DEFAULT_COLOR,
    features: enabled(data.features),
    tier:
      offer?.kind === 'tier' && offer.monthly_price
        ? { name: offer.tier_name ?? '', price: offer.monthly_price.amount_minor }
        : null,
    tips: offer?.kind === 'tips',
  };
}
