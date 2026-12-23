import { rowJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { deliver, isSuppressed, renderEmail, wantsEmail, type EmailDeps, type EmailText } from './email';
import { emailBody } from './post-email';

const texts: Record<'de' | 'en', (name: string, files: boolean) => EmailText> = {
  de: (name, files) => ({
    subject: `${name} hat dir geschrieben`,
    intro: files ? ['Mit ', 'Anhang', '.'] : ['Die Nachricht liegt in deinem ', 'Postfach', '.'],
    button: 'Nachricht öffnen',
    note: 'Bis du sie liest, melden wir weitere Nachrichten nicht mehr.',
  }),
  en: (name, files) => ({
    subject: `${name} sent you a message`,
    intro: files ? ['With an ', 'attachment', '.'] : ['The message is in your ', 'inbox', '.'],
    button: 'Open message',
    note: 'We won’t email you about further messages until you’ve read it.',
  }),
};
const LEAVE = { de: 'Nachrichten abbestellen', en: 'Turn off message emails' };

/**
 * Meldet einem Fan die Nachricht eines Creators (F-6), falls er sie bis zum Versand nicht gelesen hat. Bis er das
 * Gespräch öffnet, bleibt es bei dieser einen E-Mail.
 */
export async function sendMessageEmail(deps: EmailDeps, data: unknown) {
  const { id } = rowJob.parse(data);
  const { db, webOrigin } = deps;
  const message = await db.messages.findFirst({
    where: {
      id,
      from_creator: true,
      status: 'sent',
      deleted_at: null,
      conversations: { blocked_at: null, creators: { status: 'published' }, users: { status: 'active' } },
    },
    include: {
      conversations: { include: { creators: true, users: true } },
      message_attachments: { take: 1 },
    },
  });
  if (!message) return 'obsolete';
  const { creators: creator, users: person, user_read_at: read, id: conversationId } = message.conversations;
  if (!person.email || (read && read >= message.created_at)) return 'obsolete';
  const about = { user_id: person.id, creator_id: creator.id, kind: 'message' };
  const [wanted, suppressed, told] = await Promise.all([
    wantsEmail(db, about),
    isSuppressed(db, person.email),
    db.email_messages.count({
      where: { ...about, status: { not: 'failed' }, ...(read && { created_at: { gt: read } }) },
    }),
  ]);
  if (!wanted || suppressed || told) return 'obsolete';

  const token = createToken();
  const locale = person.locale === 'en' ? 'en' : 'de';
  await deliver(
    deps,
    {
      to: person.email,
      from_name: `${creator.name} (aera)`,
      headers: {
        'List-Unsubscribe': `<${webOrigin}/v1/email-unsubscribe/one-click?token=${token}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      ...renderEmail(locale, `${webOrigin}/postfach/${conversationId}`, {
        ...texts[locale](creator.name, message.message_attachments.length > 0),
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
