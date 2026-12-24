import { triggerAutomations } from './automations';
import type { DbLike } from './index';

/** Eine Person folgt aus eigenem Entschluss. `email_opt_in_at` bleibt, wie es war, wenn es fehlt. */
export async function followCreator(
  tx: DbLike,
  { creator_id, user_id, ...opt_in }: { creator_id: string; user_id: string; email_opt_in_at?: Date | null },
) {
  const where = { creator_id_user_id: { creator_id, user_id } };
  const known = await tx.follows.findUnique({ where });
  await tx.follows.upsert({
    where,
    create: { creator_id, user_id, ...opt_in },
    update: { unfollowed_at: null, ...opt_in },
  });
  // Wer nur seine Einstellung ändert oder zurückkommt, folgt nicht zum ersten Mal.
  if (!known)
    await triggerAutomations(tx, { creator_id, user_id, trigger: 'followed', source_key: 'follow' });
}
