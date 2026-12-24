import { trialEmailJob } from '@aera/core/queues';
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

interface Trial {
  creator: string;
  tier: string;
  ends: string;
  price: string;
  guest: boolean;
}

const texts: Record<'de' | 'en', (notice: 1 | 2, t: Trial) => EmailText> = {
  de: (notice, t) => ({
    subject:
      notice === 1 ? `Willkommen bei ${t.creator}` : `Deine Probezeit bei ${t.creator} endet am ${t.ends}`,
    intro: [
      `Deine Mitgliedschaft «${t.tier}» ist ${notice === 1 ? '' : 'noch '}bis am ${t.ends} kostenlos. Danach kostet sie `,
      t.price,
      '. Kündigst du vorher, zahlst du nichts.',
    ],
    button: notice === 1 ? `Zur Seite von ${t.creator}` : 'Mitgliedschaft ansehen',
    note: t.guest
      ? `Der Link meldet dich gleich an. Er funktioniert einmal und gilt ${GUEST_LINK_HOURS} Stunden. Danach meldest du dich mit dieser E-Mail-Adresse an, ein Passwort brauchst du nicht.`
      : 'Kündigen kannst du jederzeit unter «Mitgliedschaften».',
  }),
  en: (notice, t) => ({
    subject: notice === 1 ? `Welcome to ${t.creator}` : `Your ${t.creator} free trial ends on ${t.ends}`,
    intro: [
      `Your free trial of ${t.tier} ${notice === 1 ? 'runs until' : 'ends on'} ${t.ends}. After that it costs `,
      t.price,
      '. Cancel before then and you pay nothing.',
    ],
    button: notice === 1 ? `Go to ${t.creator}` : 'View membership',
    note: t.guest
      ? `The link signs you in. It works once and expires in ${GUEST_LINK_HOURS} hours. After that, sign in with this email address; you don’t need a password.`
      : 'You can cancel any time under “Memberships”.',
  }),
};

/** Beginn und baldiges Ende einer Probezeit (E-10). Gäste kommen über den Link zu ihrem Konto. */
export async function sendTrialEmail(deps: EmailDeps, data: unknown) {
  const { db } = deps;
  const { id, notice } = trialEmailJob.parse(data);
  const row = await db.subscriptions.findUniqueOrThrow({
    where: { id },
    include: {
      users: true,
      tiers_subscriptions_creator_id_tier_idTotiers: { include: { creators: true } },
      prices_subscriptions_creator_id_price_idToprices: true,
      offers: { where: { ended_at: null } },
    },
  });
  const {
    users: user,
    tiers_subscriptions_creator_id_tier_idTotiers: tier,
    prices_subscriptions_creator_id_price_idToprices: price,
    offers: [offer],
  } = row;
  const { creators: creator } = tier;
  if (row.ended_at || !user.email || user.status !== 'active') return 'obsolete';
  if (notice === 2 && (row.cancel_at_period_end || row.trial_converted_at)) return 'obsolete';
  if (await isSuppressed(db, user.email)) return 'suppressed';

  const locale = user.locale === 'en' ? 'en' : 'de';
  const full = Number(price.amount_minor);
  const first = full - Math.round((full * (offer?.percent_off ?? 0)) / 10_000);
  const { url, guest } = await memberLink(
    deps,
    user,
    notice === 1 ? `/c/${creator.handle}` : '/mitgliedschaften',
  );
  const per =
    price.billing_interval === 'year'
      ? { de: ' im Jahr', en: ' a year' }[locale]
      : { de: ' im Monat', en: ' a month' }[locale];
  const text = texts[locale](notice, {
    creator: creator.name,
    tier: tier.name,
    ends: new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'de-CH', {
      day: 'numeric',
      month: 'long',
      timeZone: user.time_zone,
    }).format(row.trial_ends_at!),
    price: money(BigInt(first), price.currency) + per,
    guest,
  });
  await deliver(
    deps,
    { to: user.email, ...renderEmail(locale, url, text) },
    { kind: 'subscription', user_id: user.id, creator_id: creator.id },
  );
  return 'sent';
}
