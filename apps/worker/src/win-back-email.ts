import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { rowJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { WIN_BACK_VALID_DAYS } from '@aera/db/win-back';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, wantsEmail, type EmailDeps, type EmailText } from './email';
import { unsubscribeHeaders } from './post-email';

interface Terms {
  creator: string;
  percent: string;
  months: number;
  until: string;
}
const texts: Record<PageLocale, (terms: Terms) => Omit<EmailText, 'leave'> & { leave: string }> = mailTexts(
  ({ creator, percent, months, until }) => ({
    subject: `${percent} % Rabatt bei ${creator}`,
    intro: [
      `Du warst Mitglied bei ${creator}. Kommst du zurück, zahlst du `,
      `${percent} % weniger`,
      months === 1 ? ' im ersten Monat.' : ` in den ersten ${months} Monaten.`,
    ],
    button: 'Angebot ansehen',
    note: `Das Angebot gilt einmal und bis am ${until}.`,
    leave: `Keine Angebote von ${creator} mehr`,
  }),
  (tr) =>
    ({ creator, percent, months, until }) => ({
      subject: tr('{0}% off at {1}', percent, creator),
      intro: [
        tr('You used to be a member of {0}. If you come back, you pay ', creator),
        tr('{0}% less', percent),
        months === 1 ? tr(' in the first month.') : tr(' for the first {0} months.', months),
      ],
      button: tr('View offer'),
      note: tr('The offer works once and ends on {0}.', until),
      leave: tr('No more offers from {0}', creator),
    }),
);

/** Schickt einem früheren Mitglied sein Angebot (B-4). Der Link gilt ohne Anmeldung, aber nur einmal. */
export async function sendWinBackEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const offer = await db.offers.findUnique({ where: { id }, include: { creators: true, users: true } });
  if (offer?.kind !== 'win_back' || offer.redeemed_at) return 'obsolete';
  const { creators: creator, users: user, creator_id } = offer;
  if (!user?.email || user.status !== 'active' || creator.status !== 'published') return 'obsolete';
  const about = { user_id: user.id, creator_id, kind: 'offer' };
  const [wanted, suppressed, back] = await Promise.all([
    wantsEmail(db, about),
    isSuppressed(db, user.email),
    db.subscriptions.count({
      where: { creator_id, user_id: user.id, status: { in: ['active', 'past_due', 'paused'] } },
    }),
  ]);
  if (!wanted || back) return 'obsolete';
  if (suppressed) return 'suppressed';

  const token = createToken();
  const expires_at = new Date(Date.now() + WIN_BACK_VALID_DAYS * 24 * 3600_000);
  await db.offers.update({ where: { id }, data: { token_hash: hashToken(token), expires_at } });
  const leaveToken = createToken();
  const locale = storedLocale(user.locale);
  const { leave, ...text } = texts[locale]({
    creator: creator.name,
    percent: new Intl.NumberFormat(formatLocale(locale)).format(offer.percent_off / 100),
    months: offer.duration_months,
    until: new Intl.DateTimeFormat(formatLocale(locale), {
      day: 'numeric',
      month: 'long',
      timeZone: user.time_zone,
    }).format(expires_at),
  });
  await deliver(
    deps,
    {
      to: user.email,
      from_name: `${creator.name} (Ovateo)`,
      headers: unsubscribeHeaders(webOrigin, leaveToken),
      ...renderEmail(locale, `${webOrigin}/einladung#${token}`, {
        ...text,
        leave: { label: leave, url: `${webOrigin}/abmelden#${leaveToken}` },
      }),
    },
    { ...about, unsubscribe_token_hash: hashToken(leaveToken) },
  );
  return 'sent';
}
