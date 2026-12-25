import { storedLocale, type PageLocale } from '@aera/core/translation';
import { rowJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { annualOffers } from '@aera/db/annual';
import { mailTexts } from './mail-texts';
import {
  deliver,
  GUEST_LINK_HOURS,
  isSuppressed,
  memberLink,
  renderEmail,
  wantsEmail,
  type EmailDeps,
  type EmailText,
} from './email';
import { unsubscribeHeaders } from './post-email';
import { money } from './receipt-email';

interface Offer {
  creator: string;
  tier: string;
  monthly: string;
  annual: string;
  saving: string;
  guest: boolean;
}
const texts: Record<PageLocale, (offer: Offer) => Omit<EmailText, 'leave'> & { leave: string }> = mailTexts(
  (o) => ({
    subject: `Jährlich zahlen und ${o.saving} sparen`,
    intro: [
      `Für ${o.tier} bei ${o.creator} zahlst du ${o.monthly} im Monat. Ein ganzes Jahr kostet `,
      o.annual,
      `, also ${o.saving} weniger als zwölf Monate.`,
    ],
    button: 'Angebot ansehen',
    note: `Ohne Wechsel bleibt alles, wie es ist.${o.guest ? ` Der Link meldet dich an. Er funktioniert einmal und gilt ${GUEST_LINK_HOURS} Stunden.` : ''}`,
    leave: `Keine Angebote von ${o.creator} mehr`,
  }),
  (tr) => (o) => ({
    subject: tr('Pay yearly and save {0}', o.saving),
    intro: [
      tr('You pay {0} a month for {1} from {2}. A full year costs ', o.monthly, o.tier, o.creator),
      o.annual,
      tr(', which is {0} less than twelve months.', o.saving),
    ],
    button: tr('View offer'),
    note: tr(
      'If you don’t switch, everything stays as it is.{0}',
      o.guest ? tr(' The link signs you in. It works once and expires in {0} hours.', GUEST_LINK_HOURS) : '',
    ),
    leave: tr('No more offers from {0}', o.creator),
  }),
);

/** Bietet einem Mitglied nach zwei bezahlten Monaten die jährliche Zahlung an (B-6). */
export async function sendAnnualEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const offer = (await annualOffers(db, [id])).get(id);
  if (!offer) return 'obsolete';
  const { users: user, tiers_subscriptions_creator_id_tier_idTotiers: tier } =
    await db.subscriptions.findUniqueOrThrow({
      where: { id },
      include: {
        users: true,
        tiers_subscriptions_creator_id_tier_idTotiers: { include: { creators: true } },
      },
    });
  const { creators: creator } = tier;
  if (!user.email || user.status !== 'active') return 'obsolete';
  const about = { user_id: user.id, creator_id: creator.id, kind: 'offer' };
  if (!(await wantsEmail(db, about))) return 'obsolete';
  if (await isSuppressed(db, user.email)) return 'suppressed';

  const locale = storedLocale(user.locale);
  const { url, guest } = await memberLink(deps, user, '/mitgliedschaften');
  const amount = (minor: number) => money(BigInt(minor), offer.currency, locale);
  const { leave, ...text } = texts[locale]({
    creator: creator.name,
    tier: tier.name,
    monthly: amount(offer.monthly_minor),
    annual: amount(offer.amount_minor),
    saving: amount(offer.saving_minor),
    guest,
  });
  const token = createToken();
  await deliver(
    deps,
    {
      to: user.email,
      from_name: `${creator.name} (Ovateo)`,
      headers: unsubscribeHeaders(webOrigin, token),
      ...renderEmail(locale, url, {
        ...text,
        leave: { label: leave, url: `${webOrigin}/abmelden#${token}` },
      }),
    },
    { ...about, unsubscribe_token_hash: hashToken(token) },
  );
  return 'sent';
}
