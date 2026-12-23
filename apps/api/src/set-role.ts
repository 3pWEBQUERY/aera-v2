import { createDb } from '@aera/db';

/**
 * Vergibt oder entzieht eine Rolle auf der Plattform. Absichtlich nur auf dem Server und ohne Oberfläche: Wer hier
 * etwas aufrufen kann, hat ohnehin Zugriff auf die Datenbank.
 *
 *   node dist/set-role.js admin name@beispiel.ch
 *   node dist/set-role.js none name@beispiel.ch
 */
const [role = '', email = ''] = process.argv.slice(2);
if (!['admin', 'moderator', 'none'].includes(role) || !email) {
  console.error('Aufruf: set-role <admin|moderator|none> <E-Mail des Kontos>');
  process.exit(1);
}
const db = createDb(process.env.DATABASE_URL ?? '');
try {
  const user = await db.users.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (user?.status !== 'active' || !user.email_verified_at) {
    throw new Error('Dieses Konto gibt es nicht. Zuerst mit dieser Adresse auf der Seite anmelden.');
  }
  const user_id = user.id;
  await db.$transaction([
    db.platform_roles.deleteMany({ where: { user_id } }),
    ...(role === 'none' ? [] : [db.platform_roles.create({ data: { user_id, role } })]),
    db.audit_log.create({
      data: {
        actor_kind: 'system',
        action: role === 'none' ? 'role.revoke' : 'role.grant',
        target_type: 'user',
        target_id: user_id,
        details: { role },
      },
    }),
  ]);
  console.log(role === 'none' ? 'Rolle entzogen.' : `Rolle «${role}» vergeben. Zugang unter /admin.`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
