import { storedLocale, type PageLocale } from '@aera/core/translation';
import { creatorUrl } from '@aera/core/page';
import { rowJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import type { Db } from '@aera/db';
import { campaignOffer } from '@aera/db/campaigns';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';
import { money } from './receipt-email';

/** E-Mails zu Empfehlungen und Aktionsseiten (W-4 bis W-6). */

type Texts<T> = Record<PageLocale, (values: T) => EmailText>;

const rewardTexts: Texts<{ creator: string; credit: string | null }> = mailTexts(
  ({ creator, credit }) => ({
    subject: credit ? `Du hast ${credit} Guthaben` : 'Du hast einen Freimonat',
    intro: credit
      ? ['Danke fürs Weiterempfehlen. Dein Guthaben gilt für Beiträge und Produkte von ', creator, '.']
      : ['Danke fürs Weiterempfehlen. Deine nächste Abbuchung bei ', creator, ' kommt einen Monat später.'],
    button: 'Belohnungen ansehen',
    note: 'Du bekommst diese E-Mail, weil jemand über deinen Link gekauft hat.',
  }),
  (tr) =>
    ({ creator, credit }) => ({
      subject: credit ? tr('You have {0} in credit', credit) : tr('You’ve earned a free month'),
      intro: credit
        ? [tr('Thanks for spreading the word. Your credit works for posts and products by '), creator, '.']
        : [
            tr('Thanks for spreading the word. Your next payment to '),
            creator,
            tr(' comes one month later.'),
          ],
      button: tr('View rewards'),
      note: tr('You’re getting this email because someone bought through your link.'),
    }),
);

/** Meldet einem Fan die freigegebene Belohnung (W-4). */
export async function sendRewardEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const reward = await db.fan_referral_rewards.findUniqueOrThrow({
    where: { id },
    include: { creators: true, fan_referral_links: { include: { users: true } } },
  });
  const { users: user } = reward.fan_referral_links;
  if (reward.status !== 'granted' || !user.email || user.status !== 'active') return 'obsolete';
  if (await isSuppressed(db, user.email)) return 'suppressed';
  const locale = storedLocale(user.locale);
  const text = rewardTexts[locale]({
    creator: reward.creators.name,
    credit: reward.credit_minor === null ? null : money(reward.credit_minor, reward.currency!, locale),
  });
  await deliver(
    deps,
    { to: user.email, ...renderEmail(locale, `${webOrigin}/empfehlen`, text) },
    { kind: 'referral_reward', user_id: user.id, creator_id: reward.creator_id },
  );
  return 'sent';
}

const recommendationTexts: Texts<{ creator: string }> = mailTexts(
  ({ creator }) => ({
    subject: `${creator} möchte dich empfehlen`,
    intro: ['', creator, ' schlägt vor, dass ihr euch auf euren Seiten gegenseitig empfehlt.'],
    button: 'Anfrage ansehen',
    note: 'Sichtbar wird es erst, wenn du zusagst. Du kannst es jederzeit beenden.',
  }),
  (tr) =>
    ({ creator }) => ({
      subject: tr('{0} would like to recommend you', creator),
      intro: ['', creator, tr(' suggests that you recommend each other on your pages.')],
      button: tr('View request'),
      note: tr('Nothing shows until you accept. You can end it at any time.'),
    }),
);

/** Fragt einen Creator nach einer gegenseitigen Empfehlung (W-5). */
export async function sendRecommendationEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const row = await db.creator_recommendations.findUniqueOrThrow({
    where: { id },
    include: {
      creators_creator_recommendations_creator_idTocreators: true,
      creators_creator_recommendations_partner_idTocreators: {
        include: { users_creators_owner_user_idTousers: true },
      },
    },
  });
  const partner = row.creators_creator_recommendations_partner_idTocreators;
  const owner = partner.users_creators_owner_user_idTousers;
  if (row.status !== 'pending' || !owner.email || owner.status !== 'active') return 'obsolete';
  if (await isSuppressed(db, owner.email)) return 'suppressed';
  const locale = storedLocale(owner.locale);
  const text = recommendationTexts[locale]({
    creator: row.creators_creator_recommendations_creator_idTocreators.name,
  });
  await deliver(
    deps,
    { to: owner.email, ...renderEmail(locale, `${webOrigin}/studio/empfehlungen`, text) },
    { kind: 'recommendation', user_id: owner.id, creator_id: partner.id },
  );
  return 'sent';
}

const waitlistTexts: Texts<{ creator: string; title: string }> = mailTexts(
  ({ creator, title }) => ({
    subject: 'Bestätige deine Adresse',
    intro: ['Dann schreiben wir dir einmal, sobald ', title, ` bei ${creator} startet.`],
    button: 'Adresse bestätigen',
    note: 'Du hast dich nicht eingetragen? Dann ignoriere diese E-Mail. Hinter dem Link kannst du die Adresse auch löschen.',
  }),
  (tr) =>
    ({ creator, title }) => ({
      subject: tr('Confirm your address'),
      intro: [tr('We’ll email you once, as soon as '), title, tr(' by {0} starts.', creator)],
      button: tr('Confirm address'),
      note: tr('Didn’t sign up? Then ignore this email. You can also delete your address behind the link.'),
    }),
);

/** Bittet um die Bestätigung einer Adresse, die ohne Anmeldung eingetragen wurde (W-6). */
export async function sendWaitlistEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const entry = await db.waitlist_entries.findUnique({
    where: { id },
    include: { campaign_pages: { include: { creators: true } } },
  });
  if (!entry || entry.confirmed_at) return 'obsolete';
  if (await isSuppressed(db, entry.email)) return 'suppressed';
  const token = createToken();
  await db.waitlist_entries.update({ where: { id }, data: { confirm_token_hash: hashToken(token) } });
  const { title, creators: creator } = entry.campaign_pages;
  const locale = storedLocale(entry.locale);
  await deliver(
    deps,
    {
      to: entry.email,
      ...renderEmail(
        locale,
        `${webOrigin}/warteliste#${token}`,
        waitlistTexts[locale]({ creator: creator.name, title }),
      ),
    },
    { kind: 'waitlist', creator_id: creator.id },
  );
  return 'sent';
}

const startTexts: Texts<{ creator: string; title: string }> = mailTexts(
  ({ creator, title }) => ({
    subject: title,
    intro: ['Es ist so weit: Die Aktion von ', creator, ' hat begonnen.'],
    button: 'Zur Aktion',
    note: 'Du standest auf der Warteliste. Das ist die einzige E-Mail dazu.',
  }),
  (tr) =>
    ({ creator, title }) => ({
      subject: title,
      intro: [tr('It’s time: the campaign by '), creator, tr(' has started.')],
      button: tr('Go to the campaign'),
      note: tr('You were on the waitlist. This is the only email about it.'),
    }),
);

/** Meldet einer Person auf der Warteliste den Start, genau einmal (W-6). */
export async function sendWaitlistOpenEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const entry = await db.waitlist_entries.findUnique({
    where: { id },
    include: { campaign_pages: { include: { creators: true } } },
  });
  if (!entry?.confirmed_at || entry.notified_at) return 'obsolete';
  const { title, slug, ends_at, creators: creator } = entry.campaign_pages;
  if (creator.status !== 'published' || (ends_at && ends_at < new Date())) return 'obsolete';
  if (await isSuppressed(db, entry.email)) return 'suppressed';
  const locale = storedLocale(entry.locale);
  await deliver(
    deps,
    {
      to: entry.email,
      from_name: `${creator.name} (Ovateo)`,
      ...renderEmail(
        locale,
        `${creatorUrl(webOrigin, creator.handle)}/aktion/${slug}?utm_source=warteliste`,
        startTexts[locale]({ creator: creator.name, title }),
        webOrigin,
      ),
    },
    { kind: 'waitlist_open', user_id: entry.user_id, creator_id: creator.id },
  );
  await db.waitlist_entries.update({ where: { id }, data: { notified_at: new Date() } });
  return 'sent';
}

const BATCH = 500;
/**
 * Reiht die E-Mails zu Aktionen ein, die begonnen haben. Ist das Angebot noch nicht zu kaufen, wartet die Liste: Eine
 * E-Mail ohne Angebot dahinter wäre die einzige gewesen.
 */
export async function queueWaitlists(db: Db, enqueue: (ids: string[]) => Promise<unknown>, now = new Date()) {
  const due = await db.campaign_pages.findMany({
    where: {
      status: 'published',
      notified_at: null,
      deleted_at: null,
      starts_at: { lte: now },
      OR: [{ ends_at: null }, { ends_at: { gt: now } }],
      creators: { status: 'published' },
    },
  });
  for (const page of due) {
    if (!(await campaignOffer(db, page)).for_sale) continue;
    let after: string | undefined;
    do {
      const rows = await db.waitlist_entries.findMany({
        where: { campaign_page_id: page.id, confirmed_at: { not: null }, id: { gt: after } },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: BATCH,
      });
      if (rows.length) await enqueue(rows.map((row) => row.id));
      after = rows.length === BATCH ? rows.at(-1)!.id : undefined;
    } while (after);
    await db.campaign_pages.update({ where: { id: page.id }, data: { notified_at: now } });
  }
}
