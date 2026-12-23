import { rowJob } from '@aera/core/queues';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';
import { emailBody } from './post-email';

const texts: Record<'de' | 'en', (name: string, form: string) => EmailText> = {
  de: (name, form) => ({
    subject: `Anfrage von ${name}`,
    intro: ['Über das Formular «', form, '» auf deiner Link-Seite.'],
    button: 'Alle Anfragen ansehen',
    note: 'Antworte auf diese E-Mail, und deine Antwort geht direkt an die Person. Bis du die Anfragen ansiehst, melden wir weitere nicht mehr.',
  }),
  en: (name, form) => ({
    subject: `Request from ${name}`,
    intro: ['Through the form “', form, '” on your link page.'],
    button: 'View all requests',
    note: 'Reply to this email and your answer goes straight to them. We won’t email you about further requests until you’ve looked at them.',
  }),
};
const PHONE = { de: 'Telefon', en: 'Phone' };

/** Meldet dem Creator eine Anfrage (S-5). Solange ältere ungelesen sind, bleibt es bei der ersten E-Mail. */
export async function sendLinkRequestEmail(deps: EmailDeps, data: unknown) {
  const { id } = rowJob.parse(data);
  const { db, webOrigin } = deps;
  const request = await db.link_requests.findFirst({
    where: { id, read_at: null },
    include: { creators: { include: { users_creators_owner_user_idTousers: true } } },
  });
  const owner = request?.creators.users_creators_owner_user_idTousers;
  if (!request || !owner?.email || owner.status !== 'active') return 'obsolete';
  const { creator_id, name, email, phone, message, form_title } = request;
  const [older, suppressed] = await Promise.all([
    db.link_requests.count({ where: { creator_id, read_at: null, id: { lt: id } } }),
    isSuppressed(db, owner.email),
  ]);
  if (older || suppressed) return 'obsolete';

  const locale = owner.locale === 'en' ? 'en' : 'de';
  const answers = request.answers as { question: string; answer: string }[];
  const paragraphs = [
    message,
    ...answers.map(({ question, answer }) => `${question}\n${answer}`),
    [name, email, phone && `${PHONE[locale]}: ${phone}`].filter(Boolean).join('\n'),
  ];
  await deliver(
    deps,
    {
      to: owner.email,
      replyTo: email,
      ...renderEmail(locale, `${webOrigin}/studio/links?teil=anfragen`, {
        ...texts[locale](name, form_title),
        body: emailBody(
          paragraphs.flatMap((text) => (text ? [{ kind: 'paragraph' as const, content: { text } }] : [])),
        ),
      }),
    },
    { kind: 'link_request', user_id: owner.id, creator_id },
  );
  return 'sent';
}
