import { hashToken } from '@aera/core/tokens';
import { PAYOUT_COUNTRIES, type PayoutCountry } from '@aera/core/page';
import type { creators, Db, payout_accounts } from '@aera/db';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isMinor } from '../lib/birth-date';
import type { Holder, Payouts } from '../lib/payouts';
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
const syncKey = (account: { stripe_account_id: string }) => `payout-sync:${account.stripe_account_id}`;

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
    const due =
      !account.payouts_enabled &&
      payouts &&
      (await redis.set(syncKey(account), '1', 'EX', SYNC_SECONDS, 'NX'));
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

  app.get('/payout-account', { config: { access: 'user' } }, async (request) => {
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
      return { creator_name: creator.name, status: identityStatus(await refresh(account, request.log)) };
    },
  );

  app.post(
    '/guardian-payouts/link',
    { config: { perMinute: 10 }, schema: { body: tokenBody } },
    async (request) => {
      const { account } = await findGuardianAccount(request.body.token);
      // Danach ändert die Vertretung ihre Angaben in ihrem eigenen Bereich bei Stripe, nicht über eine alte E-Mail.
      if (account.payouts_enabled) throw new Problem(409, 'payout_active', 'Die Auszahlung ist eingerichtet');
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
