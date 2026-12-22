import type { Db } from '@aera/db';
import type { Mail, SendMail } from './mailer';

export interface EmailDeps {
  db: Db;
  sendMail: SendMail;
  webOrigin: string;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Nachricht mit einer Schaltfläche, als Text und als HTML. */
export function renderEmail(
  locale: 'de' | 'en',
  url: string,
  t: { subject: string; intro: string; button: string; note: string },
): Omit<Mail, 'to'> {
  return {
    subject: t.subject,
    text: `${t.intro}\n\n${url}\n\n${t.note}\n`,
    html: `<!doctype html><html lang="${locale}"><body style="margin:0;padding:32px 16px;background:#f4f5f7;font:16px/1.55 'Helvetica Neue',Arial,sans-serif;color:#0f1115">
<div style="max-width:440px;margin:auto;padding:32px;background:#fff;border:1px solid #e4e6eb;border-radius:16px">
<p style="margin:0 0 24px;font-size:24px;font-weight:600;letter-spacing:-.05em">aera</p>
<p style="margin:0 0 24px">${escapeHtml(t.intro)}</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;background:#14161b;color:#fff;border-radius:10px;font-weight:600;text-decoration:none">${escapeHtml(t.button)}</a></p>
<p style="margin:0;font-size:13px;color:#626875">${escapeHtml(t.note)}</p>
</div></body></html>`,
  };
}

/** An Adressen mit Rückläufern oder Beschwerden geht nichts mehr, sonst leidet die Zustellung für alle. */
export const isSuppressed = async (db: Db, email: string) =>
  (await db.email_suppressions.findUnique({ where: { email } })) !== null;

/** Verschickt die Nachricht und hält den Stand fest. Ein Fehler geht an die Warteschlange zurück. */
export async function deliver(
  { db, sendMail }: EmailDeps,
  mail: Mail,
  record: { kind: string; user_id?: string | null; creator_id?: string },
) {
  const message = await db.email_messages.create({ data: { ...record, to_email: mail.to } });
  try {
    const provider_message_id = await sendMail(mail);
    await db.email_messages.update({
      where: { id: message.id },
      data: { status: 'sent', sent_at: new Date(), provider_message_id },
    });
  } catch (err) {
    await db.email_messages.update({ where: { id: message.id }, data: { status: 'failed' } });
    throw err;
  }
}
