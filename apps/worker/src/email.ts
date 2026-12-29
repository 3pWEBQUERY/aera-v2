import type { PageLocale } from '@aera/core/translation';
import { createToken, hashToken } from '@aera/core/tokens';
import type { Db } from '@aera/db';
import type { Mail, SendMail } from './mailer';

export interface EmailDeps {
  db: Db;
  sendMail: SendMail;
  webOrigin: string;
}

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Inhalt einer Nachricht. Im Einstieg wird der mittlere Teil hervorgehoben. */
export interface EmailText {
  subject: string;
  intro: [before: string, strong: string, after: string];
  button: string;
  note: string;
  /** Längerer Text zwischen Einstieg und Schaltfläche. */
  body?: { html: string; text: string };
  /** Link zum Abmelden unter dem Hinweis. */
  leave?: { label: string; url: string };
  /** Absender statt Ovateo, etwa der Creator mit seiner Seite (Tarife mit `own_email_brand`). */
  brand?: { name: string; url: string };
}

const FONT = `-apple-system,BlinkMacSystemFont,Inter,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif`;

// Hell steht direkt an den Elementen, damit es auch dort stimmt, wo <style> oder die Abfrage fehlt.
const STYLE = `:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (max-width:480px){.top{padding-top:56px!important}.title{font-size:34px!important}}
@media (prefers-color-scheme:dark){
.page{background:#000!important}
.strong{color:#fff!important}
.muted{color:#8f8f8f!important}
.button{background:#fff!important;color:#000!important}
}`;

/**
 * Nachricht mit einer Schaltfläche, als Text und als HTML. Hell oder dunkel folgt dem System. `home` ist die
 * Hauptdomain; sie weicht ab, wenn der Link auf die Seite eines Creators führt.
 */
export function renderEmail(locale: PageLocale, url: string, t: EmailText, home = url): Omit<Mail, 'to'> {
  const { origin, host } = new URL(home);
  const [before, strong, after] = t.intro.map(escapeHtml);
  const { brand } = t;
  const muted = 'margin:0;font-size:16px;line-height:24px;color:#666';
  return {
    subject: t.subject,
    text: [
      t.intro.join(''),
      ...(t.body ? [t.body.text] : []),
      url,
      t.note,
      ...(t.leave ? [`${t.leave.label}: ${t.leave.url}`] : []),
    ]
      .join('\n\n')
      .concat('\n'),
    html: `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(t.subject)}</title>
<style>${STYLE}</style>
</head>
<body class="page" style="margin:0;padding:0;background:#fff">
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fff">
<tr><td class="top" align="center" style="padding:96px 20px 72px;font-family:${FONT};text-align:center">
${
  brand
    ? `<p class="strong" style="margin:0;font-size:20px;line-height:28px;font-weight:600;color:#0a0a0a">${escapeHtml(brand.name)}</p>`
    : `<picture><source srcset="${origin}/email/logo-dunkel.png" media="(prefers-color-scheme:dark)"><img class="strong" src="${origin}/email/logo-hell.png" width="72" height="72" alt="Ovateo" style="display:block;margin:0 auto;border:0;font-size:20px;font-weight:600;color:#0a0a0a"></picture>`
}
<h1 class="title strong" style="margin:56px 0 0;font-size:44px;line-height:1.15;font-weight:500;letter-spacing:-.025em;color:#0a0a0a">${escapeHtml(t.subject)}</h1>
<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;margin:0 auto"><tr><td align="center" style="padding:28px 0 0;font-family:${FONT}">
<p class="muted" style="${muted}">${before}<span class="strong" style="color:#0a0a0a">${strong}</span>${after}</p>
</td></tr></table>
${
  !t.body?.html
    ? ''
    : `<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;margin:0 auto"><tr><td style="padding:40px 0 0;font-family:${FONT}">
${t.body.html}
</td></tr></table>`
}
<p style="margin:40px 0"><a class="button" href="${escapeHtml(url)}" style="display:inline-block;padding:16px 32px;background:#0a0a0a;color:#fff;border-radius:14px;font-size:18px;line-height:24px;font-weight:600;text-decoration:none">${escapeHtml(t.button)}</a></p>
<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="max-width:440px;margin:0 auto"><tr><td align="center" style="font-family:${FONT}">
<p class="muted" style="${muted}">${escapeHtml(t.note)}${t.leave ? `<br><a class="muted" href="${escapeHtml(t.leave.url)}" style="color:#666;text-decoration:underline">${escapeHtml(t.leave.label)}</a>` : ''}</p>
<p class="muted" style="${muted};padding-top:88px">${brand ? escapeHtml(brand.name) : 'Ovateo'}<br><a class="muted" href="${escapeHtml(brand?.url ?? origin)}" style="color:#666;text-decoration:none">${escapeHtml(brand ? new URL(brand.url).host : host)}</a></p>
</td></tr></table>
</td></tr></table>
</body>
</html>`,
  };
}

export const GUEST_LINK_HOURS = 24;

/** Link auf eine Seite, die eine Anmeldung braucht. Gäste ohne bestätigte Adresse meldet er gleich an (AN-8). */
export async function memberLink(
  { db, webOrigin }: EmailDeps,
  user: { email: string | null; email_verified_at: Date | null },
  path: string,
) {
  const guest = user.email_verified_at === null;
  // Wer schon angemeldet ist, kommt von der Anmeldeseite gleich weiter.
  const url = new URL(guest ? '/anmelden/link' : '/anmelden', webOrigin);
  url.searchParams.set('weiter', path);
  if (guest) {
    const token = createToken();
    await db.login_tokens.create({
      data: {
        email: user.email!,
        token_hash: hashToken(token),
        purpose: 'guest_access',
        redirect_path: path,
        expires_at: new Date(Date.now() + GUEST_LINK_HOURS * 3600_000),
      },
    });
    url.hash = token;
  }
  return { url: url.href, guest };
}

/** An Adressen mit Rückläufern oder Beschwerden geht nichts mehr, sonst leidet die Zustellung für alle. */
export const isSuppressed = async (db: Db, email: string, reasons = ['bounce', 'complaint']) =>
  (await db.email_suppressions.count({ where: { email, reason: { in: reasons } } })) > 0;

/** Ob jemand diese Art E-Mail will (F-6). Die Einstellung für den Creator geht der Vorgabe für alle vor. */
export async function wantsEmail(
  db: Db,
  { user_id, creator_id, kind }: { user_id: string; creator_id: string; kind: string },
) {
  const prefs = await db.notification_prefs.findMany({
    where: { user_id, kind, OR: [{ creator_id }, { creator_id: null }] },
  });
  return (prefs.find((p) => p.creator_id) ?? prefs[0])?.email_enabled ?? true;
}

/** Verschickt die Nachricht und hält den Stand fest. Ein Fehler geht an die Warteschlange zurück. */
export async function deliver(
  { db, sendMail }: EmailDeps,
  mail: Mail,
  record: {
    kind: string;
    user_id?: string | null;
    creator_id?: string;
    post_id?: string;
    unsubscribe_token_hash?: Uint8Array<ArrayBuffer>;
  },
) {
  const message = await db.email_messages.create({ data: { ...record, to_email: mail.to } });
  try {
    const provider_message_id = await sendMail(mail);
    // Ein schneller Webhook kann die Zeile schon vor der Versandbestätigung aktualisieren.
    await db.$transaction([
      db.email_messages.update({
        where: { id: message.id },
        data: { sent_at: new Date(), provider_message_id },
      }),
      db.email_messages.updateMany({
        where: { id: message.id, status: 'queued' },
        data: { status: 'sent' },
      }),
    ]);
    return message.id;
  } catch (err) {
    await db.email_messages.updateMany({
      where: { id: message.id, status: 'queued' },
      data: { status: 'failed' },
    });
    throw err;
  }
}
