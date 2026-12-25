import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { calendarFile } from '@aera/core/calendar';
import { calendarSequence, freeUntil } from '@aera/core/calls';
import { callEmailJob, type CallEmailJob } from '@aera/core/queues';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, wantsEmail, type EmailDeps, type EmailText } from './email';
import { emailBody } from './post-email';
import { money } from './receipt-email';

interface Facts {
  /** Die andere Seite. */
  name: string;
  title: string;
  total: string;
  /** Bis wann der Fan kostenlos absagt oder verschiebt; leer, wenn es vorbei ist. */
  until: string;
}
type Texts = Record<CallEmailJob['event'], Partial<Record<CallEmailJob['to'], (f: Facts) => EmailText>>>;
const callFile = {
  de: 'call.ics',
  en: 'call.ics',
  es: 'videollamada.ics',
  fr: 'appel.ics',
  it: 'chiamata.ics',
  nl: 'videogesprek.ics',
  pt: 'videochamada.ics',
};
const texts: Record<PageLocale, Texts> = mailTexts(
  {
    booked: {
      fan: ({ name, title, until }) => ({
        subject: `Dein Call mit ${name}`,
        intro: ['', title, ' ist gebucht.'],
        button: 'Call ansehen',
        note: until
          ? `Bis ${until} kannst du kostenlos absagen oder verschieben. Der Anhang trägt den Call in deinen Kalender ein.`
          : 'Der Anhang trägt den Call in deinen Kalender ein.',
      }),
      creator: ({ name, title, total }) => ({
        subject: `${name} hat einen Call gebucht`,
        intro: ['', title, ` für ${total}.`],
        button: 'Call ansehen',
        note: 'Kannst du dann nicht, bitte im Studio um eine andere Zeit oder sag ab.',
      }),
    },
    moved: {
      fan: ({ name, title }) => ({
        subject: `Neue Zeit für deinen Call mit ${name}`,
        intro: ['', title, ' ist verschoben.'],
        button: 'Call ansehen',
        note: 'Der Anhang ersetzt den bisherigen Eintrag in deinem Kalender.',
      }),
      creator: ({ name, title }) => ({
        subject: `${name} hat den Call verschoben`,
        intro: ['', title, ' hat eine neue Zeit.'],
        button: 'Call ansehen',
        note: 'Der Anhang ersetzt den bisherigen Eintrag in deinem Kalender.',
      }),
    },
    move_asked: {
      fan: ({ name, title }) => ({
        subject: `${name} bittet um eine andere Zeit`,
        intro: ['Für ', title, ' passt die gebuchte Zeit nicht mehr.'],
        button: 'Neue Zeit wählen',
        note: 'Du kannst auch absagen und bekommst dein Geld zurück.',
      }),
    },
    canceled: {
      fan: ({ name, title, total }) => ({
        subject: `${name} hat euren Call abgesagt`,
        intro: [`${title} findet nicht statt. Du bekommst `, total, ' zurück.'],
        button: 'Call ansehen',
        note: 'Bis das Geld bei dir ist, vergehen je nach Bank einige Tage.',
      }),
      creator: ({ name, title }) => ({
        subject: `${name} hat den Call abgesagt`,
        intro: ['', title, ' findet nicht statt. Der Fan erhält sein Geld zurück.'],
        button: 'Alle Calls ansehen',
        note: 'Die Zeit ist wieder frei.',
      }),
    },
    tomorrow: {
      fan: ({ name, title }) => ({
        subject: `Bald ist dein Call mit ${name}`,
        intro: ['', title, ' beginnt in weniger als einem Tag.'],
        button: 'Call ansehen',
        note: 'Der Video-Raum öffnet zehn Minuten vorher. Du brauchst nur deinen Browser.',
      }),
      creator: ({ name, title }) => ({
        subject: `Bald ist dein Call mit ${name}`,
        intro: ['', title, ' beginnt in weniger als einem Tag.'],
        button: 'Call ansehen',
        note: 'Der Video-Raum öffnet zehn Minuten vorher. Du brauchst nur deinen Browser.',
      }),
    },
    soon: {
      fan: ({ name, title }) => ({
        subject: `Gleich beginnt dein Call mit ${name}`,
        intro: ['', title, ' beginnt in weniger als einer Stunde.'],
        button: 'Zum Call',
        note: 'Der Video-Raum öffnet zehn Minuten vorher.',
      }),
      creator: ({ name, title }) => ({
        subject: `Gleich beginnt dein Call mit ${name}`,
        intro: ['', title, ' beginnt in weniger als einer Stunde.'],
        button: 'Zum Call',
        note: 'Bist du nicht spätestens zur Hälfte da, erhält der Fan sein Geld zurück.',
      }),
    },
    missed: {
      fan: ({ name, title, total }) => ({
        subject: `${name} kam nicht zum Call`,
        intro: [`Das tut uns leid. Du bekommst für ${title} `, total, ' zurück.'],
        button: 'Call ansehen',
        note: 'Bis das Geld bei dir ist, vergehen je nach Bank einige Tage.',
      }),
      creator: ({ name, title }) => ({
        subject: `Du hast den Call mit ${name} verpasst`,
        intro: ['', title, ' fand nicht statt. Der Fan erhält sein Geld zurück.'],
        button: 'Call ansehen',
        note: 'Ein Call zählt, wenn du spätestens zur Hälfte im Video-Raum bist.',
      }),
    },
    taken: {
      fan: ({ name, title, total }) => ({
        subject: `Dein Call mit ${name} ist nicht zustande gekommen`,
        intro: [
          `Während deiner Zahlung wurde die Zeit für ${title} vergeben. Du bekommst `,
          total,
          ' zurück.',
        ],
        button: 'Call ansehen',
        note: 'Auf der Seite des Creators kannst du eine andere Zeit wählen.',
      }),
    },
  },
  (tr) => ({
    booked: {
      fan: ({ name, title, until }) => ({
        subject: tr('Your call with {0}', name),
        intro: ['', title, tr(' is booked.')],
        button: tr('View call'),
        note: until
          ? tr(
              'You can cancel or move it for free until {0}. The attachment adds the call to your calendar.',
              until,
            )
          : tr('The attachment adds the call to your calendar.'),
      }),
      creator: ({ name, title, total }) => ({
        subject: tr('{0} booked a call', name),
        intro: ['', title, tr(' for {0}.', total)],
        button: tr('View call'),
        note: tr('Can’t make it? Ask for another time or cancel in your studio.'),
      }),
    },
    moved: {
      fan: ({ name, title }) => ({
        subject: tr('New time for your call with {0}', name),
        intro: ['', title, tr(' has been moved.')],
        button: tr('View call'),
        note: tr('The attachment replaces the entry in your calendar.'),
      }),
      creator: ({ name, title }) => ({
        subject: tr('{0} moved the call', name),
        intro: ['', title, tr(' has a new time.')],
        button: tr('View call'),
        note: tr('The attachment replaces the entry in your calendar.'),
      }),
    },
    move_asked: {
      fan: ({ name, title }) => ({
        subject: tr('{0} is asking for another time', name),
        intro: [tr('The booked time for '), title, tr(' no longer works.')],
        button: tr('Choose a new time'),
        note: tr('You can also cancel and get your money back.'),
      }),
    },
    canceled: {
      fan: ({ name, title, total }) => ({
        subject: tr('{0} canceled your call', name),
        intro: [tr('{0} will not take place. We’re refunding ', title), total, '.'],
        button: tr('View call'),
        note: tr('Depending on your bank, it can take a few days to arrive.'),
      }),
      creator: ({ name, title }) => ({
        subject: tr('{0} canceled the call', name),
        intro: ['', title, tr(' will not take place. The fan gets their money back.')],
        button: tr('View all calls'),
        note: tr('The time is free again.'),
      }),
    },
    tomorrow: {
      fan: ({ name, title }) => ({
        subject: tr('Your call with {0} is coming up', name),
        intro: ['', title, tr(' starts in less than a day.')],
        button: tr('View call'),
        note: tr('The video room opens ten minutes before. All you need is your browser.'),
      }),
      creator: ({ name, title }) => ({
        subject: tr('Your call with {0} is coming up', name),
        intro: ['', title, tr(' starts in less than a day.')],
        button: tr('View call'),
        note: tr('The video room opens ten minutes before. All you need is your browser.'),
      }),
    },
    soon: {
      fan: ({ name, title }) => ({
        subject: tr('Your call with {0} starts soon', name),
        intro: ['', title, tr(' starts in less than an hour.')],
        button: tr('Go to call'),
        note: tr('The video room opens ten minutes before.'),
      }),
      creator: ({ name, title }) => ({
        subject: tr('Your call with {0} starts soon', name),
        intro: ['', title, tr(' starts in less than an hour.')],
        button: tr('Go to call'),
        note: tr('If you’re not there by halfway through, the fan gets their money back.'),
      }),
    },
    missed: {
      fan: ({ name, title, total }) => ({
        subject: tr('{0} didn’t come to the call', name),
        intro: [tr('We’re sorry. For {0}, we’re refunding ', title), total, '.'],
        button: tr('View call'),
        note: tr('Depending on your bank, it can take a few days to arrive.'),
      }),
      creator: ({ name, title }) => ({
        subject: tr('You missed the call with {0}', name),
        intro: ['', title, tr(' didn’t take place. The fan gets their money back.')],
        button: tr('View call'),
        note: tr('A call counts if you’re in the video room by halfway through.'),
      }),
    },
    taken: {
      fan: ({ name, title, total }) => ({
        subject: tr('Your call with {0} didn’t work out', name),
        intro: [tr('The time for {0} was taken while you were paying. We’re refunding ', title), total, '.'],
        button: tr('View call'),
        note: tr('You can choose another time on the creator’s page.'),
      }),
    },
  }),
);

/** In welchem Stand des Calls eine E-Mail noch stimmt. */
const STILL: Record<CallEmailJob['event'], string> = {
  booked: 'booked',
  moved: 'booked',
  move_asked: 'booked',
  tomorrow: 'booked',
  soon: 'booked',
  canceled: 'canceled',
  taken: 'canceled',
  missed: 'missed',
};

/** Hält beide Seiten eines Video-Calls auf dem Laufenden und erinnert sie (D-7). */
export async function sendCallEmail(deps: EmailDeps, data: unknown) {
  const { id, to, event } = callEmailJob.parse(data);
  const { db, webOrigin } = deps;
  const call = await db.bookings.findUnique({
    where: { id },
    include: {
      creators: { include: { users_creators_owner_user_idTousers: true } },
      users: true,
      orders: true,
    },
  });
  if (!call || call.status !== STILL[event]) return 'obsolete';
  if (event === 'move_asked' && !call.move_asked_at) return 'obsolete';
  if (['tomorrow', 'soon'].includes(event) && call.starts_at <= new Date()) return 'obsolete';
  const { creators: creator, users: fan, orders: order } = call;
  const forFan = to === 'fan';
  const person = forFan ? fan : creator.users_creators_owner_user_idTousers;
  if (!person.email || person.status !== 'active') return 'obsolete';
  const about = { user_id: person.id, creator_id: creator.id, kind: forFan ? 'message' : 'creator_tasks' };
  // Was mit dem eigenen Geld und der gebuchten Zeit geschieht, erfahren beide auch ohne Hinweise.
  if (['tomorrow', 'soon'].includes(event) && !(await wantsEmail(db, about))) return 'obsolete';
  if (await isSuppressed(db, person.email)) return 'suppressed';

  const locale = storedLocale(person.locale);
  const when = (at: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(formatLocale(locale), {
      ...options,
      timeZone: person.time_zone,
    }).format(at);
  const text = texts[locale][event][to];
  if (!text) return 'obsolete';
  const name = forFan ? creator.name : (fan.display_name ?? 'Fan');
  const until = freeUntil(call);
  const planned = STILL[event] === 'booked';
  const paragraphs = [
    when(call.starts_at, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }),
    ...(!forFan && event === 'booked' ? [call.topic] : []),
    // Eine Begründung stammt immer von der anderen Seite.
    ...(event === 'canceled' || event === 'move_asked' ? [call.note] : []),
  ];
  const url = `${webOrigin}${forFan ? '/calls' : '/studio/calls'}/${id}`;
  await deliver(
    deps,
    {
      to: person.email,
      ...renderEmail(locale, url, {
        ...text({
          name,
          title: call.title,
          total: money(order.total_minor, order.currency, locale),
          until: until > new Date() ? when(until, { dateStyle: 'long', timeStyle: 'short' }) : '',
        }),
        body: emailBody(
          paragraphs.flatMap((line) =>
            line ? [{ kind: 'paragraph' as const, content: { text: line } }] : [],
          ),
        ),
      }),
      ...((event === 'booked' || event === 'moved' || !planned) && {
        attachments: [
          {
            filename: callFile[locale],
            contentType: 'text/calendar; charset=utf-8',
            content: calendarFile({
              id,
              title: `${call.title} (${name})`,
              place: url,
              from: call.starts_at,
              to: call.ends_at,
              sequence: calendarSequence(call.planned_at) + (planned ? 0 : 1),
              canceled: !planned,
            }),
          },
        ],
      }),
    },
    about,
  );
  return 'sent';
}
