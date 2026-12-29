import { hashToken } from '@aera/core/tokens';
import { PAYOUT_COUNTRIES, type PayoutCountry } from '@aera/core/page';
import type { creators, Db, payout_accounts } from '@aera/db';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isMinor } from '../lib/birth-date';
import { page, pageArgs, pageQuery } from '../lib/pagination';
import type { Holder, PayoutInterval, Payouts } from '../lib/payouts';
import { invalidField, notFound, Problem } from '../lib/problem';
import { rateLimit } from '../lib/rate-limit';
import { requireCreator } from '../plugins/sessions';
import type { App } from '../plugins/validation';

const accountBody = z.strictObject({
  country: z.enum(Object.keys(PAYOUT_COUNTRIES) as [PayoutCountry]),
  payout_currency: z.enum(['CHF', 'EUR', 'USD']),
});
const tokenBody = z.strictObject({ token: z.string().min(1).max(200) });
const SYNC_SECONDS = 20;
/** Ein bestätigtes Konto ohne offene Angaben ändert sich selten; die Abfrage fängt verlorene Meldungen auf. */
const CONFIRMED_SYNC_SECONDS = 3600;
const syncKey = (account: { stripe_account_id: string }) => `payout-sync:${account.stripe_account_id}`;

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
  const { db, redis, payouts, sendGuardianPayoutEmail } = app.ctx;
  const provider = () => {
    if (!payouts) throw new Problem(409, 'payouts_unavailable', 'Auszahlungen sind noch nicht eingerichtet');
    return payouts;
  };
  const load = async (id: string) => {
    const creator = await db.creators.findUniqueOrThrow({ where: { id } });
    return { creator, account: await db.payout_accounts.findUnique({ where: { creator_id: id } }) };
  };

  /** Link zu Stripe. Bei der Rückkehr wird der Stand sofort neu abgefragt. */
  async function onboarding(account: { stripe_account_id: string; holder: string }) {
    const holder = account.holder === 'guardian' ? 'guardian' : 'creator';
    const url = await provider().onboardingUrl(account.stripe_account_id, holder);
    await redis.del(syncKey(account));
    return url;
  }

  /** Meldungen von Stripe können sich verspäten; wer zurückkommt, soll trotzdem den neuen Stand sehen. */
  async function refresh(account: payout_accounts, log: FastifyBaseLogger) {
    const settled = account.payouts_enabled && !missing(account).length;
    const seconds = settled ? CONFIRMED_SYNC_SECONDS : SYNC_SECONDS;
    const due = payouts && (await redis.set(syncKey(account), '1', 'EX', seconds, 'NX'));
    if (!due) return account;
    try {
      return await sync(db, payouts, account);
    } catch (err) {
      log.warn({ err }, 'Stand der Auszahlung liess sich nicht abfragen');
      return account;
    }
  }

  /** Unter 18 läuft die Auszahlung über die gesetzliche Vertretung. Ohne ihre Zustimmung gibt es kein Konto. */
  async function grantedConsent(creator_id: string) {
    const consent = await db.guardian_consents.findFirst({ where: { creator_id, status: 'granted' } });
    if (!consent) {
      throw new Problem(409, 'guardian_consent_required', 'Zuerst braucht es die gesetzliche Vertretung');
    }
    return consent;
  }

  /** Der Creator geht direkt zu Stripe, die gesetzliche Vertretung bekommt den Link per E-Mail. */
  async function invite(creatorId: string, account: { stripe_account_id: string; holder: string }) {
    if (account.holder !== 'guardian') {
      return { url: await onboarding(account), sent_to: null };
    }
    const consent = await grantedConsent(creatorId);
    await rateLimit(redis, `guardian-payout:${creatorId}`, 5, 24 * 3600);
    await sendGuardianPayoutEmail({ id: consent.id });
    return { url: null, sent_to: consent.guardian_email };
  }

  /** Konto zum Link aus der E-Mail. Der Link gilt mehrmals, weil sich die Angaben bei Stripe unterbrechen lassen. */
  async function findGuardianAccount(value: string) {
    const link = await db.login_tokens.findFirst({
      where: { token_hash: hashToken(value), purpose: 'guardian_payout', expires_at: { gt: new Date() } },
      include: { guardian_consents: { include: { creators: { include: { payout_accounts: true } } } } },
    });
    const creator = link?.guardian_consents?.creators;
    if (creator?.payout_accounts?.holder !== 'guardian' || link?.guardian_consents?.status !== 'granted') {
      throw new Problem(422, 'link_invalid', 'Der Link ist abgelaufen');
    }
    return { creator, account: creator.payout_accounts };
  }

  app.get('/payout-account', { config: { access: 'user', team: ['finance'] } }, async (request) => {
    const { creator, account } = await load(requireCreator(request).creatorId);
    return payoutView(creator, account && (await refresh(account, request.log)));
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
      const holder: Holder = isMinor(user.birth_date) ? 'guardian' : 'creator';
      const email = holder === 'guardian' ? (await grantedConsent(creatorId)).guardian_email : user.email!;
      const { creator, account } = await load(creatorId);
      // Ab 18 löst ein eigenes Konto jenes der Vertretung ab. Umgekehrt bleibt ein bestehendes Konto.
      if (account && (account.holder === holder || holder === 'guardian')) {
        return reply.code(201).send(await invite(creatorId, account));
      }
      const data = {
        stripe_account_id: await provider().createAccount({
          creatorId,
          holder,
          name: creator.name,
          email,
          country,
          currency: payout_currency,
        }),
        account_type: 'express',
        holder,
        country,
        payout_currency,
      };
      const saved = await db.payout_accounts.upsert({
        where: { creator_id: creatorId },
        create: { creator_id: creatorId, ...data },
        update: account
          ? {
              ...data,
              charges_enabled: false,
              payouts_enabled: false,
              requirements_due: [],
              verified_at: null,
            }
          : {},
      });
      return reply.code(201).send(await invite(creatorId, saved));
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

  app.get('/balance', { config: { access: 'second_factor', team: ['finance'] } }, async (request) => {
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
    // Was schon fällig ist, wartet auf etwas anderes, etwa auf die Prüfung der Seite; dann ist der Tag keine Auskunft.
    const next = waiting
      .flatMap((t) => (t.status === 'scheduled' && t.release_at ? [t.release_at.getTime()] : []))
      .filter((time) => time > Date.now())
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
    { config: { access: 'second_factor', team: ['finance'] }, schema: { querystring: pageQuery } },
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
            const data = {
              status: p.status,
              arrival_date: p.arrivalDate,
              failure_reason: p.failure,
              live_mode: p.liveMode,
            };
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
    const { creatorId } = requireCreator(request);
    const { account } = await load(creatorId);
    if (!account) throw new Problem(409, 'payout_not_started', 'Es gibt noch kein Auszahlungskonto');
    return invite(creatorId, account);
  });

  app.post(
    '/guardian-payouts/view',
    { config: { perMinute: 20 }, schema: { body: tokenBody } },
    async (request) => {
      const { creator, account } = await findGuardianAccount(request.body.token);
      const now = await refresh(account, request.log);
      // Auch nach der Freigabe kann Stripe noch etwas brauchen; dann muss die Vertretung dorthin kommen.
      const status = missing(now).length ? 'requirements_due' : identityStatus(now);
      return { creator_name: creator.name, status };
    },
  );

  app.post(
    '/guardian-payouts/link',
    { config: { perMinute: 10 }, schema: { body: tokenBody } },
    async (request) => {
      const { account } = await findGuardianAccount(request.body.token);
      // Danach ändert die Vertretung ihre Angaben in ihrem eigenen Bereich bei Stripe, nicht über eine alte E-Mail.
      if (account.payouts_enabled && !missing(account).length)
        throw new Problem(409, 'payout_active', 'Die Auszahlung ist eingerichtet');
      return { url: await onboarding(account) };
    },
  );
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
