import type { creators, DbLike } from '@aera/db';
import { features, paidOffersVisible } from './creators';
import { guardianStatus } from './onboarding';

export type ChecklistKey =
  | 'guardian_consent'
  | 'second_factor'
  | 'first_post'
  | 'tiers_ready'
  | 'payout_account'
  | 'link_channel'
  | 'publish_page';

/** Schema `PublishState` aus openapi.yaml: was vor dem Veröffentlichen fehlt (MB-5, MB-8). */
export async function publishState(db: DbLike, creator: creators) {
  const user_id = creator.owner_user_id;
  const owner = await db.users.findUniqueOrThrow({ where: { id: user_id }, select: { birth_date: true } });
  // Nacheinander, weil eine Transaktion nur eine Abfrage auf einmal führt.
  const on = await features(db, creator.id);
  const guardian = await guardianStatus(db, creator.id, owner.birth_date);
  const passkeys = await db.passkeys.count({ where: { user_id } });
  const totp = await db.mfa_factors.count({
    where: { user_id, kind: 'totp', confirmed_at: { not: null } },
  });
  const tiers = await db.tiers.findMany({
    where: { creator_id: creator.id, status: { not: 'archived' } },
    select: { status: true },
  });
  const posts = await db.posts.count({
    where: { creator_id: creator.id, status: 'published', deleted_at: null },
  });
  const paid = await paidOffersVisible(db, creator.id);
  const online = creator.status === 'published';
  const checklist: { key: ChecklistKey; done: boolean; required: boolean; target_path: string }[] = [];
  const add = (key: ChecklistKey, done: boolean, required = true, target_path = `/seite?aufgabe=${key}`) =>
    checklist.push({ key, done, required, target_path });

  if (guardian !== 'not_required') add('guardian_consent', guardian === 'granted');
  add('second_factor', passkeys + totp > 0, true, '/konto/sicherheit');
  if (on.has('posts')) add('first_post', posts > 0);
  // Ohne angelegte Stufe hält die Mitgliedschaft das Veröffentlichen nicht auf.
  if (on.has('memberships')) {
    add('tiers_ready', tiers.length > 0 && tiers.every((t) => t.status === 'published'), tiers.length > 0);
  }
  // Ohne Auszahlung geht die Seite online, bezahlte Angebote bleiben bis dahin verborgen (ON-10).
  const single = await db.post_access_rules.count({
    where: { creator_id: creator.id, kind: 'purchase', posts: { deleted_at: null } },
  });
  if (single || ['memberships', 'shop', 'tips'].some((key) => on.has(key)))
    add('payout_account', paid, false);
  // Freiwillig (MB-10): Ohne Kanal funktionieren Stream-Alerts trotzdem.
  if (on.has('stream_tools')) {
    const channels = await db.integration_accounts.count({
      where: { creator_id: creator.id, status: 'active' },
    });
    add('link_channel', channels > 0, false, '/studio/kanaele');
  }
  add('publish_page', online);

  const missing = checklist
    .filter((i) => i.required && !i.done && i.key !== 'publish_page')
    .map((i) => i.key);
  return {
    missing,
    view: {
      status: creator.status,
      can_publish: creator.status === 'draft' && missing.length === 0,
      checklist,
      paid_offers_visible: paid,
    },
  };
}
