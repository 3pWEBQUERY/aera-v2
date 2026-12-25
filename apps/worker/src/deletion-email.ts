import { storedLocale, formatLocale, type PageLocale } from '@aera/core/translation';
import { rowJob } from '@aera/core/queues';
import { mailTexts } from './mail-texts';
import { deliver, renderEmail, type EmailDeps, type EmailText } from './email';

const texts: Record<PageLocale, (date: string) => EmailText> = mailTexts(
  (date) => ({
    subject: 'Dein Konto wird gelöscht',
    intro: [
      'Du hast die Löschung beantragt. Am ',
      date,
      ' löschen wir dein Konto. Bis dahin kannst du sie zurückziehen.',
    ],
    button: 'Zum Konto',
    note: 'Du warst das nicht? Zieh die Löschung im Konto zurück und melde fremde Geräte ab.',
  }),
  (tr) => (date) => ({
    subject: tr('Your account will be deleted'),
    intro: [
      tr('You asked us to delete your account. We’ll do so on '),
      date,
      tr('. You can cancel until then.'),
    ],
    button: tr('Go to account'),
    note: tr('Wasn’t you? Cancel the deletion in your account and sign out unknown devices.'),
  }),
);

/** Hat das Team die Löschung veranlasst, kann die Person sie nicht zurückziehen. */
const staffTexts: Record<PageLocale, (date: string) => EmailText> = mailTexts(
  (date) => ({
    subject: 'Dein Konto wird gelöscht',
    intro: ['Das Team von Ovateo löscht dein Konto ', `am ${date}`, ' oder kurz danach.'],
    button: 'Zum Datenschutz',
    note: 'Bis dahin kannst du dort noch einen Export deiner Daten anfordern.',
  }),
  (tr) => (date) => ({
    subject: tr('Your account will be deleted'),
    intro: [tr('The Ovateo team will delete your account '), tr('on {0}', date), tr(' or shortly after.')],
    button: tr('Go to privacy settings'),
    note: tr('Until then you can request an export of your data there.'),
  }),
);

/** Bestätigt den Antrag auf Löschung (F-7), damit ihn niemand unbemerkt für jemand anderen stellt. */
export async function sendDeletionEmail(deps: EmailDeps, data: unknown) {
  const request = await deps.db.deletion_requests.findUnique({
    where: { id: rowJob.parse(data).id },
    include: { users: true },
  });
  if (request?.status !== 'scheduled' || !request.users.email) return 'obsolete';
  const { email, id: user_id, time_zone: timeZone } = request.users;
  const locale = storedLocale(request.users.locale);
  const date = new Intl.DateTimeFormat(formatLocale(locale), { dateStyle: 'long', timeZone });
  await deliver(
    deps,
    {
      to: email,
      ...renderEmail(
        locale,
        `${deps.webOrigin}/konto/datenschutz`,
        (request.by_staff ? staffTexts : texts)[locale](date.format(request.execute_at)),
      ),
    },
    { kind: 'account_deletion', user_id },
  );
  return 'sent';
}
