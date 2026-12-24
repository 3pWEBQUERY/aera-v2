import { rowJob } from '@aera/core/queues';
import { deliver, renderEmail, type EmailDeps, type EmailText } from './email';

const texts: Record<'de' | 'en', (date: string) => EmailText> = {
  de: (date) => ({
    subject: 'Dein Konto wird gelöscht',
    intro: [
      'Du hast die Löschung beantragt. Am ',
      date,
      ' löschen wir dein Konto. Bis dahin kannst du sie zurückziehen.',
    ],
    button: 'Zum Konto',
    note: 'Du warst das nicht? Zieh die Löschung im Konto zurück und melde fremde Geräte ab.',
  }),
  en: (date) => ({
    subject: 'Your account will be deleted',
    intro: ['You asked us to delete your account. We’ll do so on ', date, '. You can cancel until then.'],
    button: 'Go to account',
    note: 'Wasn’t you? Cancel the deletion in your account and sign out unknown devices.',
  }),
};

/** Hat das Team die Löschung veranlasst, kann die Person sie nicht zurückziehen. */
const staffTexts: Record<'de' | 'en', (date: string) => EmailText> = {
  de: (date) => ({
    subject: 'Dein Konto wird gelöscht',
    intro: ['Das Team von Ovateo löscht dein Konto ', `am ${date}`, ' oder kurz danach.'],
    button: 'Zum Datenschutz',
    note: 'Bis dahin kannst du dort noch einen Export deiner Daten anfordern.',
  }),
  en: (date) => ({
    subject: 'Your account will be deleted',
    intro: ['The Ovateo team will delete your account ', `on ${date}`, ' or shortly after.'],
    button: 'Go to privacy settings',
    note: 'Until then you can request an export of your data there.',
  }),
};

/** Bestätigt den Antrag auf Löschung (F-7), damit ihn niemand unbemerkt für jemand anderen stellt. */
export async function sendDeletionEmail(deps: EmailDeps, data: unknown) {
  const request = await deps.db.deletion_requests.findUnique({
    where: { id: rowJob.parse(data).id },
    include: { users: true },
  });
  if (request?.status !== 'scheduled' || !request.users.email) return 'obsolete';
  const { email, id: user_id, time_zone: timeZone } = request.users;
  const locale = request.users.locale === 'en' ? 'en' : 'de';
  const date = new Intl.DateTimeFormat(locale === 'de' ? 'de-CH' : 'en-GB', { dateStyle: 'long', timeZone });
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
