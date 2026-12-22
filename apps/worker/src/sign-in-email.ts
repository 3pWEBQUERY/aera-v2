import { signInEmailJob } from '@aera/core/queues';
import { createToken, hashToken } from '@aera/core/tokens';
import type { Db } from '@aera/db';
import type { SendMail } from './mailer';

const VALID_MINUTES = 15;

const texts = {
  de: {
    subject: 'Dein Link zur Anmeldung',
    intro: 'Mit diesem Link meldest du dich bei aera an. Ein Passwort brauchst du nicht.',
    button: 'Bei aera anmelden',
    note: `Der Link gilt ${VALID_MINUTES} Minuten und nur einmal. Du hast ihn nicht angefordert? Dann kannst du diese E-Mail ignorieren.`,
  },
  en: {
    subject: 'Your sign-in link',
    intro: 'Use this link to sign in to aera. You don’t need a password.',
    button: 'Sign in to aera',
    note: `The link is valid for ${VALID_MINUTES} minutes and works once. Didn’t request it? You can ignore this email.`,
  },
};

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderSignInEmail(locale: 'de' | 'en', url: string) {
  const t = texts[locale];
  return {
    subject: t.subject,
    text: `${t.intro}\n\n${url}\n\n${t.note}\n`,
    html: `<!doctype html><html lang="${locale}"><body style="margin:0;padding:32px 16px;background:#f4f5f7;font:16px/1.55 'Helvetica Neue',Arial,sans-serif;color:#0f1115">
<div style="max-width:440px;margin:auto;padding:32px;background:#fff;border:1px solid #e4e6eb;border-radius:16px">
<p style="margin:0 0 24px;font-size:24px;font-weight:600;letter-spacing:-.05em">aera</p>
<p style="margin:0 0 24px">${t.intro}</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;background:#14161b;color:#fff;border-radius:10px;font-weight:600;text-decoration:none">${t.button}</a></p>
<p style="margin:0;font-size:13px;color:#626875">${t.note}</p>
</div></body></html>`,
  };
}

/** Erzeugt den Einmal-Link und verschickt ihn. In der Datenbank steht nur der Hash des Tokens. */
export async function sendSignInEmail(
  { db, sendMail, webOrigin }: { db: Db; sendMail: SendMail; webOrigin: string },
  data: unknown,
) {
  const job = signInEmailJob.parse(data);
  // An Adressen mit Rückläufern oder Beschwerden geht nichts mehr, sonst leidet die Zustellung für alle.
  if (await db.email_suppressions.findUnique({ where: { email: job.email } })) return 'suppressed';

  const token = createToken();
  const user = await db.users.findUnique({ where: { email: job.email }, select: { id: true, locale: true } });
  await db.login_tokens.create({
    data: {
      email: job.email,
      token_hash: hashToken(token),
      purpose: 'sign_in',
      redirect_path: job.redirect_path,
      expires_at: new Date(Date.now() + VALID_MINUTES * 60_000),
    },
  });

  // Das Token steht hinter #, damit es weder in Server-Protokollen noch im Referrer landet.
  const url = new URL('/anmelden/link', webOrigin);
  if (job.redirect_path) url.searchParams.set('weiter', job.redirect_path);
  url.hash = token;

  const message = await db.email_messages.create({
    data: { user_id: user?.id ?? null, to_email: job.email, kind: 'sign_in' },
  });
  try {
    const locale = user?.locale === 'en' || user?.locale === 'de' ? user.locale : job.locale;
    const provider_message_id = await sendMail({ to: job.email, ...renderSignInEmail(locale, url.href) });
    await db.email_messages.update({
      where: { id: message.id },
      data: { status: 'sent', sent_at: new Date(), provider_message_id },
    });
  } catch (err) {
    await db.email_messages.update({ where: { id: message.id }, data: { status: 'failed' } });
    throw err;
  }
  return 'sent';
}
