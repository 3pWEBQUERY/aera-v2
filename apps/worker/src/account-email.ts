import { storedLocale, type PageLocale } from '@aera/core/translation';
import { accountEmailJob } from '@aera/core/queues';
import { mailTexts } from './mail-texts';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

type Change = 'created' | 'email_changed' | 'admin' | 'moderator';

const texts: Record<PageLocale, Record<Change, EmailText>> = mailTexts(
  {
    created: {
      subject: 'Dein Konto bei Ovateo',
      intro: [
        'Das Team von Ovateo hat für dich ',
        'ein Konto angelegt',
        '. Melde dich mit dieser Adresse an.',
      ],
      button: 'Anmelden',
      note: 'Ein Passwort brauchst du nicht, wir schicken dir einen Link. Du möchtest kein Konto? Dann kannst du diese E-Mail ignorieren.',
    },
    email_changed: {
      subject: 'Deine E-Mail-Adresse wurde geändert',
      intro: [
        'Dein Konto bei Ovateo läuft jetzt über ',
        'eine andere E-Mail-Adresse',
        '. Diese hier gilt nicht mehr.',
      ],
      button: 'Zu Ovateo',
      note: 'Geändert hat sie das Team von Ovateo. Du hast nicht darum gebeten? Dann melde dich bitte bei uns.',
    },
    moderator: {
      subject: 'Du gehörst zur Moderation',
      intro: ['Du kannst jetzt ', 'Meldungen, Creator und Uploads', ' bei Ovateo prüfen.'],
      button: 'Zum Admin-Bereich',
      note: 'Dafür brauchst du einen zweiten Faktor. Beim ersten Öffnen führen wir dich durch das Einrichten.',
    },
    admin: {
      subject: 'Du bist jetzt Admin',
      intro: ['Du hast jetzt ', 'vollen Zugang zum Admin-Bereich', ' von Ovateo.'],
      button: 'Zum Admin-Bereich',
      note: 'Dafür brauchst du einen zweiten Faktor. Beim ersten Öffnen führen wir dich durch das Einrichten.',
    },
  },
  (tr) => ({
    created: {
      subject: tr('Your Ovateo account'),
      intro: [
        tr('The Ovateo team has '),
        tr('created an account'),
        tr(' for you. Sign in with this address.'),
      ],
      button: tr('Sign in'),
      note: tr(
        'You don’t need a password, we’ll send you a link. Don’t want an account? You can ignore this email.',
      ),
    },
    email_changed: {
      subject: tr('Your email address was changed'),
      intro: [
        tr('Your Ovateo account now uses '),
        tr('a different email address'),
        tr('. This one no longer works.'),
      ],
      button: tr('Go to Ovateo'),
      note: tr('The Ovateo team made this change. Didn’t ask for it? Please get in touch with us.'),
    },
    moderator: {
      subject: tr('You’re now a moderator'),
      intro: [tr('You can now review '), tr('reports, creators and uploads'), tr(' on Ovateo.')],
      button: tr('Go to the admin area'),
      note: tr(
        'You’ll need a second factor. We’ll guide you through setting it up the first time you open it.',
      ),
    },
    admin: {
      subject: tr('You’re now an admin'),
      intro: [tr('You now have '), tr('full access to the admin area'), tr(' of Ovateo.')],
      button: tr('Go to the admin area'),
      note: tr(
        'You’ll need a second factor. We’ll guide you through setting it up the first time you open it.',
      ),
    },
  }),
);
const PATHS: Record<Change, string> = {
  created: '/anmelden',
  email_changed: '/',
  admin: '/admin',
  moderator: '/admin',
};

/** Sagt einer Person, was ein Admin an ihrem Konto geändert hat (A-12). */
export async function sendAccountEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const job = accountEmailJob.parse(data);
  const user = await db.users.findUnique({
    where: { id: job.id },
    include: { platform_roles_platform_roles_user_idTousers: true },
  });
  if (user?.status !== 'active' && job.change !== 'email_changed') return 'obsolete';
  const roles = user?.platform_roles_platform_roles_user_idTousers.map(({ role }) => role) ?? [];
  // Zählt, was jetzt gilt: Inzwischen kann ein Recht wieder weg sein.
  const role = roles.includes('admin') ? 'admin' : roles.length ? 'moderator' : null;
  const change = job.change === 'role' ? role : job.change;
  const to = job.change === 'email_changed' ? job.to : user?.email;
  if (!user || !change || !to) return 'obsolete';
  if (await isSuppressed(db, to)) return 'suppressed';
  const locale = storedLocale(user.locale);
  await deliver(
    deps,
    { to, ...renderEmail(locale, new URL(PATHS[change], webOrigin).href, texts[locale][change]) },
    { kind: 'account', user_id: user.id },
  );
  return 'sent';
}
