import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { calendarFile } from '@aera/core/calendar';
import { linkBookingJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';
import { emailBody } from './post-email';

type Text = (other: string, title: string) => EmailText;
const appointmentFile = {
  de: 'termin.ics',
  en: 'appointment.ics',
  es: 'cita.ics',
  fr: 'rendez-vous.ics',
  it: 'appuntamento.ics',
  nl: 'afspraak.ics',
  pt: 'marcacao.ics',
};
const texts: Record<
  PageLocale,
  Record<'visitor' | 'creator', Record<'booked' | 'canceled', Text>>
> = mailTexts(
  {
    visitor: {
      booked: (other, title) => ({
        subject: `Dein Termin mit ${other}`,
        intro: ['', title, ' ist gebucht.'],
        button: 'Termin ansehen oder absagen',
        note: 'Der Anhang trägt den Termin in deinen Kalender ein. Du hast nichts gebucht? Dann sag ihn ab.',
      }),
      canceled: (other, title) => ({
        subject: `${other} hat euren Termin abgesagt`,
        intro: ['', title, ' findet nicht statt.'],
        button: 'Neuen Termin suchen',
        note: 'Du bekommst diese E-Mail, weil du den Termin gebucht hast.',
      }),
    },
    creator: {
      booked: (other, title) => ({
        subject: `Neuer Termin mit ${other}`,
        intro: ['', title, ' über deine Link-Seite.'],
        button: 'Alle Termine ansehen',
        note: 'Antworte auf diese E-Mail, und deine Antwort geht direkt an die Person.',
      }),
      canceled: (other, title) => ({
        subject: `${other} hat den Termin abgesagt`,
        intro: ['', title, ' findet nicht statt. Die Zeit ist wieder frei.'],
        button: 'Alle Termine ansehen',
        note: 'Antworte auf diese E-Mail, und deine Antwort geht direkt an die Person.',
      }),
    },
  },
  (tr) => ({
    visitor: {
      booked: (other, title) => ({
        subject: tr('Your appointment with {0}', other),
        intro: ['', title, tr(' is booked.')],
        button: tr('View or cancel appointment'),
        note: tr(
          'The attachment adds the appointment to your calendar. Didn’t book anything? Then please cancel it.',
        ),
      }),
      canceled: (other, title) => ({
        subject: tr('{0} canceled your appointment', other),
        intro: ['', title, tr(' will not take place.')],
        button: tr('Find a new time'),
        note: tr('You’re getting this email because you booked the appointment.'),
      }),
    },
    creator: {
      booked: (other, title) => ({
        subject: tr('New appointment with {0}', other),
        intro: ['', title, tr(' through your link page.')],
        button: tr('View all appointments'),
        note: tr('Reply to this email and your answer goes straight to them.'),
      }),
      canceled: (other, title) => ({
        subject: tr('{0} canceled the appointment', other),
        intro: ['', title, tr(' will not take place. The time is free again.')],
        button: tr('View all appointments'),
        note: tr('Reply to this email and your answer goes straight to them.'),
      }),
    },
  }),
);

/** Meldet einen Termin von der Link-Seite, gebucht oder abgesagt, der Person oder dem Creator (S-5). */
export async function sendLinkBookingEmail(deps: EmailDeps, data: unknown) {
  const { id, to, event } = linkBookingJob.parse(data);
  const { db, webOrigin } = deps;
  const booking = await db.link_bookings.findUnique({
    where: { id },
    include: { creators: { include: { users_creators_owner_user_idTousers: true } } },
  });
  // Bis zum Versand kann der Termin schon wieder abgesagt sein.
  if (!booking || Boolean(booking.canceled_at) !== (event === 'canceled')) return 'obsolete';
  const { creators: creator, title, place, name, email, message, starts_at } = booking;
  const owner = creator.users_creators_owner_user_idTousers;
  const visitor = to === 'visitor';
  const address = visitor ? email : owner.email;
  if (!address || (!visitor && owner.status !== 'active') || (await isSuppressed(db, address)))
    return 'obsolete';

  const locale = storedLocale(visitor ? booking.locale : owner.locale);
  const time_zone = visitor ? booking.time_zone : owner.time_zone;
  const when = new Intl.DateTimeFormat(formatLocale(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: time_zone,
    timeZoneName: 'short',
  }).format(starts_at);
  const paragraphs = [
    when,
    ...(event === 'booked' ? [place] : []),
    // Die Person weiss, was sie geschrieben hat; an eine fremde Adresse ginge sonst beliebiger Text.
    ...(visitor ? [] : [message, `${name}\n${email}`]),
  ];
  let url = `${webOrigin}/studio/links?teil=anfragen`;
  if (visitor) {
    url = `${webOrigin}/c/${creator.handle}/links`;
    if (event === 'booked') {
      const token = createToken();
      await db.link_bookings.update({ where: { id }, data: { cancel_token_hash: hashToken(token) } });
      url = `${webOrigin}/termin#${token}`;
    }
  }
  const other = visitor ? creator.name : name;
  await deliver(
    deps,
    {
      to: address,
      ...(visitor ? { from_name: `${creator.name} (Ovateo)` } : { replyTo: email }),
      ...renderEmail(
        locale,
        url,
        {
          ...texts[locale][to][event](other, title),
          body: emailBody(
            paragraphs.flatMap((text) => (text ? [{ kind: 'paragraph' as const, content: { text } }] : [])),
          ),
        },
        webOrigin,
      ),
      ...(event === 'booked' && {
        attachments: [
          {
            filename: appointmentFile[locale],
            contentType: 'text/calendar; charset=utf-8',
            content: calendarFile({
              id,
              title: `${title} (${other})`,
              place,
              from: starts_at,
              to: booking.ends_at,
            }),
          },
        ],
      }),
    },
    { kind: 'link_booking', user_id: visitor ? null : owner.id, creator_id: creator.id },
  );
  return 'sent';
}
