import { rowJob } from '@aera/core/queues';
import { dunningNotice, RETRY_MS } from '@aera/db/dunning';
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

const texts: Record<'de' | 'en', (notice: Notice, m: Missed) => EmailText> = {
  de: (notice, m) => ({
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
  en: (notice, m) => ({
    subject: {
      1: 'Your payment didn’t go through',
      2: `Your access to ${m.creator} ends soon`,
      3: `Your access to ${m.creator} is on hold`,
    }[notice],
    intro: [
      'We couldn’t collect ',
      m.total,
      {
        1: ` for ${m.tier} from ${m.creator}. You keep your access until ${m.graceEnds}, and we’ll try again over the next few days.`,
        2: ` for ${m.tier} from ${m.creator}. Without a payment, your access goes on hold on ${m.graceEnds}.`,
        3: ` for ${m.tier} from ${m.creator}. Once the payment goes through, everything is back. Otherwise your membership ends on ${m.ends}.`,
      }[notice],
    ],
    button: 'Update payment method',
    note: `Add a new payment method and we’ll try the payment again right away.${m.guest ? ` The link signs you in. It works once and expires in ${GUEST_LINK_HOURS} hours.` : ''}`,
  }),
};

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

  const locale = user.locale === 'en' ? 'en' : 'de';
  const day = (at: Date) =>
    new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'de-CH', {
      day: 'numeric',
      month: 'long',
      timeZone: user.time_zone,
    }).format(at);
  const path = `/konto/zahlungsarten?waehrung=${missed.subscriptions.currency}`;
  const { url, guest } = await memberLink(deps, user, path);
  const text = texts[locale](dunningNotice(missed), {
    creator: creator.name,
    tier: tier.name,
    total: money(price.amount_minor, price.currency),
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
