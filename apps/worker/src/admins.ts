import { storedLocale, type PageLocale } from '@aera/core/translation';
import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

/** Schickt allen Admins dieselbe Nachricht. Das Ergebnis zählt die verschickten. */
export async function tellAdmins(deps: EmailDeps, path: string, text: (locale: PageLocale) => EmailText) {
  const { db, webOrigin } = deps;
  const admins = await db.users.findMany({
    where: {
      status: 'active',
      email: { not: null },
      platform_roles_platform_roles_user_idTousers: { some: { role: 'admin' } },
    },
  });
  let sent = 0;
  for (const { id: user_id, email, locale: wanted } of admins) {
    if (await isSuppressed(db, email!)) continue;
    const locale = storedLocale(wanted);
    const mail = renderEmail(locale, new URL(path, webOrigin).href, text(locale));
    await deliver(deps, { to: email!, ...mail }, { kind: 'moderation', user_id });
    sent++;
  }
  return sent;
}
