import {
  CREATOR_TYPES,
  FEATURES,
  isAvailable,
  isHandle,
  isReserved,
  NAME_MAX,
  PRICE_MAX,
  PRICE_MIN,
  suggestedFeatures,
} from '@aera/core/onboarding';
import { blueprint, starter } from '@aera/core/episodes';
import { FEES } from '@aera/core/fees';
import { coverCrop } from '@aera/core/page';
import type { DbLike, Prisma } from '@aera/db';
import { recordReferral } from '@aera/db/referrals';
import { z } from 'zod';
import { withAvatar } from '../lib/avatar';
import { checkBirthDate, isMinor } from '../lib/birth-date';
import {
  claimStart,
  dataSchema,
  finishOnboarding,
  guardianStatus,
  LAST_STEP,
  mayMeasure,
  onboardingView,
  track,
  trackStart,
} from '../lib/onboarding';
import { invalidField, mfaRequired, Problem } from '../lib/problem';
import { requireFlag } from '../lib/platform';
import { requireAuth } from '../plugins/sessions';
import { parseBody, type App } from '../plugins/validation';

const text = z.string().trim().min(1).max(NAME_MAX);
const handle = z.string().trim().toLowerCase();
const step1 = z.strictObject({
  name: text,
  handle,
  birth_date: z.iso.date(),
  from_patreon: z.boolean().optional(),
  /** Code aus einem Werbelink (W-2). Zählt nur, wenn der Creator jetzt entsteht. */
  referral_code: z.string().max(40).optional(),
});
const step2 = z.strictObject({
  blueprint: blueprint.nullable().optional(),
  fast: z.boolean().optional(),
  creator_types: z.array(z.enum(CREATOR_TYPES)).max(CREATOR_TYPES.length),
});
const step3 = z.strictObject({
  features: z
    .array(z.strictObject({ key: z.enum(FEATURES), enabled: z.boolean(), available: z.boolean().optional() }))
    .max(FEATURES.length),
});
const step4 = z.strictObject({
  avatar_crop: coverCrop.optional(),
  avatar_media_id: z.uuid().nullable().optional(),
  cover_media_id: z.uuid().nullable().optional(),
  accent_color: z
    .string()
    .toLowerCase()
    .regex(/^#[0-9a-f]{6}$/)
    .optional(),
});
const step5 = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('tier'),
    tier_name: text,
    monthly_price: z.strictObject({
      amount_minor: z.number().int().min(PRICE_MIN).max(PRICE_MAX),
      currency: z.enum(['CHF', 'EUR', 'USD']),
    }),
  }),
  z.strictObject({ kind: z.literal('tips') }),
  z.strictObject({ kind: z.literal('skip') }),
]);

const isUniqueViolation = (err: unknown) => (err as { code?: string }).code === 'P2002';
const handleTaken = () => new Problem(409, 'handle_taken', 'Diese Adresse ist schon vergeben');

export async function onboardingRoutes(app: App) {
  const { db, redis, env } = app.ctx;

  app.get('/onboarding', { config: { access: 'user' } }, async (request) => {
    const { userId, creatorId } = requireAuth(request);
    if (!creatorId && (await mayMeasure(db, request))) await trackStart(db, redis, userId);
    return onboardingView(db, env, userId);
  });

  app.get(
    '/handles/:handle',
    { config: { perMinute: 60 }, schema: { params: z.object({ handle: handle.pipe(z.string().max(60)) }) } },
    async (request) => {
      const wanted = request.params.handle;
      const answer = (reason: 'taken' | 'reserved' | 'invalid' | null, suggestions: string[] = []) => ({
        handle: wanted,
        available: reason === null,
        reason,
        suggestions,
      });
      if (!isHandle(wanted)) return answer('invalid');
      const ideas = [`${wanted}-offiziell`, `${wanted}live`, `von${wanted}`, `${wanted}-seite`].filter(
        (h) => isHandle(h) && !isReserved(h),
      );
      const used = await db.creators.findMany({
        where: { handle: { in: [wanted, ...ideas] } },
        select: { handle: true, owner_user_id: true },
      });
      const free = ideas.filter((h) => !used.some((u) => u.handle === h)).slice(0, 3);
      if (isReserved(wanted)) return answer('reserved', free);
      const owner = used.find((u) => u.handle === wanted)?.owner_user_id;
      return owner && owner !== request.auth?.userId ? answer('taken', free) : answer(null);
    },
  );

  app.put(
    '/onboarding/steps/:step',
    {
      config: { access: 'user' },
      schema: {
        params: z.object({ step: z.coerce.number().int().min(1).max(LAST_STEP) }),
        querystring: z.object({ complete: z.stringbool().default(true) }),
        body: z.record(z.string(), z.unknown()),
      },
    },
    async (request) => {
      const auth = requireAuth(request);
      const { step } = request.params;
      // Schritt 1 legt den Creator an und prüft darum immer alles.
      const complete = request.query.complete || step === 1;
      const measure = await mayMeasure(db, request);

      if (step === 1) {
        const input = parseBody(step1, request.body);
        if (!auth.creatorId) await requireFlag(db, 'creator_sign_up');
        const birth_date = checkBirthDate(input.birth_date);
        if (!isHandle(input.handle)) throw invalidField('handle', 'invalid', 'Adresse ist ungültig');
        if (isReserved(input.handle)) throw handleTaken();
        // Mit der Seite wird der zweite Faktor zur Pflicht. Wer ihn verloren hat, soll das vorher merken.
        if (!auth.creatorId && auth.hasPasskey && !auth.mfaVerified) throw mfaRequired();
        try {
          await db.$transaction(async (tx) => {
            const user = await tx.users.update({ where: { id: auth.userId }, data: { birth_date } });
            const known = await tx.creators.findUnique({ where: { owner_user_id: auth.userId } });
            if (known?.onboarding_completed_at) throw alreadyCompleted();
            const data = dataSchema.parse(known?.onboarding_data ?? {});
            const onboarding_data = { ...data, from_patreon: input.from_patreon ?? data.from_patreon };
            const { name, handle } = input;
            const creator = await tx.creators.upsert({
              where: { owner_user_id: auth.userId },
              create: {
                owner_user_id: auth.userId,
                name,
                handle,
                locale: user.locale,
                onboarding_step: 2,
                onboarding_data,
              },
              update: { name, handle, onboarding_data },
            });
            if (!known && input.referral_code)
              await recordReferral(tx, input.referral_code, creator.id, FEES.referralBps);
            if (!isMinor(birth_date)) {
              await tx.guardian_consents.updateMany({
                where: { creator_id: creator.id, status: 'requested' },
                data: { status: 'revoked' },
              });
            }
            if (measure) {
              await claimStart(tx, redis, auth.userId, creator.id);
              await track(tx, creator.id, [
                [1, 'completed'],
                [2, 'entered'],
              ]);
            }
          });
        } catch (err) {
          if (isUniqueViolation(err)) throw handleTaken();
          throw err;
        }
        return onboardingView(db, env, auth.userId);
      }

      const { creatorId } = auth;
      if (!creatorId) throw stepLocked();
      const look = step === 4 ? parseBody(step4, request.body) : undefined;
      const saveStep = async (tx: DbLike, applyAvatar: (tx: DbLike) => Promise<void>) => {
        await tx.$queryRaw`select id from creators where id = ${creatorId}::uuid for update`;
        const creator = await tx.creators.findUniqueOrThrow({
          where: { id: creatorId },
          include: { users_creators_owner_user_idTousers: { select: { birth_date: true } } },
        });
        if (creator.onboarding_completed_at) throw alreadyCompleted();
        if (creator.onboarding_step < step) throw stepLocked();
        const birthDate = creator.users_creators_owner_user_idTousers.birth_date;
        if ((await guardianStatus(tx, creatorId, birthDate)) === 'required') {
          throw new Problem(409, 'guardian_consent_required', 'Zuerst braucht es die gesetzliche Vertretung');
        }

        const update: Prisma.creatorsUncheckedUpdateInput = {};
        let skipped = false;
        if (step === 2) {
          const input = parseBody(step2, request.body);
          const data = dataSchema.parse(creator.onboarding_data);
          const plan = input.blueprint;
          update.creator_types = [...new Set(input.creator_types)];
          if (plan) {
            const {
              theme: { color, ...style },
              types,
              features,
            } = starter(plan);
            update.creator_types = types;
            update.onboarding_data = {
              ...data,
              blueprint: plan,
              from_patreon: data.from_patreon || plan.goal === 'patreon',
            };
            if (data.blueprint?.field !== plan.field || data.blueprint.goal !== plan.goal) {
              await tx.creator_features.deleteMany({ where: { creator_id: creatorId } });
              await tx.creator_features.createMany({
                data: FEATURES.map((feature) => ({
                  creator_id: creatorId,
                  feature,
                  enabled: features.includes(feature),
                })),
              });
              const theme = { ...style, accent_color: color };
              await tx.themes.upsert({
                where: { creator_id: creatorId },
                create: { creator_id: creatorId, ...theme },
                update: theme,
              });
            }
          } else if (plan === null && data.blueprint) {
            delete data.blueprint;
            update.onboarding_data = data;
            await tx.creator_features.deleteMany({ where: { creator_id: creatorId } });
            await tx.themes.updateMany({
              where: { creator_id: creatorId },
              data: { accent_color: '#3057ee', layout: 'split', mode: 'auto', font: 'system' },
            });
          }
          if (plan && complete && input.fast) update.onboarding_step = LAST_STEP;
        } else if (step === 3) {
          const { features } = parseBody(step3, request.body);
          if (features.some((f) => f.enabled && !isAvailable(f.key))) {
            throw invalidField('features', 'unavailable', 'Dieser Bereich ist noch nicht verfügbar');
          }
          // Gespeichert wird nur, was von der Vorbelegung abweicht. So folgt der Rest einem geänderten Creator-Typ.
          const suggested = suggestedFeatures(creator.creator_types);
          const keys = features.map((f) => f.key);
          await tx.creator_features.deleteMany({ where: { creator_id: creatorId, feature: { in: keys } } });
          await tx.creator_features.createMany({
            data: features
              .filter((f) => f.enabled !== suggested.includes(f.key))
              .map((f) => ({ creator_id: creatorId, feature: f.key, enabled: f.enabled })),
            skipDuplicates: true,
          });
        } else if (look) {
          const { accent_color, avatar_crop, ...images } = look;
          for (const [field, id] of Object.entries(images)) {
            if (!id) continue;
            const usable = await tx.media_assets.count({
              where: {
                id,
                creator_id: creatorId,
                purpose: 'public_image',
                status: 'ready',
                deleted_at: null,
              },
            });
            if (!usable) throw invalidField(field, 'not_found', 'Dieses Bild gibt es nicht');
          }
          if (avatar_crop) await applyAvatar(tx);
          Object.assign(update, images);
          if (accent_color) {
            await tx.themes.upsert({
              where: { creator_id: creatorId },
              create: { creator_id: creatorId, accent_color },
              update: { accent_color },
            });
          }
        } else {
          const offer = parseBody(step5, request.body);
          if (offer.kind === 'tier' && offer.monthly_price.currency !== creator.default_currency) {
            throw invalidField(
              'monthly_price.currency',
              'invalid',
              'Der Preis steht in der Währung der Seite',
            );
          }
          skipped = offer.kind === 'skip';
          update.onboarding_data = { ...dataSchema.parse(creator.onboarding_data), offer };
          if (complete) {
            await finishOnboarding(tx, creatorId, auth.userId, offer);
            update.onboarding_completed_at = new Date();
          }
        }
        if (complete)
          update.onboarding_step = Math.max(
            creator.onboarding_step,
            step + 1,
            Number(update.onboarding_step ?? 0),
          );
        await tx.creators.update({ where: { id: creatorId }, data: update });
        if (measure) {
          await track(tx, creatorId, [
            [step, complete ? (skipped ? 'skipped' : 'completed') : 'saved'],
            ...(complete && step < LAST_STEP
              ? [[Number(update.onboarding_step), 'entered'] as [number, 'entered']]
              : []),
          ]);
        }
      };
      await withAvatar(app.ctx, look ?? {}, { creator_id: creatorId, purpose: 'public_image' }, (apply) =>
        db.$transaction((tx) => saveStep(tx, apply)),
      );
      return onboardingView(db, env, auth.userId);
    },
  );
}

const alreadyCompleted = () =>
  new Problem(409, 'onboarding_completed', 'Das Onboarding ist schon abgeschlossen');
const stepLocked = () => new Problem(409, 'step_locked', 'Zuerst kommt der Schritt davor');
