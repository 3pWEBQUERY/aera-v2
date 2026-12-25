import { storedLocale, type PageLocale } from '@aera/core/translation';
import { entryPath } from '@aera/core/forum';
import { rowJob } from '@aera/core/queues';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';
import { money } from './receipt-email';

const texts: Record<PageLocale, (creator: string, total: string, removed: boolean) => EmailText> = mailTexts(
  (creator, total, removed) => ({
    subject: removed
      ? `Deine Frage an ${creator} gibt es nicht mehr`
      : `${creator} hat deine Frage nicht rechtzeitig beantwortet`,
    intro: ['Du bekommst ', total, ' für deine Frage zurück, auf dem Weg, auf dem du bezahlt hast.'],
    button: removed ? 'Zum Forum' : 'Zur Fragerunde',
    note: 'Bis das Geld bei dir ist, vergehen je nach Bank einige Tage.',
  }),
  (tr) => (creator, total, removed) => ({
    subject: removed
      ? tr('Your question for {0} is no longer there', creator)
      : tr('{0} didn’t answer your question in time', creator),
    intro: [tr('We’re refunding '), total, tr(' for your question to the payment method you used.')],
    button: removed ? tr('Go to the forum') : tr('Go to the Q&A'),
    note: tr('Depending on your bank, it can take a few days to arrive.'),
  }),
);

/** Sagt dem Fan, dass seine bezahlte Frage ohne Antwort blieb und das Geld zurückkommt (FO-18). */
export async function sendQuestionRefundedEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const question = await db.forum_paid_questions.findUniqueOrThrow({
    where: { order_id: id },
    include: {
      orders: {
        include: {
          creators: true,
          users: true,
          payments: { include: { refunds: { where: { reason: 'question_removed' } } } },
        },
      },
      forum_threads: { include: { forums: true } },
    },
  });
  const { orders: order, forum_threads: thread } = question;
  const { creators: creator, users: user } = order;
  if (!user.email || user.status !== 'active') return 'obsolete';
  if (await isSuppressed(db, user.email)) return 'suppressed';
  const locale = storedLocale(user.locale);
  const removed = !thread || order.payments.some((payment) => payment.refunds.length > 0);
  const url = new URL('/anmelden', webOrigin);
  const path = removed ? '/forum' : entryPath(thread, question.comment_id);
  url.searchParams.set('weiter', `/c/${creator.handle}${path}`);
  const text = texts[locale](creator.name, money(order.total_minor, order.currency, locale), removed);
  await deliver(
    deps,
    { to: user.email, ...renderEmail(locale, url.href, text) },
    { kind: 'community', user_id: user.id, creator_id: creator.id },
  );
  return 'sent';
}
