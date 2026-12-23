import { rowJob } from '@aera/core/queues';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';
import { emailBody } from './post-email';

const texts = {
  de: {
    approved: {
      subject: 'Deine Seite ist freigegeben',
      after: ' ist geprüft. Deine Einnahmen überweisen wir ab jetzt.',
      button: 'Zum Studio',
      note: 'Du musst nichts weiter tun.',
    },
    rejected: {
      subject: 'Deine Seite ist noch nicht freigegeben',
      after: ' bleibt online, aber deine Einnahmen überweisen wir noch nicht.',
      button: 'Zu deiner Seite',
      note: 'Ändere, was nötig ist. Danach kannst du bei «Auszahlung» um eine neue Prüfung bitten.',
    },
    before: 'Deine Seite ',
    reason: 'Begründung',
  },
  en: {
    approved: {
      subject: 'Your page has been approved',
      after: ' has been reviewed. From now on we transfer your earnings.',
      button: 'Go to studio',
      note: 'There is nothing else you need to do.',
    },
    rejected: {
      subject: 'Your page has not been approved yet',
      after: ' stays online, but we are not transferring your earnings yet.',
      button: 'Go to your page',
      note: 'Make the necessary changes. Then you can ask for another review under “Payouts”.',
    },
    before: 'Your page ',
    reason: 'Reason',
  },
};
const PATHS = { approved: '/studio', rejected: '/seite?aufgabe=payout_account' };

/** Teilt dem Creator mit, ob seine Seite vor der ersten Auszahlung freigegeben ist (A-1). */
export async function sendReviewEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const creator = await db.creators.findUnique({
    where: { id },
    include: { users_creators_owner_user_idTousers: true },
  });
  const decision = creator?.review_status;
  // Wieder offen heisst: Der Creator hat schon um eine neue Sichtung gebeten.
  if (!creator || creator.review_notified_at || (decision !== 'approved' && decision !== 'rejected')) {
    return 'obsolete';
  }
  const user = creator.users_creators_owner_user_idTousers;
  if (!user.email || user.status !== 'active') return 'obsolete';
  if (await isSuppressed(db, user.email)) return 'suppressed';

  const locale = user.locale === 'en' ? 'en' : 'de';
  const t = texts[locale];
  const { subject, after, button, note } = t[decision];
  const text: EmailText = {
    subject,
    intro: [t.before, `«${creator.name}»`, after],
    body: creator.review_reason
      ? emailBody([{ kind: 'paragraph', content: { text: `${t.reason}: ${creator.review_reason}` } }])
      : undefined,
    button,
    note,
  };
  await deliver(
    deps,
    { to: user.email, ...renderEmail(locale, new URL(PATHS[decision], webOrigin).href, text) },
    { kind: 'moderation', user_id: user.id, creator_id: id },
  );
  await db.creators.update({ where: { id }, data: { review_notified_at: new Date() } });
  return 'sent';
}
