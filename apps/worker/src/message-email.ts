import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { rowJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, wantsEmail, type EmailDeps, type EmailText } from './email';
import { emailBody } from './post-email';
import { money } from './receipt-email';

const texts: Record<PageLocale, (name: string, files: boolean) => EmailText> = mailTexts(
  (name, files) => ({
    subject: `${name} hat dir geschrieben`,
    intro: files ? ['Mit ', 'Anhang', '.'] : ['Die Nachricht liegt in deinem ', 'Postfach', '.'],
    button: 'Nachricht öffnen',
    note: 'Bis du sie liest, melden wir weitere Nachrichten nicht mehr.',
  }),
  (tr) => (name, files) => ({
    subject: tr('{0} sent you a message', name),
    intro: files
      ? [tr('With an '), tr('attachment'), '.']
      : [tr('The message is in your '), tr('inbox'), '.'],
    button: tr('Open message'),
    note: tr('We won’t email you about further messages until you’ve read it.'),
  }),
);
/** Bezahlte Nachrichten nennen dem Creator Betrag und Frist. */
const paidTexts: Record<PageLocale, (name: string, amount: string, due: string) => EmailText> = mailTexts(
  (name, amount, due) => ({
    subject: `Bezahlte Nachricht von ${name}`,
    intro: ['Antworte bis ', due, `, dann gehören dir ${amount} abzüglich Gebühren.`],
    button: 'Nachricht beantworten',
    note: 'Ohne Antwort bis dahin erhält der Fan sein Geld zurück.',
  }),
  (tr) => (name, amount, due) => ({
    subject: tr('Paid message from {0}', name),
    intro: [tr('Reply by '), due, tr(' to earn {0} minus fees.', amount)],
    button: tr('Reply to message'),
    note: tr('If you don’t reply by then, the fan gets their money back.'),
  }),
);
/** Lieferung zu einer Wunsch-Anfrage (D-6). */
const deliveryTexts: Record<PageLocale, (name: string, title: string) => EmailText> = mailTexts(
  (name, title) => ({
    subject: `${name} hat geliefert`,
    intro: ['', title, ' liegt in deinem Postfach.'],
    button: 'Lieferung öffnen',
    note: 'Du kannst im Gespräch direkt antworten.',
  }),
  (tr) => (name, title) => ({
    subject: tr('{0} delivered your request', name),
    intro: ['', title, tr(' is in your inbox.')],
    button: tr('Open delivery'),
    note: tr('You can reply right in the conversation.'),
  }),
);
const LEAVE = mailTexts('Nachrichten abbestellen', (tr) => tr('Turn off message emails'));

/**
 * Meldet eine Nachricht der anderen Seite, falls sie bis zum Versand ungelesen bleibt (F-6, D-1). Ein Fan erhält je
 * Gespräch eine E-Mail, bis er es öffnet. Ein Creator schreibt mit vielen Fans, darum gilt für ihn eine E-Mail, bis er
 * irgendein Gespräch öffnet. Bezahlte Nachrichten haben eine Frist und melden sich immer, ebenso Lieferungen.
 */
export async function sendMessageEmail(deps: EmailDeps, data: unknown) {
  const { id } = rowJob.parse(data);
  const { db, webOrigin } = deps;
  const message = await db.messages.findFirst({
    where: {
      id,
      status: 'sent',
      deleted_at: null,
      conversations: { blocked_at: null, creators: { status: 'published' }, users: { status: 'active' } },
    },
    include: {
      conversations: {
        include: { creators: { include: { users_creators_owner_user_idTousers: true } }, users: true },
      },
      message_attachments: { take: 1 },
      requests: true,
      paid_messages_paid_messages_creator_id_message_idTomessages: { include: { orders: true } },
    },
  });
  if (!message) return 'obsolete';
  const { creators: creator, users: fan, id: talkId } = message.conversations;
  const { from_creator, created_at } = message;
  const paid = message.paid_messages_paid_messages_creator_id_message_idTomessages;
  if (paid && paid.status !== 'awaiting_reply') return 'obsolete';
  const person = from_creator ? fan : creator.users_creators_owner_user_idTousers;
  const read = from_creator ? message.conversations.user_read_at : message.conversations.creator_read_at;
  if (!person.email || person.status !== 'active' || (read && read >= created_at)) return 'obsolete';
  // Was der Creator zuletzt in irgendeinem Gespräch gelesen hat, zählt für ihn als Blick ins Postfach.
  const looked = from_creator
    ? read
    : (
        await db.conversations.aggregate({
          where: { creator_id: creator.id },
          _max: { creator_read_at: true },
        })
      )._max.creator_read_at;
  const about = {
    user_id: person.id,
    creator_id: creator.id,
    kind: from_creator ? 'message' : 'creator_tasks',
  };
  const [wanted, suppressed, told] = await Promise.all([
    wantsEmail(db, about),
    isSuppressed(db, person.email),
    paid || message.requests
      ? 0
      : db.email_messages.count({
          where: { ...about, status: { not: 'failed' }, ...(looked && { created_at: { gt: looked } }) },
        }),
  ]);
  if (!wanted || suppressed || told) return 'obsolete';

  const token = createToken();
  const locale = storedLocale(person.locale);
  const name = from_creator ? creator.name : (fan.display_name ?? 'Fan');
  const link = `${webOrigin}${from_creator ? '/postfach' : '/studio/postfach'}/${talkId}`;
  await deliver(
    deps,
    {
      to: person.email,
      from_name: `${name} (Ovateo)`,
      headers: {
        'List-Unsubscribe': `<${webOrigin}/v1/email-unsubscribe/one-click?token=${token}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      ...renderEmail(locale, link, {
        ...(paid
          ? paidTexts[locale](
              name,
              money(paid.orders.total_minor, paid.orders.currency, locale),
              new Intl.DateTimeFormat(formatLocale(locale), {
                dateStyle: 'long',
                timeStyle: 'short',
                timeZone: person.time_zone,
              }).format(paid.reply_due_at),
            )
          : message.requests
            ? deliveryTexts[locale](name, message.requests.title)
            : texts[locale](name, message.message_attachments.length > 0)),
        ...(message.body && {
          body: emailBody([{ kind: 'paragraph', content: { text: message.body } }]),
        }),
        leave: { label: LEAVE[locale], url: `${webOrigin}/abmelden#${token}` },
      }),
    },
    { ...about, unsubscribe_token_hash: hashToken(token) },
  );
  return 'sent';
}
