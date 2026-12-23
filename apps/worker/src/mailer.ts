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
