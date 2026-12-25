import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { calendarFile } from '@aera/core/calendar';
import { freeUntil } from '@aera/core/calls';
import { sessionEmailJob, type SessionEmailJob } from '@aera/core/queues';
import { seatsTaken } from '@aera/db/group-sessions';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, wantsEmail, type EmailDeps, type EmailText } from './email';
import { emailBody } from './post-email';
import { money } from './receipt-email';

interface Facts {
  /** Creator, oder für den Creator der Fan. */
  name: string;
  title: string;
  /** Preis des Platzes. */
  total: string;
  /** Bis wann der Fan kostenlos absagt; leer, wenn es vorbei ist. */
  until: string;
  taken: number;
  seats: number;
}
type Texts = Record<
  SessionEmailJob['event'],
  Partial<Record<SessionEmailJob['to'], (f: Facts) => EmailText>>
>;
const sessionFile = {
  de: 'session.ics',
  en: 'session.ics',
  es: 'sesion.ics',
  fr: 'session.ics',
  it: 'sessione.ics',
  nl: 'sessie.ics',
  pt: 'sessao.ics',
};
const texts: Record<PageLocale, Texts> = mailTexts(
  {
    booked: {
      fan: ({ name, title, until }) => ({
        subject: `Dein Platz bei ${name}`,
        intro: ['Du bist dabei: ', title, '.'],
        button: 'Session ansehen',
        note: until
          ? `Bis ${until} kannst du kostenlos absagen. Der Anhang trägt die Session in deinen Kalender ein.`
          : 'Der Anhang trägt die Session in deinen Kalender ein.',
      }),
      creator: ({ name, title, total, taken, seats }) => ({
        subject: `${name} nimmt an ${title} teil`,
        intro: ['', name, ` hat einen Platz für ${total} gebucht.`],
        button: 'Session ansehen',
        note: `${taken} von ${seats} Plätzen sind vergeben.`,
      }),
    },
    left: {
      creator: ({ name, title, taken, seats }) => ({
        subject: `${name} nimmt nicht an ${title} teil`,
        intro: ['', name, ' hat rechtzeitig abgesagt und bekommt das Geld zurück.'],
        button: 'Session ansehen',
        note: `Der Platz ist wieder frei. ${taken} von ${seats} Plätzen sind vergeben.`,
      }),
    },
    canceled: {
      fan: ({ name, title, total }) => ({
        subject: `${name} hat ${title} abgesagt`,
        intro: ['Die Session findet nicht statt. Du bekommst ', total, ' zurück.'],
        button: 'Session ansehen',
        note: 'Bis das Geld bei dir ist, vergehen je nach Bank einige Tage.',
      }),
    },
    tomorrow: {
      fan: ({ name, title }) => ({
        subject: `Bald beginnt ${title} mit ${name}`,
        intro: ['', title, ' beginnt in weniger als einem Tag.'],
        button: 'Session ansehen',
        note: 'Der Video-Raum öffnet zehn Minuten vorher. Du brauchst nur deinen Browser.',
      }),
      creator: ({ title, taken, seats }) => ({
        subject: `Bald beginnt ${title}`,
        intro: ['', title, ' beginnt in weniger als einem Tag.'],
        button: 'Session ansehen',
        note: `${taken} von ${seats} Plätzen sind vergeben. Der Video-Raum öffnet zehn Minuten vorher.`,
      }),
    },
    soon: {
      fan: ({ name, title }) => ({
        subject: `Gleich beginnt ${title} mit ${name}`,
        intro: ['', title, ' beginnt in weniger als einer Stunde.'],
        button: 'Zur Session',
        note: 'Der Video-Raum öffnet zehn Minuten vorher.',
      }),
      creator: ({ title }) => ({
        subject: `Gleich beginnt ${title}`,
        intro: ['', title, ' beginnt in weniger als einer Stunde.'],
        button: 'Zur Session',
        note: 'Bist du nicht spätestens zur Hälfte da, erhalten alle ihr Geld zurück.',
      }),
    },
    missed: {
      fan: ({ name, title, total }) => ({
        subject: `${name} kam nicht zu ${title}`,
        intro: ['Das tut uns leid. Du bekommst ', total, ' zurück.'],
        button: 'Session ansehen',
        note: 'Bis das Geld bei dir ist, vergehen je nach Bank einige Tage.',
      }),
      creator: ({ title }) => ({
        subject: `Du hast ${title} verpasst`,
        intro: ['', title, ' fand nicht statt. Alle erhalten ihr Geld zurück.'],
        button: 'Session ansehen',
        note: 'Eine Session zählt, wenn du spätestens zur Hälfte im Video-Raum bist.',
      }),
    },
    taken: {
      fan: ({ name, title, total }) => ({
        subject: `Dein Platz bei ${name} ist nicht zustande gekommen`,
        intro: [
          `Als deine Zahlung ankam, war für ${title} kein Platz mehr frei. Du bekommst `,
          total,
          ' zurück.',
        ],
        button: 'Session ansehen',
        note: 'Bis das Geld bei dir ist, vergehen je nach Bank einige Tage.',
      }),
    },
  },
  (tr) => ({
    booked: {
      fan: ({ name, title, until }) => ({
        subject: tr('Your spot with {0}', name),
        intro: [tr('You’re in: '), title, '.'],
        button: tr('View session'),
        note: until
          ? tr('You can cancel for free until {0}. The attachment adds the session to your calendar.', until)
          : tr('The attachment adds the session to your calendar.'),
      }),
      creator: ({ name, title, total, taken, seats }) => ({
        subject: tr('{0} is joining {1}', name, title),
        intro: ['', name, tr(' booked a spot for {0}.', total)],
        button: tr('View session'),
        note: tr('{0} of {1} spots are taken.', taken, seats),
      }),
    },
    left: {
      creator: ({ name, title, taken, seats }) => ({
        subject: tr('{0} won’t be joining {1}', name, title),
        intro: ['', name, tr(' canceled in time and gets their money back.')],
        button: tr('View session'),
        note: tr('The spot is free again. {0} of {1} spots are taken.', taken, seats),
      }),
    },
    canceled: {
      fan: ({ name, title, total }) => ({
        subject: tr('{0} canceled {1}', name, title),
        intro: [tr('The session will not take place. We’re refunding '), total, '.'],
        button: tr('View session'),
        note: tr('Depending on your bank, it can take a few days to arrive.'),
      }),
    },
    tomorrow: {
      fan: ({ name, title }) => ({
        subject: tr('{0} with {1} is coming up', title, name),
        intro: ['', title, tr(' starts in less than a day.')],
        button: tr('View session'),
        note: tr('The video room opens ten minutes before. All you need is your browser.'),
      }),
      creator: ({ title, taken, seats }) => ({
        subject: tr('{0} is coming up', title),
        intro: ['', title, tr(' starts in less than a day.')],
        button: tr('View session'),
        note: tr('{0} of {1} spots are taken. The video room opens ten minutes before.', taken, seats),
      }),
    },
    soon: {
      fan: ({ name, title }) => ({
        subject: tr('{0} with {1} starts soon', title, name),
        intro: ['', title, tr(' starts in less than an hour.')],
        button: tr('Go to session'),
        note: tr('The video room opens ten minutes before.'),
      }),
      creator: ({ title }) => ({
        subject: tr('{0} starts soon', title),
        intro: ['', title, tr(' starts in less than an hour.')],
        button: tr('Go to session'),
        note: tr('If you’re not there by halfway through, everyone gets their money back.'),
      }),
    },
    missed: {
      fan: ({ name, title, total }) => ({
        subject: tr('{0} didn’t come to {1}', name, title),
        intro: [tr('We’re sorry. We’re refunding '), total, '.'],
        button: tr('View session'),
        note: tr('Depending on your bank, it can take a few days to arrive.'),
      }),
      creator: ({ title }) => ({
        subject: tr('You missed {0}', title),
        intro: ['', title, tr(' didn’t take place. Everyone gets their money back.')],
        button: tr('View session'),
        note: tr('A session counts if you’re in the video room by halfway through.'),
      }),
    },
    taken: {
      fan: ({ name, title, total }) => ({
        subject: tr('Your spot with {0} didn’t work out', name),
        intro: [
          tr('When your payment arrived, there were no spots left for {0}. We’re refunding ', title),
          total,
          '.',
        ],
        button: tr('View session'),
        note: tr('Depending on your bank, it can take a few days to arrive.'),
      }),
    },
  }),
);

/** In welchem Stand der Session und des Platzes eine E-Mail noch stimmt. */
const STILL: Record<SessionEmailJob['event'], { session?: string; seat: string }> = {
  booked: { session: 'published', seat: 'booked' },
  tomorrow: { session: 'published', seat: 'booked' },
  soon: { session: 'published', seat: 'booked' },
  left: { seat: 'canceled' },
  canceled: { session: 'canceled', seat: 'canceled' },
  missed: { session: 'missed', seat: 'missed' },
  taken: { seat: 'canceled' },
};
const REMINDERS: SessionEmailJob['event'][] = ['tomorrow', 'soon'];

/** Hält Creator und Fans über eine Gruppen-Session auf dem Laufenden und erinnert sie (D-8). */
export async function sendSessionEmail(deps: EmailDeps, data: unknown) {
  const { id, seat_id, to, event } = sessionEmailJob.parse(data);
  const { db, webOrigin } = deps;
  const session = await db.group_sessions.findUnique({
    where: { id },
    include: { creators: { include: { users_creators_owner_user_idTousers: true } } },
  });
  const seat = seat_id
    ? await db.group_seats.findUnique({ where: { id: seat_id }, include: { users: true, orders: true } })
    : null;
  const still = STILL[event];
  if (!session || (still.session && session.status !== still.session)) return 'obsolete';
  if (seat_id && seat?.status !== still.seat) return 'obsolete';
  const reminder = REMINDERS.includes(event);
  if (reminder && session.starts_at <= new Date()) return 'obsolete';
  const { creators: creator } = session;
  const forFan = to === 'fan';
  const person = forFan ? seat?.users : creator.users_creators_owner_user_idTousers;
  if (!person?.email || person.status !== 'active') return 'obsolete';
  const about = { user_id: person.id, creator_id: creator.id, kind: forFan ? 'message' : 'creator_tasks' };
  // Was mit dem eigenen Geld und dem eigenen Platz geschieht, erfahren Fans auch ohne Hinweise.
  if ((reminder || event === 'left' || (!forFan && event === 'booked')) && !(await wantsEmail(db, about)))
    return 'obsolete';
  if (await isSuppressed(db, person.email)) return 'suppressed';

  const locale = storedLocale(person.locale);
  const when = (at: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(formatLocale(locale), {
      ...options,
      timeZone: person.time_zone,
    }).format(at);
  const text = texts[locale][event][to];
  if (!text) return 'obsolete';
  const until = seat && freeUntil({ starts_at: session.starts_at, cancel_hours: seat.cancel_hours });
  const paragraphs = [
    when(session.starts_at, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }),
    ...(event === 'canceled' ? [session.note] : []),
  ];
  const url = `${webOrigin}${forFan ? '/calls/gruppe' : '/studio/calls/gruppen'}/${id}`;
  const over = still.session !== 'published';
  await deliver(
    deps,
    {
      to: person.email,
      ...renderEmail(locale, url, {
        ...text({
          name: forFan ? creator.name : (seat?.users.display_name ?? 'Fan'),
          title: session.title,
          total: seat ? money(seat.orders.total_minor, seat.orders.currency, locale) : '',
          until: until && until > new Date() ? when(until, { dateStyle: 'long', timeStyle: 'short' }) : '',
          taken: (await seatsTaken(db, [id])).get(id) ?? 0,
          seats: session.seats,
        }),
        body: emailBody(
          paragraphs.flatMap((line) =>
            line ? [{ kind: 'paragraph' as const, content: { text: line } }] : [],
          ),
        ),
      }),
      // Der Kalender des Creators steht im Studio; bei jedem Platz eine Datei wäre zu viel.
      ...(forFan &&
        (event === 'booked' || over) && {
          attachments: [
            {
              filename: sessionFile[locale],
              contentType: 'text/calendar; charset=utf-8',
              content: calendarFile({
                id,
                title: `${session.title} (${creator.name})`,
                place: url,
                from: session.starts_at,
                to: session.ends_at,
                sequence: over ? 1 : 0,
                canceled: over,
              }),
            },
          ],
        }),
    },
    about,
  );
  return 'sent';
}
