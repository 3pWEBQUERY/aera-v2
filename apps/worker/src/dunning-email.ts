import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { rowJob } from '@aera/core/queues';
import { dunningNotice, RETRY_MS } from '@aera/db/dunning';
import { mailTexts } from './mail-texts';
import {
  deliver,
  GUEST_LINK_HOURS,
  isSuppressed,
  memberLink,
  renderEmail,
  type EmailDeps,
  type EmailText,
} from './email';
import { money } from './receipt-email';

interface Missed {
  creator: string;
  tier: string;
  total: string;
  graceEnds: string;
  ends: string;
  guest: boolean;
}
type Notice = ReturnType<typeof dunningNotice>;

const texts: Record<PageLocale, (notice: Notice, m: Missed) => EmailText> = mailTexts(
  (notice, m) => ({
    subject: {
      1: 'Deine Zahlung hat nicht geklappt',
      2: `Dein Zugang bei ${m.creator} endet bald`,
      3: `Dein Zugang bei ${m.creator} ruht`,
    }[notice],
    intro: [
      'Die Abbuchung von ',
      m.total,
      {
        1: ` für ${m.tier} bei ${m.creator} ist gescheitert. Dein Zugang bleibt bis am ${m.graceEnds} offen, und wir versuchen es in den nächsten Tagen nochmals.`,
        2: ` für ${m.tier} bei ${m.creator} ist noch offen. Ohne Zahlung ruht dein Zugang ab dem ${m.graceEnds}.`,
        3: ` für ${m.tier} bei ${m.creator} ist noch offen. Sobald sie gelingt, ist alles wieder da. Sonst endet deine Mitgliedschaft am ${m.ends}.`,
      }[notice],
    ],
    button: 'Zahlungsart aktualisieren',
    note: `Mit einer neuen Zahlungsart holen wir den Betrag gleich nochmals.${m.guest ? ` Der Link meldet dich an. Er funktioniert einmal und gilt ${GUEST_LINK_HOURS} Stunden.` : ''}`,
  }),
  (tr) => (notice, m) => ({
    subject: {
      1: tr('Your payment didn’t go through'),
      2: tr('Your access to {0} ends soon', m.creator),
      3: tr('Your access to {0} is on hold', m.creator),
    }[notice],
    intro: [
      tr('We couldn’t collect '),
      m.total,
      {
        1: tr(
          ' for {0} from {1}. You keep your access until {2}, and we’ll try again over the next few days.',
          m.tier,
          m.creator,
          m.graceEnds,
        ),
        2: tr(
          ' for {0} from {1}. Without a payment, your access goes on hold on {2}.',
          m.tier,
          m.creator,
          m.graceEnds,
        ),
        3: tr(
          ' for {0} from {1}. Once the payment goes through, everything is back. Otherwise your membership ends on {2}.',
          m.tier,
          m.creator,
          m.ends,
        ),
      }[notice],
    ],
    button: tr('Update payment method'),
    note: tr(
      'Add a new payment method and we’ll try the payment again right away.{0}',
      m.guest ? tr(' The link signs you in. It works once and expires in {0} hours.', GUEST_LINK_HOURS) : '',
    ),
  }),
);

/** Eine Abbuchung ist gescheitert: Der Fan kommt mit einem Klick zu seiner Zahlungsart (B-1). */
export async function sendDunningEmail(deps: EmailDeps, data: unknown) {
  const { db } = deps;
  const missed = await db.dunning_cases.findUniqueOrThrow({
    where: { id: rowJob.parse(data).id },
    include: {
      subscriptions: {
        include: {
          users: true,
          tiers_subscriptions_creator_id_tier_idTotiers: { include: { creators: true } },
          prices_subscriptions_creator_id_price_idToprices: true,
        },
      },
    },
  });
  const {
    users: user,
    tiers_subscriptions_creator_id_tier_idTotiers: tier,
    prices_subscriptions_creator_id_price_idToprices: price,
  } = missed.subscriptions;
  const { creators: creator } = tier;
  if (missed.status !== 'open' || !user.email || user.status !== 'active') return 'obsolete';
  if (await isSuppressed(db, user.email)) return 'suppressed';

  const locale = storedLocale(user.locale);
  const day = (at: Date) =>
    new Intl.DateTimeFormat(formatLocale(locale), {
      day: 'numeric',
      month: 'long',
      timeZone: user.time_zone,
    }).format(at);
  const path = `/konto/zahlungsarten?waehrung=${missed.subscriptions.currency}`;
  const { url, guest } = await memberLink(deps, user, path);
  const text = texts[locale](dunningNotice(missed), {
    creator: creator.name,
    tier: tier.name,
    total: money(price.amount_minor, price.currency, locale),
    graceEnds: day(missed.grace_ends_at),
    ends: day(new Date(missed.opened_at.getTime() + RETRY_MS)),
    guest,
  });
  await deliver(
    deps,
    { to: user.email, ...renderEmail(locale, url, text) },
    { kind: 'payment_failed', user_id: user.id, creator_id: creator.id },
  );
  return 'sent';
}
