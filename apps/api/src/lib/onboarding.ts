import {
  DEFAULT_COLOR,
  FEATURES,
  isAvailable,
  suggestedFeatures,
  suggestedPrices,
} from '@aera/core/onboarding';
import { FIRST_BLOCKS } from '@aera/core/link-page';
import type { DbLike } from '@aera/db';
import type { FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import type { Env } from '../env';
import { requireAuth } from '../plugins/sessions';
import { VISITOR_COOKIE } from '../routes/privacy';
import { isMinor } from './birth-date';
import { hasAnalyticsConsent } from './consent';
import { avatarView, imageView } from './images';

export const LAST_STEP = 5;

const offerSchema = z.object({
  kind: z.enum(['tier', 'tips', 'skip']),
  tier_name: z.string().optional(),
  monthly_price: z.object({ amount_minor: z.number(), currency: z.enum(['CHF', 'EUR', 'USD']) }).optional(),
});
export type Offer = z.infer<typeof offerSchema>;

/** Inhalt von `creators.onboarding_data`: was noch keinen Platz in den eigentlichen Tabellen hat. */
import { blueprint } from '@aera/core/episodes';
export const dataSchema = z.object({
  blueprint: blueprint.optional(),
  from_patreon: z.boolean().default(false),
  offer: offerSchema.nullable().default(null),
});

/** Eigene Wahl der Schalter, sonst die Vorbelegung nach Creator-Typ. */
export function resolveFeatures(types: string[], chosen: { feature: string; enabled: boolean }[]) {
  const suggested = suggestedFeatures(types);
  return FEATURES.map((key) => ({
    key,
    enabled: isAvailable(key) && (chosen.find((c) => c.feature === key)?.enabled ?? suggested.includes(key)),
    available: isAvailable(key),
  }));
}

export async function guardianStatus(db: DbLike, creatorId: string, birthDate: Date | null) {
  if (!isMinor(birthDate)) return 'not_required';
  const consent = await db.guardian_consents.findFirst({
    where: { creator_id: creatorId },
    orderBy: { created_at: 'desc' },
    select: { status: true },
  });
  return !consent || consent.status === 'revoked' ? 'required' : consent.status;
}

/** Schema `Onboarding` aus openapi.yaml. */
export async function onboardingView(db: DbLike, env: Env, userId: string) {
  const [user, creator] = await Promise.all([
    db.users.findUniqueOrThrow({ where: { id: userId }, select: { birth_date: true } }),
    db.creators.findFirst({ where: { owner_user_id: userId, status: { not: 'deleted' } } }),
  ]);
  const types = creator?.creator_types ?? [];
  const [chosen, theme, avatar, cover, guardian] = creator
    ? await Promise.all([
        db.creator_features.findMany({ where: { creator_id: creator.id } }),
        db.themes.findUnique({ where: { creator_id: creator.id } }),
        creator.avatar_media_id && db.media_assets.findUnique({ where: { id: creator.avatar_media_id } }),
        creator.cover_media_id && db.media_assets.findUnique({ where: { id: creator.cover_media_id } }),
        guardianStatus(db, creator.id, user.birth_date),
      ])
    : [[], null, null, null, 'not_required'];
  const data = dataSchema.parse(creator?.onboarding_data ?? {});
  return {
    step: creator?.onboarding_step ?? 1,
    completed: creator?.onboarding_completed_at != null,
    name: creator?.name ?? null,
    handle: creator?.handle ?? null,
    birth_date: user.birth_date?.toISOString().slice(0, 10) ?? null,
    creator_types: types,
    features: resolveFeatures(types, chosen),
    suggested_features: suggestedFeatures(types),
    avatar: avatarView(env, avatar || null),
    cover: imageView(env, cover || null),
    accent_color: theme?.accent_color ?? null,
    offer: data.offer,
    guardian_consent_status: guardian,
    from_patreon: data.from_patreon,
    blueprint: data.blueprint,
    suggested_price: {
      amount_minor: suggestedPrices(types).price,
      currency: creator?.default_currency ?? 'CHF',
    },
  };
}

type OnboardingEvent = 'entered' | 'saved' | 'skipped' | 'completed';

/** Misst Abbruchquote und Zeit bis zum Entwurf (ON-11). Jedes Ereignis zählt je Creator und Schritt einmal. */
export async function track(db: DbLike, creatorId: string, events: [step: number, event: OnboardingEvent][]) {
  for (const [step, event] of events) {
    const known = await db.onboarding_events.count({ where: { creator_id: creatorId, step, event } });
    if (!known) await db.onboarding_events.create({ data: { creator_id: creatorId, step, event } });
  }
}

/** Ordnet eine Entscheidung von vor der Anmeldung dem Konto zu und sagt, ob gemessen werden darf. */
export async function mayMeasure(db: DbLike, request: FastifyRequest) {
  const { userId } = requireAuth(request);
  const visitor = z.uuid().safeParse(request.cookies[VISITOR_COOKIE]);
  if (visitor.success) {
    await db.privacy_consents.updateMany({
      where: { anonymous_id: visitor.data, user_id: null },
      data: { user_id: userId },
    });
  }
  return hasAnalyticsConsent(db, userId);
}

const startKey = (userId: string) => `onboarding-start:${userId}`;

/** Schritt 1 beginnt, bevor es einen Creator gibt. Redis merkt sich, welches Ereignis später zu ihm gehört. */
export async function trackStart(db: DbLike, redis: Redis, userId: string) {
  if (await redis.exists(startKey(userId))) return;
  const event = await db.onboarding_events.create({ data: { step: 1, event: 'entered' } });
  await redis.set(startKey(userId), event.id, 'EX', 90 * 24 * 3600, 'NX');
}

export async function claimStart(db: DbLike, redis: Redis, userId: string, creatorId: string) {
  const id = await redis.getdel(startKey(userId));
  if (id)
    await db.onboarding_events.updateMany({
      where: { id, creator_id: null },
      data: { creator_id: creatorId },
    });
}

/**
 * Macht aus den Angaben eine Seite im Entwurf: Schalter, Farbe, Startseite mit Abschnitten und das erste Angebot.
 * Die Stufe bleibt ein Entwurf, bis ihre Vorteile stehen (MB-5).
 */
export async function finishOnboarding(db: DbLike, creatorId: string, userId: string, offer: Offer) {
  const creator = await db.creators.findUniqueOrThrow({
    where: { id: creatorId },
    include: { creator_features: true },
  });
  const features = resolveFeatures(creator.creator_types, creator.creator_features).map(
    ({ key, enabled }) => ({
      feature: key,
      enabled:
        enabled ||
        (offer.kind === 'tier' && key === 'memberships') ||
        (offer.kind === 'tips' && key === 'tips'),
    }),
  );
  await db.creator_features.deleteMany({ where: { creator_id: creatorId } });
  await db.creator_features.createMany({ data: features.map((f) => ({ creator_id: creatorId, ...f })) });
  await db.themes.upsert({
    where: { creator_id: creatorId },
    create: { creator_id: creatorId, accent_color: DEFAULT_COLOR },
    update: {},
  });

  const on = (...keys: string[]) => features.some((f) => f.enabled && keys.includes(f.feature));
  const goal = dataSchema.parse(creator.onboarding_data).blueprint?.goal;
  const sections = [
    'header',
    'about',
    ...(on('memberships', 'tips') ? ['offers'] : []),
    ...(on('shop') ? ['shop'] : []),
    ...(goal && on('courses') ? ['courses'] : []),
    ...(on('posts') ? ['posts'] : []),
  ];
  if ((goal === 'shop' || goal === 'stream') && sections.includes('shop')) {
    sections.splice(sections.indexOf('shop'), 1);
    sections.splice(1, 0, 'shop');
  }
  const page = await db.pages.create({ data: { creator_id: creatorId, kind: 'home' } });
  await db.page_sections.createMany({
    data: sections.map((kind, position) => ({ creator_id: creatorId, page_id: page.id, kind, position })),
  });
  const links = await db.pages.create({ data: { creator_id: creatorId, kind: 'links' } });
  await db.page_sections.createMany({
    data: FIRST_BLOCKS.map((kind, position) => ({
      creator_id: creatorId,
      page_id: links.id,
      kind,
      position,
    })),
  });

  if (offer.kind === 'tier' && offer.tier_name && offer.monthly_price) {
    const { amount_minor, currency } = offer.monthly_price;
    const tier = await db.tiers.create({ data: { creator_id: creatorId, name: offer.tier_name, rank: 1 } });
    await db.prices.create({
      data: {
        creator_id: creatorId,
        tier_id: tier.id,
        currency,
        billing_interval: 'month',
        amount_minor,
        created_by: userId,
      },
    });
    await db.sales_settings_log.create({
      data: {
        creator_id: creatorId,
        target_type: 'tier',
        target_id: tier.id,
        changed_by: userId,
        after: { prices: [{ amount_minor, currency, billing_interval: 'month' }] },
      },
    });
  }
}
