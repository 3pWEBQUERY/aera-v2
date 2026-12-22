import type { DbLike } from '@aera/db';

/** Der eindeutige Index rechnet mit coalesce(), darum geht das nicht über `upsert`. */
export const setNotification = (
  db: DbLike,
  p: { user_id: string; creator_id: string; kind: string; email_enabled: boolean },
) => db.$executeRaw`
  insert into notification_prefs (user_id, creator_id, kind, email_enabled)
  values (${p.user_id}::uuid, ${p.creator_id}::uuid, ${p.kind}, ${p.email_enabled})
  on conflict (user_id, kind, coalesce(creator_id, '00000000-0000-0000-0000-000000000000'))
  do update set email_enabled = excluded.email_enabled, updated_at = now()`;
