import { storedLocale, type PageLocale } from '@aera/core/translation';
import { rowJob } from '@aera/core/queues';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';
import { emailBody } from './post-email';

const texts: Record<PageLocale, (name: string, form: string) => EmailText> = mailTexts(
  (name, form) => ({
    subject: `Anfrage von ${name}`,
    intro: ['Über das Formular «', form, '» auf deiner Link-Seite.'],
    button: 'Alle Anfragen ansehen',
    note: 'Antworte auf diese E-Mail, und deine Antwort geht direkt an die Person. Bis du die Anfragen ansiehst, melden wir weitere nicht mehr.',
  }),
  (tr) => (name, form) => ({
    subject: tr('Request from {0}', name),
    intro: [tr('Through the form “'), form, tr('” on your link page.')],
    button: tr('View all requests'),
    note: tr(
      'Reply to this email and your answer goes straight to them. We won’t email you about further requests until you’ve looked at them.',
    ),
  }),
);
const PHONE = mailTexts('Telefon', (tr) => tr('Phone'));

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

  const locale = storedLocale(owner.locale);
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
