import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { requestEmailJob, type RequestEmailJob } from '@aera/core/queues';
import { requestAnswer } from '@aera/core/requests';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, wantsEmail, type EmailDeps, type EmailText } from './email';
import { emailBody } from './post-email';
import { money } from './receipt-email';

interface Facts {
  /** Die andere Seite. */
  name: string;
  title: string;
  total: string;
  decideBy: string;
  dueAt: string;
  accepted: boolean;
}
type Texts = Record<RequestEmailJob['event'], (f: Facts) => EmailText>;
const texts: Record<PageLocale, Texts> = mailTexts(
  {
    new: ({ name, title, total, decideBy }) => ({
      subject: `Neue Anfrage von ${name}`,
      intro: [`${title} für ${total}. Sag bis `, decideBy, ' zu oder ab.'],
      button: 'Anfrage ansehen',
      note: 'Ohne Zusage bis dahin erhält der Fan sein Geld zurück.',
    }),
    due: ({ name, title, decideBy, dueAt, accepted }) => ({
      subject: accepted ? `${name} wartet auf deine Lieferung` : `${name} wartet auf deine Zusage`,
      intro: [`${title}: Die Frist läuft `, accepted ? dueAt : decideBy, ' ab.'],
      button: 'Anfrage öffnen',
      note: 'Danach erhält der Fan sein Geld automatisch zurück.',
    }),
    accepted: ({ name, title, dueAt }) => ({
      subject: `${name} hat deine Anfrage angenommen`,
      intro: [`${title} kommt bis `, dueAt, '.'],
      button: 'Anfrage ansehen',
      note: 'Kommt bis dahin nichts, erhältst du dein Geld automatisch zurück.',
    }),
    declined: ({ name, title, total }) => ({
      subject: `${name} hat deine Anfrage abgelehnt`,
      intro: [`${title}: Du bekommst `, total, ' zurück, auf dem Weg, auf dem du bezahlt hast.'],
      button: 'Anfrage ansehen',
      note: 'Bis das Geld bei dir ist, vergehen je nach Bank einige Tage.',
    }),
    canceled: ({ name, title }) => ({
      subject: `${name} hat die Anfrage zurückgezogen`,
      intro: ['', title, ' ist damit erledigt. Der Fan erhält sein Geld zurück.'],
      button: 'Anfrage ansehen',
      note: 'Zurückziehen geht nur, solange du noch nicht zugesagt hast.',
    }),
    expired: ({ name, title, total }) => ({
      subject: `${name} hat nicht rechtzeitig geliefert`,
      intro: [`${title}: Du bekommst `, total, ' zurück, auf dem Weg, auf dem du bezahlt hast.'],
      button: 'Anfrage ansehen',
      note: 'Bis das Geld bei dir ist, vergehen je nach Bank einige Tage.',
    }),
  },
  (tr) => ({
    new: ({ name, title, total, decideBy }) => ({
      subject: tr('New request from {0}', name),
      intro: [tr('{0} for {1}. Accept or decline by ', title, total), decideBy, '.'],
      button: tr('View request'),
      note: tr('If you don’t accept by then, the fan gets their money back.'),
    }),
    due: ({ name, title, decideBy, dueAt, accepted }) => ({
      subject: accepted
        ? tr('{0} is waiting for your delivery', name)
        : tr('{0} is waiting for your answer', name),
      intro: [tr('{0}: the deadline is ', title), accepted ? dueAt : decideBy, '.'],
      button: tr('Open request'),
      note: tr('After that, the fan automatically gets their money back.'),
    }),
    accepted: ({ name, title, dueAt }) => ({
      subject: tr('{0} accepted your request', name),
      intro: [tr('{0} will arrive by ', title), dueAt, '.'],
      button: tr('View request'),
      note: tr('If nothing arrives by then, you’ll get your money back automatically.'),
    }),
    declined: ({ name, title, total }) => ({
      subject: tr('{0} declined your request', name),
      intro: [tr('{0}: we’re refunding ', title), total, tr(' to the payment method you used.')],
      button: tr('View request'),
      note: tr('Depending on your bank, it can take a few days to arrive.'),
    }),
    canceled: ({ name, title }) => ({
      subject: tr('{0} withdrew their request', name),
      intro: ['', title, tr(' is off the table. The fan gets their money back.')],
      button: tr('View request'),
      note: tr('Fans can only withdraw until you accept.'),
    }),
    expired: ({ name, title, total }) => ({
      subject: tr('{0} didn’t deliver in time', name),
      intro: [tr('{0}: we’re refunding ', title), total, tr(' to the payment method you used.')],
      button: tr('View request'),
      note: tr('Depending on your bank, it can take a few days to arrive.'),
    }),
  }),
);

/** In welchem Stand der Anfrage eine E-Mail noch stimmt. */
const STILL: Record<RequestEmailJob['event'], string[]> = {
  new: ['open'],
  due: ['open', 'accepted'],
  accepted: ['accepted'],
  declined: ['declined'],
  canceled: ['canceled'],
  expired: ['expired'],
};

/** Hält beide Seiten einer Wunsch-Anfrage auf dem Laufenden (D-6). Die Lieferung meldet sich als Nachricht. */
export async function sendRequestEmail(deps: EmailDeps, data: unknown) {
  const { id, event } = requestEmailJob.parse(data);
  const { db, webOrigin } = deps;
  const request = await db.requests.findUnique({
    where: { id },
    include: {
      creators: { include: { users_creators_owner_user_idTousers: true } },
      users: true,
      orders: true,
    },
  });
  if (!request || !STILL[event].includes(request.status)) return 'obsolete';
  const { creators: creator, users: fan, orders: order } = request;
  const toCreator = ['new', 'due', 'canceled'].includes(event);
  const person = toCreator ? creator.users_creators_owner_user_idTousers : fan;
  if (!person.email || person.status !== 'active') return 'obsolete';
  const about = {
    user_id: person.id,
    creator_id: creator.id,
    kind: toCreator ? 'creator_tasks' : 'message',
  };
  // Was mit dem eigenen Geld geschieht, erfährt ein Fan auch ohne Hinweise auf Nachrichten.
  if (toCreator && !(await wantsEmail(db, about))) return 'obsolete';
  if (await isSuppressed(db, person.email)) return 'suppressed';

  const locale = storedLocale(person.locale);
  const when = (at: Date) =>
    new Intl.DateTimeFormat(formatLocale(locale), {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: person.time_zone,
    }).format(at);
  const answers = event === 'new' ? requestAnswer.array().parse(request.answers) : [];
  const paragraphs = [
    ...answers.map(({ label, value }) => `${label}\n${value}`),
    ...(event === 'declined' && request.note ? [request.note] : []),
  ];
  const text = texts[locale][event]({
    name: toCreator ? (fan.display_name ?? 'Fan') : creator.name,
    title: request.title,
    total: money(order.total_minor, order.currency, locale),
    decideBy: when(request.decide_by!),
    dueAt: when(request.due_at!),
    accepted: request.status === 'accepted',
  });
  await deliver(
    deps,
    {
      to: person.email,
      ...renderEmail(locale, `${webOrigin}${toCreator ? '/studio/anfragen' : '/anfragen'}/${id}`, {
        ...text,
        ...(paragraphs.length && {
          body: emailBody(
            paragraphs.map((content) => ({ kind: 'paragraph' as const, content: { text: content } })),
          ),
        }),
      }),
    },
    about,
  );
  return 'sent';
}
