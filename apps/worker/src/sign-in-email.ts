import { signInEmailJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

const VALID_MINUTES = 15;

const texts: Record<'de' | 'en', EmailText> = {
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

  const locale = user?.locale === 'en' || user?.locale === 'de' ? user.locale : job.locale;
  await deliver(
    deps,
    { to: job.email, ...renderEmail(locale, url.href, texts[locale]) },
    { kind: 'sign_in', user_id: user?.id ?? null },
  );
  return 'sent';
}
