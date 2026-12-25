import { storedLocale, type PageLocale } from '@aera/core/translation';
import { rowJob } from '@aera/core/queues';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';
import { money } from './receipt-email';

const texts: Record<PageLocale, (creator: string, total: string) => EmailText> = mailTexts(
  (creator, total) => ({
    subject: `${creator} hat nicht rechtzeitig geantwortet`,
    intro: ['Du bekommst ', total, ' für deine Nachricht zurück, auf dem Weg, auf dem du bezahlt hast.'],
    button: 'Zum Gespräch',
    note: 'Bis das Geld bei dir ist, vergehen je nach Bank einige Tage.',
  }),
  (tr) => (creator, total) => ({
    subject: tr('{0} didn’t reply in time', creator),
    intro: [tr('We’re refunding '), total, tr(' for your message to the payment method you used.')],
    button: tr('Open the conversation'),
    note: tr('Depending on your bank, it can take a few days to arrive.'),
  }),
);

/** Sagt dem Fan, dass die Frist abgelaufen ist und das Geld zurückkommt (D-2). */
export async function sendMessageRefundedEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const { orders: order } = await db.paid_messages.findUniqueOrThrow({
    where: { message_id: id },
    include: { orders: { include: { creators: true, users: true } } },
  });
  const { creators: creator, users: user } = order;
  if (!user.email || user.status !== 'active') return 'obsolete';
  if (await isSuppressed(db, user.email)) return 'suppressed';
  const locale = storedLocale(user.locale);
  const url = new URL('/anmelden', webOrigin);
  url.searchParams.set('weiter', `/nachricht/${creator.handle}`);
  const text = texts[locale](creator.name, money(order.total_minor, order.currency, locale));
  await deliver(
    deps,
    { to: user.email, ...renderEmail(locale, url.href, text) },
    { kind: 'message', user_id: user.id, creator_id: creator.id },
  );
  return 'sent';
}
