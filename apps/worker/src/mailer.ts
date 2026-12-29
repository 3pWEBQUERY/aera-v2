import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createTransport } from 'nodemailer';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Name vor der Absenderadresse, sonst gilt der aus MAIL_FROM. */
  from_name?: string;
  /** Wohin «Antworten» im Mailprogramm schreibt. */
  replyTo?: string;
  attachments?: { filename: string; content: string; contentType: string }[];
  headers?: Record<string, string>;
}
/** Versendet eine Nachricht und gibt die Kennung des Anbieters zurück. */
export type SendMail = (mail: Mail) => Promise<string>;

// Resend replaces the local SMTP Message-ID. For sign-in links, keep the actual
// provider ID returned by the API so delayed events match the right attempt.
export function createLoginMailer(
  env: { SMTP_URL?: string; MAIL_FROM: string },
  fallback: SendMail,
): SendMail {
  const smtp = env.SMTP_URL && new URL(env.SMTP_URL);
  if (!smtp || smtp.hostname !== 'smtp.resend.com' || !smtp.password) return fallback;
  const key = decodeURIComponent(smtp.password);
  return async ({ to, subject, html, text }) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, html, text }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error('Resend login mail HTTP ' + response.status);
    const result = (await response.json()) as { id?: string };
    if (typeof result.id !== 'string' || !result.id) throw new Error('Missing Resend message ID');
    return result.id;
  };
}

export function createMailer(env: { SMTP_URL?: string; MAIL_DIR?: string; MAIL_FROM: string }): SendMail {
  if (env.SMTP_URL) {
    const transport = createTransport(env.SMTP_URL);
    const address = env.MAIL_FROM.match(/<(.+)>/)?.[1] ?? env.MAIL_FROM;
    return async ({ from_name, ...mail }) => {
      const from = from_name ? { name: from_name, address } : env.MAIL_FROM;
      return (await transport.sendMail({ from, ...mail })).messageId;
    };
  }
  const dir = env.MAIL_DIR;
  if (!dir) throw new Error('SMTP_URL oder MAIL_DIR ist nötig');
  return async (mail) => {
    const id = randomUUID();
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, `${Date.now()}-${id}.json`), JSON.stringify(mail, null, 2));
    return id;
  };
}
