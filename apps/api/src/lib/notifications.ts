import { Prisma, type DbLike } from '@aera/db';

/** Ändert, was mitkommt. Der eindeutige Index rechnet mit coalesce(), darum geht das nicht über `upsert`. */
export const setNotification = (
  db: DbLike,
  p: { user_id: string; creator_id: string; kind: string; email_enabled?: boolean; push_enabled?: boolean },
) => {
  const email = p.email_enabled ?? null;
  const push = p.push_enabled ?? null;
  return db.$executeRaw(Prisma.sql`
    insert into notification_prefs as n (user_id, creator_id, kind, email_enabled, push_enabled)
    values (${p.user_id}::uuid, ${p.creator_id}::uuid, ${p.kind},
      coalesce(${email}::boolean, true), coalesce(${push}::boolean, true))
    on conflict (user_id, kind, coalesce(creator_id, '00000000-0000-0000-0000-000000000000'))
    do update set email_enabled = coalesce(${email}::boolean, n.email_enabled),
      push_enabled = coalesce(${push}::boolean, n.push_enabled), updated_at = now()`);
};
