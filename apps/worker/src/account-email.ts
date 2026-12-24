import { accountEmailJob } from '@aera/core/queues';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

type Change = 'created' | 'email_changed' | 'admin' | 'moderator';

const texts: Record<'de' | 'en', Record<Change, EmailText>> = {
  de: {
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
  en: {
    created: {
      subject: 'Your Ovateo account',
      intro: ['The Ovateo team has ', 'created an account', ' for you. Sign in with this address.'],
      button: 'Sign in',
      note: 'You don’t need a password, we’ll send you a link. Don’t want an account? You can ignore this email.',
    },
    email_changed: {
      subject: 'Your email address was changed',
      intro: ['Your Ovateo account now uses ', 'a different email address', '. This one no longer works.'],
      button: 'Go to Ovateo',
      note: 'The Ovateo team made this change. Didn’t ask for it? Please get in touch with us.',
    },
    moderator: {
      subject: 'You’re now a moderator',
      intro: ['You can now review ', 'reports, creators and uploads', ' on Ovateo.'],
      button: 'Go to the admin area',
      note: 'You’ll need a second factor. We’ll guide you through setting it up the first time you open it.',
    },
    admin: {
      subject: 'You’re now an admin',
      intro: ['You now have ', 'full access to the admin area', ' of Ovateo.'],
      button: 'Go to the admin area',
      note: 'You’ll need a second factor. We’ll guide you through setting it up the first time you open it.',
    },
  },
};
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
  const locale = user.locale === 'en' ? 'en' : 'de';
  await deliver(
    deps,
    { to, ...renderEmail(locale, new URL(PATHS[change], webOrigin).href, texts[locale][change]) },
    { kind: 'account', user_id: user.id },
  );
  return 'sent';
}
