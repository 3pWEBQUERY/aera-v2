import { isLocale, type PageLocale } from '@aera/core/translation';
import { signInEmailJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

const VALID_MINUTES = 15;

const texts: Record<PageLocale, EmailText> = {
  de: {
    subject: 'Dein Link zur Anmeldung',
    intro: ['Mit diesem Link ', 'meldest du dich bei Ovateo an', `. Er gilt ${VALID_MINUTES} Minuten.`],
    button: 'Bei Ovateo anmelden',
    note: 'Der Link funktioniert nur einmal, ein Passwort brauchst du nicht. Du hast ihn nicht angefordert? Dann kannst du diese E-Mail ignorieren.',
  },
  en: {
    subject: 'Your sign-in link',
    intro: ['Use this link to ', 'sign in to Ovateo', `. It expires in ${VALID_MINUTES} minutes.`],
    button: 'Sign in to Ovateo',
    note: 'The link works once and you don’t need a password. Didn’t request it? You can ignore this email.',
  },
  es: {
    subject: 'Tu enlace de inicio de sesión',
    intro: ['Utiliza este enlace para ', 'iniciar sesión en Ovateo', `. Caduca en ${VALID_MINUTES} minutos.`],
    button: 'Iniciar sesión en Ovateo',
    note: 'El enlace solo funciona una vez y no necesitas contraseña. Si no lo has solicitado, puedes ignorar este correo.',
  },
  fr: {
    subject: 'Votre lien de connexion',
    intro: [
      'Utilisez ce lien pour ',
      'vous connecter à Ovateo',
      `. Il expire dans ${VALID_MINUTES} minutes.`,
    ],
    button: 'Se connecter à Ovateo',
    note: 'Ce lien est à usage unique. Aucun mot de passe n’est nécessaire. Si vous n’avez pas demandé ce lien, vous pouvez ignorer cet e-mail.',
  },
  it: {
    subject: 'Il tuo link di accesso',
    intro: ['Usa questo link per ', 'accedere a Ovateo', `. Scade tra ${VALID_MINUTES} minuti.`],
    button: 'Accedi a Ovateo',
    note: 'Il link funziona una sola volta e non serve una password. Se non hai richiesto il link, puoi ignorare questa email.',
  },
  nl: {
    subject: 'Je inloglink',
    intro: [
      'Gebruik deze link om ',
      'in te loggen bij Ovateo',
      `. De link verloopt over ${VALID_MINUTES} minuten.`,
    ],
    button: 'Inloggen bij Ovateo',
    note: 'De link werkt één keer en je hebt geen wachtwoord nodig. Heb je de link niet aangevraagd? Dan kun je deze e-mail negeren.',
  },
  pt: {
    subject: 'Seu link de acesso',
    intro: ['Use este link para ', 'entrar na Ovateo', `. Ele expira em ${VALID_MINUTES} minutos.`],
    button: 'Entrar na Ovateo',
    note: 'O link funciona uma única vez e você não precisa de senha. Se não solicitou este link, ignore este e-mail.',
  },
};

/** Erzeugt den Einmal-Link und verschickt ihn. In der Datenbank steht nur der Hash des Tokens. */
export async function sendSignInEmail(deps: EmailDeps, data: unknown) {
  const { db, webOrigin } = deps;
  const job = signInEmailJob.parse(data);
  // Wer eine unserer E-Mails als Spam gemeldet hat, darf sich trotzdem anmelden. Den Link hat die Person selbst verlangt.
  if (await isSuppressed(db, job.email, ['bounce'])) return 'suppressed';

  const token = createToken();
  const user = await db.users.findUnique({ where: { email: job.email }, select: { id: true, locale: true } });
  await db.login_tokens.create({
    data: {
      email: job.email,
      token_hash: hashToken(token),
      purpose: 'sign_in',
      redirect_path: job.redirect_path,
      follow_creator_id: job.follow?.creator_id,
      follow_email_opt_in: job.follow?.email_opt_in,
      expires_at: new Date(Date.now() + VALID_MINUTES * 60_000),
    },
  });

  // Das Token steht hinter #, damit es weder in Server-Protokollen noch im Referrer landet.
  const url = new URL('/anmelden/link', webOrigin);
  if (job.redirect_path) url.searchParams.set('weiter', job.redirect_path);
  url.hash = token;

  const locale = isLocale(user?.locale) ? user.locale : job.locale;
  await deliver(
    deps,
    { to: job.email, ...renderEmail(locale, url.href, texts[locale]) },
    { kind: 'sign_in', user_id: user?.id ?? null },
  );
  return 'sent';
}
