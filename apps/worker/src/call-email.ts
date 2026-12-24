import { calendarFile } from '@aera/core/calendar';
import { calendarSequence, freeUntil } from '@aera/core/calls';
import { callEmailJob, type CallEmailJob } from '@aera/core/queues';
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
const texts: Record<'de' | 'en', Texts> = {
  de: {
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
  en: {
    booked: {
      fan: ({ name, title, until }) => ({
        subject: `Your call with ${name}`,
        intro: ['', title, ' is booked.'],
        button: 'View call',
        note: until
          ? `You can cancel or move it for free until ${until}. The attachment adds the call to your calendar.`
          : 'The attachment adds the call to your calendar.',
      }),
      creator: ({ name, title, total }) => ({
        subject: `${name} booked a call`,
        intro: ['', title, ` for ${total}.`],
        button: 'View call',
        note: 'Can’t make it? Ask for another time or cancel in your studio.',
      }),
    },
    moved: {
      fan: ({ name, title }) => ({
        subject: `New time for your call with ${name}`,
        intro: ['', title, ' has been moved.'],
        button: 'View call',
        note: 'The attachment replaces the entry in your calendar.',
      }),
      creator: ({ name, title }) => ({
        subject: `${name} moved the call`,
        intro: ['', title, ' has a new time.'],
        button: 'View call',
        note: 'The attachment replaces the entry in your calendar.',
      }),
    },
    move_asked: {
      fan: ({ name, title }) => ({
        subject: `${name} is asking for another time`,
        intro: ['The booked time for ', title, ' no longer works.'],
        button: 'Choose a new time',
        note: 'You can also cancel and get your money back.',
      }),
    },
    canceled: {
      fan: ({ name, title, total }) => ({
        subject: `${name} canceled your call`,
        intro: [`${title} will not take place. We’re refunding `, total, '.'],
        button: 'View call',
        note: 'Depending on your bank, it can take a few days to arrive.',
      }),
      creator: ({ name, title }) => ({
        subject: `${name} canceled the call`,
        intro: ['', title, ' will not take place. The fan gets their money back.'],
        button: 'View all calls',
        note: 'The time is free again.',
      }),
    },
    tomorrow: {
      fan: ({ name, title }) => ({
        subject: `Your call with ${name} is coming up`,
        intro: ['', title, ' starts in less than a day.'],
        button: 'View call',
        note: 'The video room opens ten minutes before. All you need is your browser.',
      }),
      creator: ({ name, title }) => ({
        subject: `Your call with ${name} is coming up`,
        intro: ['', title, ' starts in less than a day.'],
        button: 'View call',
        note: 'The video room opens ten minutes before. All you need is your browser.',
      }),
    },
    soon: {
      fan: ({ name, title }) => ({
        subject: `Your call with ${name} starts soon`,
        intro: ['', title, ' starts in less than an hour.'],
        button: 'Go to call',
        note: 'The video room opens ten minutes before.',
      }),
      creator: ({ name, title }) => ({
        subject: `Your call with ${name} starts soon`,
        intro: ['', title, ' starts in less than an hour.'],
        button: 'Go to call',
        note: 'If you’re not there by halfway through, the fan gets their money back.',
      }),
    },
    missed: {
      fan: ({ name, title, total }) => ({
        subject: `${name} didn’t come to the call`,
        intro: [`We’re sorry. For ${title}, we’re refunding `, total, '.'],
        button: 'View call',
        note: 'Depending on your bank, it can take a few days to arrive.',
      }),
      creator: ({ name, title }) => ({
        subject: `You missed the call with ${name}`,
        intro: ['', title, ' didn’t take place. The fan gets their money back.'],
        button: 'View call',
        note: 'A call counts if you’re in the video room by halfway through.',
      }),
    },
    taken: {
      fan: ({ name, title, total }) => ({
        subject: `Your call with ${name} didn’t work out`,
        intro: [`The time for ${title} was taken while you were paying. We’re refunding `, total, '.'],
        button: 'View call',
        note: 'You can choose another time on the creator’s page.',
      }),
    },
  },
};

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

  const locale = person.locale === 'en' ? 'en' : 'de';
  const when = (at: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale === 'de' ? 'de-CH' : 'en-GB', {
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
          total: money(order.total_minor, order.currency),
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
            filename: 'call.ics',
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
