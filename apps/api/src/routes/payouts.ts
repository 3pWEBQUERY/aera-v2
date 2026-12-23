import { PAYOUT_COUNTRIES, type PayoutCountry } from '@aera/core/page';
import type { creators, Db, payout_accounts } from '@aera/db';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isMinor } from '../lib/birth-date';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import type { PayoutInterval, Payouts } from '../lib/payouts';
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
  // Stripe zahlt sonst täglich aus; mit der Freigabe gilt der Rhythmus, den das Studio nennt. Lässt er sich nicht
  // einstellen, hält das die Freigabe nicht auf, und das Studio nennt den von Stripe.
  let payout_interval = account.payout_interval;
  if (active && !account.verified_at)
    await payouts
      .setInterval(account.stripe_account_id, payout_interval as PayoutInterval)
      .catch(() => (payout_interval = 'daily'));
  return db.payout_accounts.update({
    where: { creator_id: account.creator_id },
    data: {
      payout_interval,
      charges_enabled: active,
      payouts_enabled: active,
      requirements_due: requirements,
      verified_at: active ? (account.verified_at ?? new Date()) : account.verified_at,
    },
  });
}

/** Schema `PayoutAccount` aus openapi.yaml. */
function payoutView(creator: creators, account: payout_accounts | null) {
  const requirements_due = (account?.requirements_due ?? []) as string[];
  return {
    status: !account
      ? 'not_started'
      : account.payouts_enabled
        ? 'active'
        : requirements_due.length
          ? 'requirements_due'
          : 'verifying',
    holder: account?.holder ?? 'creator',
    country: account?.country ?? null,
    payout_currency: account?.payout_currency ?? null,
    payout_interval: account?.payout_interval ?? 'weekly',
    requirements_due,
    payouts_held: creator.payouts_held_at !== null,
    hold_reason: null,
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

  app.patch(
    '/payout-account',
    {
      config: { access: 'second_factor' },
      schema: { body: z.strictObject({ payout_interval: z.enum(['daily', 'weekly', 'monthly']) }) },
    },
    async (request) => {
      const { payout_interval } = request.body;
      const { creator, account } = await load(requireCreator(request).creatorId);
      if (!account) throw new Problem(409, 'payout_not_started', 'Es gibt noch kein Auszahlungskonto');
      // Vor der Freigabe nimmt Stripe die Einstellung noch nicht an; sync holt sie dann nach.
      if (account.verified_at) await provider().setInterval(account.stripe_account_id, payout_interval);
      return payoutView(
        creator,
        await db.payout_accounts.update({ where: { creator_id: creator.id }, data: { payout_interval } }),
      );
    },
  );

  app.get('/balance', { config: { access: 'second_factor' } }, async (request) => {
    const { creator, account } = await load(requireCreator(request).creatorId);
    const [transfers, available] = await Promise.all([
      db.transfers.findMany({
        where: { creator_id: creator.id, status: { in: ['scheduled', 'awaiting_delivery', 'held'] } },
        select: {
          currency: true,
          amount_minor: true,
          reversed_minor: true,
          status: true,
          release_at: true,
        },
      }),
      account && payouts
        ? payouts.balance(account.stripe_account_id).catch((err: unknown) => {
            request.log.warn({ err }, 'Guthaben bei Stripe liess sich nicht abfragen');
            return null;
          })
        : [],
    ]);
    const isHeld = (t: { status: string }) => creator.payouts_held_at !== null || t.status === 'held';
    const sum = (rows: typeof transfers) => {
      const sums = new Map<string, number>();
      for (const row of rows)
        sums.set(row.currency, (sums.get(row.currency) ?? 0) + Number(row.amount_minor - row.reversed_minor));
      return [...sums]
        .filter(([, amount]) => amount)
        .map(([currency, amount_minor]) => ({ amount_minor, currency }));
    };
    const waiting = transfers.filter((t) => !isHeld(t));
    const next = waiting
      .flatMap((t) => (t.status === 'scheduled' && t.release_at ? [t.release_at.getTime()] : []))
      .sort((a, b) => a - b)[0];
    return {
      available:
        available &&
        available
          .filter(({ amount }) => amount)
          .map(({ amount, currency }) => ({ amount_minor: amount, currency })),
      pending: sum(waiting),
      held: sum(transfers.filter(isHeld)),
      next_release_at: next === undefined ? null : new Date(next),
    };
  });

  app.get(
    '/payouts',
    { config: { access: 'second_factor' }, schema: { querystring: pageQuery } },
    async (request) => {
      const { creatorId: creator_id } = requireCreator(request);
      const { account } = await load(creator_id);
      if (
        account &&
        payouts &&
        (await redis.set(`payout-list:${creator_id}`, '1', 'EX', SYNC_SECONDS, 'NX'))
      ) {
        try {
          // Von alt nach neu, damit die Reihenfolge der IDs stimmt.
          for (const p of (await payouts.recent(account.stripe_account_id)).reverse()) {
            const data = { status: p.status, arrival_date: p.arrivalDate, failure_reason: p.failure };
            await db.payouts.upsert({
              where: { stripe_payout_id: p.id },
              create: {
                ...data,
                creator_id,
                stripe_payout_id: p.id,
                currency: p.currency,
                amount_minor: p.amount,
                created_at: p.createdAt,
              },
              update: data,
            });
          }
        } catch (err) {
          request.log.warn({ err }, 'Auszahlungen liessen sich nicht abfragen');
        }
      }
      const { where, ...args } = pageArgs(request.query);
      const rows = await db.payouts.findMany({ where: { ...where, creator_id }, ...args });
      return page(rows, request.query.limit, (row) => ({
        id: row.id,
        amount: { amount_minor: Number(row.amount_minor), currency: row.currency },
        status: row.status,
        arrival_date: row.arrival_date?.toISOString().slice(0, 10) ?? null,
        failure_reason: row.failure_reason,
      }));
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
