import { PAYOUT_COUNTRIES, type PayoutCountry } from '@aera/core/page';
import type { creators, Db, payout_accounts } from '@aera/db';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isMinor } from '../lib/birth-date';
import type { Payouts } from '../lib/payouts';
import { invalidField, notFound, Problem } from '../lib/problem';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const accountBody = z.strictObject({
  country: z.enum(Object.keys(PAYOUT_COUNTRIES) as [PayoutCountry]),
  payout_currency: z.enum(['CHF', 'EUR', 'USD']),
});
const SYNC_SECONDS = 20;

/** Übernimmt den Stand von Stripe. Ob Geld fliessen darf, entscheidet allein diese Abfrage. */
async function sync(db: Db, payouts: Payouts, account: payout_accounts) {
  const { active, requirements } = await payouts.status(account.stripe_account_id);
  return db.payout_accounts.update({
    where: { creator_id: account.creator_id },
    data: {
      charges_enabled: active,
      payouts_enabled: active,
      requirements_due: requirements,
      verified_at: active ? (account.verified_at ?? new Date()) : account.verified_at,
    },
  });
}

const missing = (account: payout_accounts | null) => (account?.requirements_due ?? []) as string[];

/** Wie weit Stripe mit der Prüfung der Person ist. */
export function identityStatus(account: payout_accounts | null) {
  if (!account) return 'not_started';
  if (account.payouts_enabled) return 'active';
  return missing(account).length ? 'requirements_due' : 'verifying';
}

/** Schema `PayoutAccount` aus openapi.yaml. */
function payoutView(creator: creators, account: payout_accounts | null) {
  return {
    status: identityStatus(account),
    holder: account?.holder ?? 'creator',
    country: account?.country ?? null,
    payout_currency: account?.payout_currency ?? null,
    payout_interval: account?.payout_interval ?? 'weekly',
    requirements_due: missing(account),
    payouts_held: creator.payouts_held_at !== null,
    hold_reason: null,
    review_status: creator.review_status,
    review_reason: creator.review_reason,
  };
}

export async function payoutRoutes(app: App) {
  const { db, redis, payouts } = app.ctx;
  const provider = () => {
    if (!payouts) throw new Problem(409, 'payouts_unavailable', 'Auszahlungen sind noch nicht eingerichtet');
    return payouts;
  };
  const load = async (id: string) => {
    const creator = await db.creators.findUniqueOrThrow({ where: { id } });
    return { creator, account: await db.payout_accounts.findUnique({ where: { creator_id: id } }) };
  };

  app.get('/payout-account', { config: { access: 'user' } }, async (request) => {
    const { creator, account } = await load(requireCreator(request).creatorId);
    let current = account;
    // Meldungen von Stripe können sich verspäten; wer zurückkommt, soll trotzdem den neuen Stand sehen.
    if (
      account &&
      !account.payouts_enabled &&
      payouts &&
      (await redis.set(`payout-sync:${creator.id}`, '1', 'EX', SYNC_SECONDS, 'NX'))
    ) {
      try {
        current = await sync(db, payouts, account);
      } catch (err) {
        request.log.warn({ err }, 'Stand der Auszahlung liess sich nicht abfragen');
      }
    }
    return payoutView(creator, current);
  });

  app.post(
    '/payout-account',
    { config: { access: 'second_factor' }, schema: { body: accountBody } },
    async (request, reply) => {
      const { creatorId, userId } = requireCreator(request);
      const { country, payout_currency } = request.body;
      if (PAYOUT_COUNTRIES[country] !== payout_currency) {
        throw invalidField('payout_currency', 'unsupported', 'Diese Währung passt nicht zum Land');
      }
      const user = await db.users.findUniqueOrThrow({ where: { id: userId } });
      if (isMinor(user.birth_date)) {
        // Offen bleibt, ob Stripe Konten auf den Namen eines Elternteils zulässt.
        throw new Problem(409, 'payout_minor_unavailable', 'Für Minderjährige ist das noch nicht möglich');
      }
      const { creator, account } = await load(creatorId);
      let id = account?.stripe_account_id;
      if (!id) {
        id = await provider().createAccount({
          creatorId,
          name: creator.name,
          email: user.email!,
          country,
          currency: payout_currency,
        });
        await db.payout_accounts.upsert({
          where: { creator_id: creatorId },
          create: {
            creator_id: creatorId,
            stripe_account_id: id,
            account_type: 'express',
            country,
            payout_currency,
          },
          update: {},
        });
      }
      return reply.code(201).send({ url: await provider().onboardingUrl(id) });
    },
  );

  app.post('/payout-account/link', { config: { access: 'second_factor' } }, async (request) => {
    const { account } = await load(requireCreator(request).creatorId);
    if (!account) throw new Problem(409, 'payout_not_started', 'Es gibt noch kein Auszahlungskonto');
    return { url: await provider().onboardingUrl(account.stripe_account_id) };
  });
}

/**
 * Meldungen zu Auszahlungskonten. Sie nennen nur das Konto; der Stand wird frisch abgefragt. Schlägt das fehl,
 * antwortet die API mit einem Fehler, und Stripe stellt die Meldung erneut zu.
 */
export async function stripeAccountWebhook(app: FastifyInstance) {
  const { db, payouts } = app.ctx;
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_request, body, done) =>
    done(null, body),
  );
  app.post('/webhooks/stripe/accounts', async (request, reply) => {
    if (!payouts) throw notFound();
    let id: string | null;
    try {
      id = payouts.readNotification(
        request.body as Buffer,
        String(request.headers['stripe-signature'] ?? ''),
      );
    } catch {
      throw new Problem(401, 'signature_invalid', 'Signatur ist ungültig');
    }
    const account = id && (await db.payout_accounts.findUnique({ where: { stripe_account_id: id } }));
    if (account) await sync(db, payouts, account);
    return reply.code(200).send();
  });
}
