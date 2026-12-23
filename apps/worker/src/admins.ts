import { deliver, isSuppressed, renderEmail, type EmailDeps, type EmailText } from './email';

/** Schickt allen Admins dieselbe Nachricht. Das Ergebnis zählt die verschickten. */
export async function tellAdmins(
  deps: EmailDeps,
  kind: string,
  path: string,
  text: (locale: 'de' | 'en') => EmailText,
) {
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
    const locale = wanted === 'en' ? 'en' : 'de';
    const mail = renderEmail(locale, new URL(path, webOrigin).href, text(locale));
    await deliver(deps, { to: email!, ...mail }, { kind, user_id });
    sent++;
  }
  return sent;
}
