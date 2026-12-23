import { allVideoKeys } from '@aera/core/video';
import type { DbLike } from './index';

/** Was einer Löschung im Weg steht: eine laufende Mitgliedschaft, der Pro-Tarif oder eine Seite, auf der schon Geld geflossen ist. */
export type DeletionBlocker = 'membership' | 'plan' | 'sales';

export async function deletionBlocker(db: DbLike, userId: string): Promise<DeletionBlocker | null> {
  const [row] = await db.$queryRaw<{ membership: boolean; plan: boolean; sales: boolean }[]>`
    select
      exists (select 1 from subscriptions s where s.user_id = ${userId}::uuid
        and s.status in ('active', 'past_due', 'paused') and not s.cancel_at_period_end) as membership,
      exists (select 1 from creator_plans p join creators c on c.id = p.creator_id
        where c.owner_user_id = ${userId}::uuid and p.stripe_subscription_id is not null
        and p.ended_at is null and not p.cancel_at_period_end) as plan,
      exists (select 1 from creators c where c.owner_user_id = ${userId}::uuid and c.status <> 'deleted' and (
        exists (select 1 from payments p where p.creator_id = c.id and p.status <> 'failed')
        or exists (select 1 from subscriptions s where s.creator_id = c.id
          and s.status in ('active', 'past_due', 'paused')))) as sales`;
  const { membership, plan, sales } = row!;
  return membership ? 'membership' : plan ? 'plan' : sales ? 'sales' : null;
}

/** Dateien im Bucket, die mit dem Konto verschwinden: eigene Uploads samt Fassungen und angeforderte Exporte. */
export async function accountFiles(db: DbLike, userId: string) {
  const rows = await db.$queryRaw<{ key: string }[]>`
    select m.storage_key as key from media_assets m
    where m.uploaded_by = ${userId}::uuid and m.storage_key is not null
    union select v.storage_key from media_variants v join media_assets m on m.id = v.media_id
    where m.uploaded_by = ${userId}::uuid
    union select c.storage_key from media_captions c join media_assets m on m.id = c.media_id
    where m.uploaded_by = ${userId}::uuid
    union select e.storage_key from export_jobs e
    where e.requested_by = ${userId}::uuid and e.storage_key is not null`;
  // Von einem Video nennt die Zeile nur die beste Fassung.
  return rows.flatMap(({ key }) => {
    const [folder, id] = key.split('/');
    return folder === 'videos' && key.endsWith('/high.mp4') ? allVideoKeys(id!) : [key];
  });
}

/**
 * Anonymisiert ein Konto (F-7). Die Zeile in `users` bleibt ohne jede Angabe zur Person stehen, weil Bestellungen,
 * Zahlungen und Buchungen auf sie zeigen und aufbewahrt werden müssen. Vorher die Dateien im Bucket löschen.
 */
export async function anonymizeAccount(tx: DbLike, userId: string, now = new Date()) {
  const user_id = userId;
  const { email } = await tx.users.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  const creator = await tx.creators.findUnique({ where: { owner_user_id: userId }, select: { id: true } });

  if (email) await tx.login_tokens.deleteMany({ where: { email } });
  // Eine Abmeldung bleibt stehen, damit der Creator die Adresse nicht nochmals anschreibt.
  await tx.import_members.deleteMany({
    where: {
      OR: [...(email ? [{ email, unsubscribed_at: null }] : []), { subscriptions: { user_id } }],
    },
  });
  if (email) {
    await tx.link_requests.deleteMany({ where: { email } });
    await tx.link_bookings.deleteMany({ where: { email } });
  }
  await tx.sessions.deleteMany({ where: { user_id } });
  await tx.oauth_accounts.deleteMany({ where: { user_id } });
  await tx.passkeys.deleteMany({ where: { user_id } });
  await tx.mfa_factors.deleteMany({ where: { user_id } });
  await tx.platform_roles.deleteMany({ where: { user_id } });
  await tx.payment_methods.deleteMany({
    where: { user_id, subscriptions: { none: {} }, creator_plans: { none: {} } },
  });
  await tx.payment_methods.updateMany({
    where: { user_id },
    data: { brand: null, last4: null, exp_month: null, exp_year: null, revoked_at: now },
  });

  await tx.follows.deleteMany({ where: { user_id } });
  await tx.content_progress.deleteMany({ where: { user_id } });
  await tx.notification_prefs.deleteMany({ where: { user_id } });
  await tx.privacy_consents.deleteMany({ where: { user_id } });
  await tx.email_messages.deleteMany({ where: { user_id } });
  await tx.member_notes.deleteMany({ where: { user_id } });
  await tx.export_jobs.deleteMany({ where: { requested_by: userId } });
  await tx.reactions.deleteMany({ where: { user_id } });
  await tx.poll_votes.deleteMany({ where: { user_id } });
  // Der leere Kommentar bleibt, weil Antworten anderer auf ihn zeigen.
  await tx.comments.updateMany({
    where: { user_id },
    data: { body: '', deleted_at: now, pinned_at: null },
  });
  await tx.messages.updateMany({
    where: { sender_user_id: userId },
    data: { body: null, deleted_at: now },
  });
  await tx.cancellation_feedback.updateMany({
    where: { subscriptions: { user_id } },
    data: { comment: null },
  });
  await tx.order_items.updateMany({
    where: { orders: { user_id }, tip_message: { not: null } },
    data: { tip_message: null },
  });
  // Einblendungen im Stream nennen den Fan und seine Nachricht.
  await tx.alert_events.updateMany({
    where: { payments: { user_id } },
    data: { display_name: '', message: null },
  });
  await tx.$executeRaw`
    update reports set copyright_claim = copyright_claim || '{"rights_holder": "", "signature": ""}'
    where reporter_user_id = ${userId}::uuid and copyright_claim is not null`;
  await tx.reports.updateMany({ where: { reporter_user_id: userId }, data: { reporter_email: null } });

  await tx.media_captions.deleteMany({ where: { media_assets: { uploaded_by: userId } } });
  await tx.media_variants.deleteMany({
    where: { media_assets: { uploaded_by: userId } },
  });
  await tx.media_assets.updateMany({
    where: { uploaded_by: userId },
    data: { storage_key: null, file_name: '', alt_text: null, status: 'failed', deleted_at: now },
  });
  if (creator) {
    await tx.post_blocks.deleteMany({ where: { creator_id: creator.id } });
    await tx.posts.updateMany({
      where: { creator_id: creator.id },
      data: { title: '', deleted_at: now },
    });
    await tx.page_sections.deleteMany({ where: { creator_id: creator.id } });
    await tx.pages.updateMany({
      where: { creator_id: creator.id },
      data: { seo_title: null, seo_description: null, og_image_media_id: null, settings: {} },
    });
    // Der Server stellt für die Domain sonst weiter Zertifikate aus, und niemand sonst könnte sie verbinden.
    await tx.custom_domains.deleteMany({ where: { creator_id: creator.id } });
    // Samt den E-Mail-Adressen aus der hochgeladenen Liste.
    await tx.imports.deleteMany({ where: { creator_id: creator.id } });
    await tx.link_requests.deleteMany({ where: { creator_id: creator.id } });
    await tx.link_bookings.deleteMany({ where: { creator_id: creator.id } });
    await tx.alert_widgets.deleteMany({ where: { creator_id: creator.id } });
    await tx.guardian_consents.deleteMany({ where: { creator_id: creator.id } });
    await tx.creators.update({
      where: { id: creator.id },
      data: {
        // Die Adresse wird wieder frei.
        handle: `geloescht-${creator.id.replaceAll('-', '').slice(-24)}`,
        name: '',
        bio: null,
        avatar_media_id: null,
        cover_media_id: null,
        onboarding_data: {},
        review_reason: null,
        status: 'deleted',
        deleted_at: now,
      },
    });
  }

  await tx.users.update({
    where: { id: userId },
    data: {
      email: null,
      email_verified_at: null,
      display_name: null,
      avatar_media_id: null,
      birth_date: null,
      age_confirmed_at: null,
      country: null,
      status: 'deleted',
      deleted_at: now,
    },
  });
  await tx.deletion_requests.updateMany({
    where: { user_id, status: 'scheduled' },
    data: { status: 'completed', completed_at: now },
  });
}
