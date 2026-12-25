import { storedLocale, type PageLocale } from '@aera/core/translation';
import { rowJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import type { Db } from '@aera/db';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';
import { emailBody, LEAVE, unsubscribeHeaders } from './post-email';

/** So lange gilt der Wechselrabatt nach der Einladung. */
const OFFER_DAYS = 60;

const paragraphs = (texts: string[]) =>
  emailBody(texts.map((text) => ({ kind: 'paragraph', content: { text } })));

interface Terms {
  creator: string;
  tier: string | null;
  discount: { percent: number; months: number } | null;
}
const texts: Record<PageLocale, (terms: Terms) => EmailText> = mailTexts(
  ({ creator, tier, discount }) => ({
    subject: `${creator} zieht um`,
    intro: [
      '',
      creator,
      ` hat eine neue Seite bei Ovateo und lädt dich ein mitzukommen${tier ? `, mit der Mitgliedschaft «${tier}»` : ''}.`,
    ],
    body: paragraphs([
      ...(discount
        ? [
            discount.months === 1
              ? `Im ersten Monat bezahlst du ${discount.percent} % weniger. Der Rabatt gilt ${OFFER_DAYS} Tage lang.`
              : `In den ersten ${discount.months} Monaten bezahlst du ${discount.percent} % weniger. Der Rabatt gilt ${OFFER_DAYS} Tage lang.`,
          ]
        : []),
      'Deine Mitgliedschaft bei Patreon läuft unverändert weiter, bis du sie dort selbst kündigst. Wir haben keine Zahlungsdaten von dir.',
    ]),
    button: 'Einladung ansehen',
    note: `Du bekommst diese E-Mail, weil du ${creator} auf Patreon unterstützt.`,
  }),
  (tr) =>
    ({ creator, tier, discount }) => ({
      subject: tr('{0} is moving', creator),
      intro: [
        '',
        creator,
        tr(
          ' has a new page on Ovateo and invites you to come along{0}.',
          tier ? tr(' with the “{0}” membership', tier) : '',
        ),
      ],
      body: paragraphs([
        ...(discount
          ? [
              discount.months === 1
                ? tr(
                    'You pay {0}% less in the first month. The discount is valid for {1} days.',
                    discount.percent,
                    OFFER_DAYS,
                  )
                : tr(
                    'You pay {0}% less for the first {1} months. The discount is valid for {2} days.',
                    discount.percent,
                    discount.months,
                    OFFER_DAYS,
                  ),
            ]
          : []),
        tr(
          'Your membership on Patreon continues unchanged until you cancel it there yourself. We have no payment details of yours.',
        ),
      ]),
      button: tr('View invitation'),
      note: tr('You’re getting this email because you support {0} on Patreon.', creator),
    }),
);

/** Ohne diese Zeile stünde die Einladung für immer auf «wird verschickt». Der Creator kann sie danach neu auslösen. */
export const giveUpInvite = (db: Db, data: unknown) =>
  db.import_members.updateMany({
    where: { id: rowJob.parse(data).id, invited_at: null },
    data: { invite_queued_at: null },
  });

/** Schickt einem Mitglied aus Patreon seinen persönlichen Link (W-1), höchstens einmal. */
export async function sendImportInvite(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const member = await db.import_members.findUnique({
    where: { id },
    include: { imports: { include: { creators: true } }, import_tiers: { include: { tiers: true } } },
  });
  if (!member?.invite_queued_at || member.invited_at) return 'obsolete';
  const { creators: creator, discount_percent, discount_months } = member.imports;
  if (member.unsubscribed_at || member.joined_subscription_id || creator.status !== 'published') {
    await giveUpInvite(db, data);
    return 'obsolete';
  }
  if (await isSuppressed(db, member.email)) {
    await giveUpInvite(db, data);
    return 'suppressed';
  }

  const token = createToken();
  const leave = createToken();
  await db.$transaction(async (tx) => {
    // Ein neuer Anlauf ersetzt den Rabatt des gescheiterten, dessen Link niemand bekommen hat.
    await tx.import_members.update({
      where: { id },
      data: { invite_token_hash: hashToken(token), offer_id: null },
    });
    if (member.offer_id) await tx.offers.delete({ where: { id: member.offer_id } });
    if (!discount_percent || !discount_months) return;
    const offer = await tx.offers.create({
      data: {
        creator_id: creator.id,
        kind: 'switch_from_patreon',
        tier_id: member.import_tiers?.tier_id,
        percent_off: discount_percent * 100,
        duration_months: discount_months,
        expires_at: new Date(Date.now() + OFFER_DAYS * 24 * 3600 * 1000),
      },
    });
    await tx.import_members.update({ where: { id }, data: { offer_id: offer.id } });
  });

  const url = new URL('/einladung', webOrigin);
  url.hash = token;
  const locale = storedLocale(creator.locale);
  const text = texts[locale]({
    creator: creator.name,
    tier: member.import_tiers?.tiers?.name ?? null,
    discount:
      discount_percent && discount_months ? { percent: discount_percent, months: discount_months } : null,
  });
  await deliver(
    deps,
    {
      to: member.email,
      from_name: `${creator.name} (Ovateo)`,
      headers: unsubscribeHeaders(webOrigin, leave),
      ...renderEmail(
        locale,
        url.href,
        { ...text, leave: { label: LEAVE[locale], url: `${webOrigin}/abmelden#${leave}` } },
        webOrigin,
      ),
    },
    { kind: 'invite', creator_id: creator.id, unsubscribe_token_hash: hashToken(leave) },
  );
  await db.import_members.update({ where: { id }, data: { invited_at: new Date() } });
  return 'sent';
}
