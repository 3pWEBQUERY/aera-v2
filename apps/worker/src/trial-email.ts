import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { trialEmailJob } from '@aera/core/queues';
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

interface Trial {
  creator: string;
  tier: string;
  ends: string;
  price: string;
  guest: boolean;
}

const intervals = mailTexts({ year: ' im Jahr', month: ' im Monat' }, (tr) => ({
  year: tr(' a year'),
  month: tr(' a month'),
}));
const texts: Record<PageLocale, (notice: 1 | 2, t: Trial) => EmailText> = mailTexts(
  (notice, t) => ({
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
  (tr) => (notice, t) => ({
    subject:
      notice === 1
        ? tr('Welcome to {0}', t.creator)
        : tr('Your {0} free trial ends on {1}', t.creator, t.ends),
    intro: [
      tr(
        'Your free trial of {0} {1} {2}. After that it costs ',
        t.tier,
        notice === 1 ? tr('runs until') : tr('ends on'),
        t.ends,
      ),
      t.price,
      tr('. Cancel before then and you pay nothing.'),
    ],
    button: notice === 1 ? tr('Go to {0}', t.creator) : tr('View membership'),
    note: t.guest
      ? tr(
          'The link signs you in. It works once and expires in {0} hours. After that, sign in with this email address; you don’t need a password.',
          GUEST_LINK_HOURS,
        )
      : tr('You can cancel any time under “Memberships”.'),
  }),
);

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

  const locale = storedLocale(user.locale);
  const full = Number(price.amount_minor);
  const first = full - Math.round((full * (offer?.percent_off ?? 0)) / 10_000);
  const { url, guest } = await memberLink(
    deps,
    user,
    notice === 1 ? `/c/${creator.handle}` : '/mitgliedschaften',
  );
  const per = intervals[locale][price.billing_interval === 'year' ? 'year' : 'month'];
  const text = texts[locale](notice, {
    creator: creator.name,
    tier: tier.name,
    ends: new Intl.DateTimeFormat(formatLocale(locale), {
      day: 'numeric',
      month: 'long',
      timeZone: user.time_zone,
    }).format(row.trial_ends_at!),
    price: money(BigInt(first), price.currency, locale) + per,
    guest,
  });
  await deliver(
    deps,
    { to: user.email, ...renderEmail(locale, url, text) },
    { kind: 'subscription', user_id: user.id, creator_id: creator.id },
  );
  return 'sent';
}
