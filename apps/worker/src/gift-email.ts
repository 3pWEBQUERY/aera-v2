import { giftPath } from '@aera/core/gifts';
import { rowJob } from '@aera/core/queues';
import { giftPaid } from '@aera/db/gifts';
import { deliver, escapeHtml, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

interface Gift {
  from: string | null;
  creator: string;
  tier: string;
  months: number;
}

const texts: Record<'de' | 'en', (g: Gift) => EmailText> = {
  de: (g) => ({
    subject: g.from
      ? `${g.from} schenkt dir eine Mitgliedschaft`
      : 'Du bekommst eine Mitgliedschaft geschenkt',
    intro: [
      `${g.months === 1 ? 'Ein Monat' : `${g.months} Monate`} `,
      `«${g.tier}»`,
      ` bei ${g.creator}, schon bezahlt. Die Zeit beginnt, wenn du das Geschenk einlöst.`,
    ],
    button: 'Geschenk ansehen',
    note: 'Es verlängert sich nicht und kostet dich nichts. Kennst du die Person nicht, ignoriere diese E-Mail einfach.',
  }),
  en: (g) => ({
    subject: g.from ? `${g.from} is giving you a membership` : 'You’ve been given a membership',
    intro: [
      `${g.months === 1 ? 'One month' : `${g.months} months`} of `,
      g.tier,
      ` at ${g.creator}, already paid for. The time starts when you redeem the gift.`,
    ],
    button: 'View gift',
    note: 'It doesn’t renew and costs you nothing. If you don’t know this person, simply ignore this email.',
  }),
};

/** Kündigt ein bezahltes Geschenk der beschenkten Person an (E-10). */
export async function sendGiftEmail(deps: EmailDeps, data: unknown) {
  const { db } = deps;
  const { id } = rowJob.parse(data);
  const gift = await db.gifts.findUniqueOrThrow({
    where: { id },
    include: {
      creators: true,
      tiers: true,
      order_items: { include: { orders: { include: { users: true } } } },
    },
  });
  const { orders: order } = gift.order_items;
  if (!gift.recipient_email || gift.redeemed_at || !giftPaid(order.status)) return 'obsolete';
  if (await isSuppressed(db, gift.recipient_email)) return 'suppressed';
  // Von der beschenkten Person kennen wir die Sprache oft nicht; dann zählt die der schenkenden.
  const known = await db.users.findUnique({ where: { email: gift.recipient_email } });
  const locale = (known ?? order.users).locale === 'en' ? 'en' : 'de';
  const text = texts[locale]({
    from: gift.sender_name,
    creator: gift.creators.name,
    tier: gift.tiers.name,
    months: gift.months,
  });
  const body = gift.message
    ? {
        text: `«${gift.message}»`,
        html: `<p class="strong" style="margin:0;font-size:18px;line-height:28px;color:#0a0a0a;text-align:center">${escapeHtml(`«${gift.message}»`)}</p>`,
      }
    : undefined;
  await deliver(
    deps,
    {
      to: gift.recipient_email,
      ...renderEmail(locale, new URL(giftPath(gift.code), deps.webOrigin).href, { ...text, body }),
    },
    { kind: 'subscription', creator_id: gift.creator_id },
  );
  return 'sent';
}
