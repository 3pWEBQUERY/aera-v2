import { rowJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { WIN_BACK_VALID_DAYS } from '@aera/db/win-back';
import { deliver, isSuppressed, renderEmail, wantsEmail, type EmailDeps, type EmailText } from './email';
import { unsubscribeHeaders } from './post-email';

interface Terms {
  creator: string;
  percent: number;
  months: number;
  until: string;
}
const texts: Record<'de' | 'en', (terms: Terms) => Omit<EmailText, 'leave'> & { leave: string }> = {
  de: ({ creator, percent, months, until }) => ({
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
  en: ({ creator, percent, months, until }) => ({
    subject: `${percent}% off at ${creator}`,
    intro: [
      `You used to be a member of ${creator}. If you come back, you pay `,
      `${percent}% less`,
      months === 1 ? ' in the first month.' : ` for the first ${months} months.`,
    ],
    button: 'View offer',
    note: `The offer works once and ends on ${until}.`,
    leave: `No more offers from ${creator}`,
  }),
};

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
  const locale = user.locale === 'en' ? 'en' : 'de';
  const { leave, ...text } = texts[locale]({
    creator: creator.name,
    percent: offer.percent_off / 100,
    months: offer.duration_months,
    until: new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'de-CH', {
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
