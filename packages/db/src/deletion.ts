import { allVideoKeys } from '@aera/core/video';
import { unlinkDiscord } from './discord';
import { Prisma, type Db, type DbLike } from './index';
import { updateMembership } from './memberships';
import { endSplitsOfClosing, leaveBundles } from './splits';

/** Offene Geldgeschäfte der eigenen Seite `c`. Erst danach darf das Konto weg, sonst fehlt der Empfänger. */
// Only the paid, time-limited football obligations delay closure. Permanent
// products remain readable in the purchaser's private library under AN-14.
const footballUntil = Prisma.sql`
  select max(until_at) from (
    select e.ends_at as until_at from entitlements e
      join fm_rules r on r.pass_id=e.resource_id
      join fm_books b on b.id=r.book_id and b.creator_id=e.creator_id
      where e.creator_id=c.id and e.resource_type='pass' and e.revoked_at is null and e.ends_at>now()
    union all
    select s.until_at from fm_seats s join fm_rounds r on r.id=s.round_id join fm_books b on b.id=r.book_id
      where b.creator_id=c.id and s.status='active' and (s.order_id is not null or s.subscription_id is not null)
        and s.until_at>now()
  ) football_terms`;

const openMoney = Prisma.sql`
  exists (select 1 from transfers t where t.creator_id = c.id and t.status in ('scheduled', 'awaiting_delivery', 'held'))
  or exists (select 1 from payments p where p.creator_id = c.id and p.status = 'succeeded' and p.creator_net_minor is null)
  or exists (select 1 from paid_messages m where m.creator_id = c.id and m.status = 'awaiting_reply')
  or exists (select 1 from shipments s join orders o on o.id=s.order_id
             where s.creator_id=c.id and o.status in ('paid','partially_refunded')
             and s.status in ('new','making','ready','review','return_requested','return_approved'))
  or exists (select 1 from requests q where q.creator_id = c.id and q.status in ('open', 'accepted', 'delivering'))
  or exists (select 1 from bookings b where b.creator_id = c.id and b.status in ('booked', 'taken'))
  or exists (select 1 from group_seats g where g.creator_id = c.id and g.status in ('booked', 'taken'))
  or exists (select 1 from forum_paid_questions f where f.creator_id = c.id and f.status = 'open')
  or exists (select 1 from refunds r where r.creator_id = c.id and r.status = 'pending')
  or exists (select 1 from disputes d where d.creator_id = c.id and d.status in ('needs_response', 'under_review'))`;

export type DeletionBlocker = 'membership' | 'plan';

/** Eigene Mitgliedschaften und den eigenen Tarif kündigt nur, wer sie bezahlt. Sie stehen darum schon dem Antrag im Weg. */
export async function deletionBlocker(db: DbLike, userId: string): Promise<DeletionBlocker | null> {
  const [memberships, plans] = await Promise.all([
    db.subscriptions.count({
      where: {
        user_id: userId,
        status: { in: ['active', 'past_due', 'paused'] },
        cancel_at_period_end: false,
      },
    }),
    db.creator_plans.count({
      where: {
        creators: { owner_user_id: userId },
        stripe_subscription_id: { not: null },
        ended_at: null,
        cancel_at_period_end: false,
      },
    }),
  ]);
  return memberships ? 'membership' : plans ? 'plan' : null;
}

/**
 * Was am Tag der Löschung noch wartet: eine neue eigene Mitgliedschaft, ein eben noch bezahlter Tarif, Mitglieder der
 * eigenen Seite mit bezahlter Zeit oder offenes Geld. Der nächste Lauf versucht es wieder.
 */
export async function deletionWaits(db: DbLike, userId: string) {
  if (await deletionBlocker(db, userId)) return true;
  const [row] = await db.$queryRaw<{ waits: boolean }[]>`
    select exists (select 1 from creators c where c.owner_user_id = ${userId}::uuid and c.status <> 'deleted' and (
      exists (select 1 from subscriptions s where s.creator_id = c.id and s.status in ('active', 'past_due', 'paused'))
      or (${footballUntil}) is not null or ${openMoney})) as waits`;
  return row!.waits;
}

/** Bis wann die eigene Seite noch gebraucht wird: letzte bezahlte Zeit, letzte Auszahlung, letzte Antwortfrist. */
export async function pageNeededUntil(db: DbLike, userId: string) {
  const [row] = await db.$queryRaw<{ until: Date | null }[]>`
    select greatest(
      (${footballUntil}),
      (select max(s.current_period_end) from subscriptions s
        where s.creator_id = c.id and s.status in ('active', 'paused')),
      (select max(t.release_at) from transfers t where t.creator_id = c.id and t.status = 'scheduled'),
      (select max(m.reply_due_at) from paid_messages m where m.creator_id = c.id and m.status = 'awaiting_reply'),
      (select max(q.due_at) from requests q where q.creator_id = c.id and q.status in ('open', 'accepted', 'delivering')),
      (select max(b.ends_at) from bookings b where b.creator_id = c.id and b.status = 'booked'),
      (select max(s.ends_at) from group_seats g join group_sessions s on s.id = g.session_id
        where g.creator_id = c.id and g.status = 'booked'),
      (select max(f.answer_due_at) from forum_paid_questions f where f.creator_id = c.id and f.status = 'open')
    ) as "until"
    from creators c where c.owner_user_id = ${userId}::uuid and c.status <> 'deleted'`;
  return row?.until ?? null;
}

/** Will der Inhaber sein Konto löschen, verkauft seine Seite nichts mehr. */
export const isClosing = async (db: DbLike, creatorId: string) =>
  (await db.deletion_requests.count({
    where: {
      status: 'scheduled',
      users: { creators_creators_owner_user_idTousers: { id: creatorId } },
    },
  })) > 0;

/** So viele Mitgliedschaften beendet ein Durchgang. */
const BATCH = 50;

/**
 * Kündigt die Mitgliedschaften einer Seite, deren Inhaber sein Konto löscht. Bezahlte Zeit läuft zu Ende; wo keine mehr
 * ist, endet die Mitgliedschaft sofort, und den neuen Stand meldet Stripe. Löscht das Team ein Konto, gilt dasselbe für
 * die eigenen Mitgliedschaften dieser Person und ihren Tarif.
 */
export async function closeMemberships(
  db: Db,
  stripe: { endMembership(id: string): Promise<void>; cancelMembership(id: string): Promise<void> },
  report: (err: unknown, id: string) => void,
) {
  await endSplitsOfClosing(db);
  const due = await db.$queryRaw<{ id: string; stripe: string; status: string }[]>`
    select distinct s.id, s.stripe_subscription_id as stripe, s.status from subscriptions s
    join creators c on c.id = s.creator_id
    join deletion_requests d on d.status = 'scheduled'
      and (d.user_id = c.owner_user_id or (d.by_staff and d.user_id = s.user_id))
    where s.status in ('active', 'past_due', 'paused') and s.stripe_subscription_id is not null
      and (not s.cancel_at_period_end or s.status = 'past_due')
    order by s.id limit ${BATCH}`;
  for (const { id, stripe: stripeId, status } of due) {
    try {
      if (status === 'past_due') {
        await stripe.endMembership(stripeId);
        continue;
      }
      await stripe.cancelMembership(stripeId);
      await db.$transaction((tx) =>
        updateMembership(tx, id, { cancel_at_period_end: true, canceled_at: new Date() }, 'cancel_scheduled'),
      );
    } catch (err) {
      report(err, id);
    }
  }
  const plans = await db.$queryRaw<{ id: string; stripe: string }[]>`
    select p.id, p.stripe_subscription_id as stripe from creator_plans p
    join creators c on c.id = p.creator_id
    join deletion_requests d on d.user_id = c.owner_user_id and d.status = 'scheduled' and d.by_staff
    where p.stripe_subscription_id is not null and p.ended_at is null and not p.cancel_at_period_end
    limit ${BATCH}`;
  for (const { id, stripe: stripeId } of plans) {
    try {
      await stripe.cancelMembership(stripeId);
      await db.creator_plans.update({ where: { id }, data: { cancel_at_period_end: true } });
    } catch (err) {
      report(err, id);
    }
  }
}

/** Was Fans einzeln gekauft haben und behalten, auch wenn der Verkäufer sein Konto löscht (AN-14). */
const keptItems = (userId: string) => Prisma.sql`
  select distinct e.resource_type as type, e.resource_id as id from entitlements e
  join creators c on c.id = e.creator_id
  join users u on u.id = e.user_id
  where c.owner_user_id = ${userId}::uuid and e.resource_type in ('post', 'product', 'course', 'message_unlock')
    and e.revoked_at is null and (e.ends_at is null or e.ends_at > now())
    and u.id <> c.owner_user_id and u.status <> 'deleted'`;

/** Dateien dieser Beiträge, Produkte, Kurse und Nachrichten. */
const keptMedia = (userId: string) => Prisma.sql`
  with kept as (${keptItems(userId)}), used as (
    select unnest(array[m.media_id, m.cover_media_id]) as id from post_media m
      join kept on kept.type = 'post' and kept.id = m.post_id
    union select f.media_id from product_files f join kept on kept.type = 'product' and kept.id = f.product_id
    union select p.cover_media_id from products p join kept on kept.type = 'product' and kept.id = p.id
    union select l.media_id from lessons l join kept on kept.type = 'course' and kept.id = l.course_id
    union select k.cover_media_id from courses k join kept on kept.type = 'course' and kept.id = k.id
    union select a.media_id from message_attachments a join message_unlocks u on u.message_id = a.message_id
      join kept on kept.type = 'message_unlock' and kept.id = u.id)
  select id from used where id is not null`;

/** Dateien im Bucket, die mit dem Konto verschwinden: eigene Uploads samt Fassungen, ausser Verkauftem, und Exporte. */
export async function accountFiles(db: DbLike, userId: string) {
  const kept = keptMedia(userId);
  const rows = await db.$queryRaw<{ key: string }[]>`
    select m.storage_key as key from media_assets m
    where m.uploaded_by = ${userId}::uuid and m.storage_key is not null and m.id not in (${kept})
    union select v.storage_key from media_variants v join media_assets m on m.id = v.media_id
    where m.uploaded_by = ${userId}::uuid and m.id not in (${kept})
    union select c.storage_key from media_captions c join media_assets m on m.id = c.media_id
    where m.uploaded_by = ${userId}::uuid and m.id not in (${kept})
    union select e.storage_key from export_jobs e
    where e.requested_by = ${userId}::uuid and e.storage_key is not null
    union select h.storage_key from highlight_clips h join creators c on c.id = h.creator_id
    where c.owner_user_id = ${userId}::uuid and h.storage_key is not null
    union select d.storage_key from download_marks d join media_assets m on m.id = d.media_id
    where d.storage_key is not null
      and (d.user_id = ${userId}::uuid or m.uploaded_by = ${userId}::uuid and m.id not in (${kept}))`;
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

  const kept = await tx.$queryRaw<{ type: string; id: string }[]>(keptItems(userId));
  const keptIds = (type: string) => kept.filter((item) => item.type === type).map((item) => item.id);
  const keptFiles = (await tx.$queryRaw<{ id: string }[]>(keptMedia(userId))).map((file) => file.id);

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
    await tx.waitlist_entries.deleteMany({ where: { email } });
  }
  // Mitarbeit in fremden Teams, offene Einladungen dazu und das eigene Team.
  await tx.creator_members.deleteMany({
    where: {
      OR: [{ user_id }, ...(email ? [{ email }] : []), ...(creator ? [{ creator_id: creator.id }] : [])],
    },
  });
  await tx.splits.updateMany({
    where: {
      status: { in: ['invited', 'active'] },
      OR: [
        ...(email ? [{ email, recipient_id: null }] : []),
        ...(creator ? [{ creator_id: creator.id }, { recipient_id: creator.id }] : []),
      ],
    },
    data: { status: 'ended', ended_at: now },
  });
  if (creator) {
    const mine = { OR: [{ creator_id: creator.id }, { guest_id: creator.id }] };
    await tx.guest_posts.updateMany({
      where: { ...mine, status: 'invited' },
      data: { status: 'ended', ended_at: now },
    });
    // Eingereichtes gehört schon der anderen Seite und bleibt dort, nur ohne Namen.
    await tx.guest_posts.updateMany({ where: mine, data: { topic: null, note: null } });
  }
  if (email) await tx.splits.updateMany({ where: { email }, data: { email: null } });
  if (creator)
    await leaveBundles(
      tx,
      Prisma.sql`p.creator_id = ${creator.id}::uuid or p.partner_id = ${creator.id}::uuid`,
    );
  await tx.shop_boxes.deleteMany({ where: { user_id } });
  await tx.shop_watches.deleteMany({ where: { user_id } });
  // Offene Lieferungen brauchen die Adresse noch. Für erledigte bleiben nur die Buchungsdaten.
  await tx.$executeRaw`
    update shipments s set tracking=null, tracking_url=null, return_note=null, label_url=null,
      details=(s.details-'billing'-'note'-'address'-'lines')||jsonb_build_object(
        'address',jsonb_build_object('name','–','street','','zip','','city','','country',s.details#>>'{address,country}'),
        'billing',null,'note','','lines',(select jsonb_agg(l||'{"answers":[]}'::jsonb) from jsonb_array_elements(s.details->'lines') l))
    from orders o where o.id=s.order_id and o.user_id=${user_id}::uuid
     and (o.status in ('expired','failed','refunded') or s.status in ('done','returned','sent'))`;
  await tx.waitlist_entries.deleteMany({ where: { user_id } });
  await tx.$executeRaw`
    delete from offer_test_visits where id in (
      select visit_id from offer_test_checkouts
      where order_id in (select id from orders where user_id = ${user_id}::uuid)
         or subscription_id in (select id from subscriptions where user_id = ${user_id}::uuid)
    )`;
  await tx.push_subscriptions.deleteMany({ where: { user_id } });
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
  await tx.automation_runs.deleteMany({ where: { user_id } });
  await tx.member_activity.deleteMany({ where: { user_id } });
  await tx.loyalty_grants.deleteMany({ where: { user_id } });
  await tx.offers.updateMany({ where: { user_id, redeemed_at: null }, data: { token_hash: null } });
  await tx.content_progress.deleteMany({ where: { user_id } });
  await tx.lesson_progress.deleteMany({ where: { user_id } });
  await tx.certificates.deleteMany({ where: { user_id } });
  await tx.reading_list_items.deleteMany({ where: { user_id } });
  await tx.podcast_feeds.deleteMany({ where: { user_id } });
  await tx.download_marks.deleteMany({ where: { user_id } });
  await tx.notification_prefs.deleteMany({ where: { user_id } });
  await tx.privacy_consents.deleteMany({ where: { user_id } });
  await tx.email_messages.deleteMany({ where: { user_id } });
  await tx.member_notes.deleteMany({ where: { user_id } });
  await tx.export_jobs.deleteMany({ where: { requested_by: userId } });
  await tx.reactions.deleteMany({ where: { user_id } });
  await tx.poll_votes.deleteMany({ where: { user_id } });
  // Themen und Antworten bleiben ohne Inhalt stehen, bis der Cron sie entfernt.
  await tx.forum_poll_votes.deleteMany({ where: { user_id } });
  await tx.forum_thread_follows.deleteMany({ where: { user_id } });
  await tx.community_notices.deleteMany({ where: { OR: [{ user_id }, { actor_user_id: userId }] } });
  await tx.forum_reactions.deleteMany({ where: { user_id } });
  await tx.chat_reads.deleteMany({ where: { user_id } });
  await tx.forum_moderators.deleteMany({ where: { user_id } });
  // Der Worker nimmt die Rollen auf den Servern weg und löscht dann auch die Zeilen dazu.
  await unlinkDiscord(tx, user_id);
  await tx.forum_members.deleteMany({ where: { user_id } });
  await tx.community_bans.deleteMany({ where: { user_id } });
  await tx.community_reports.updateMany({ where: { user_id }, data: { reason: null } });
  await tx.community_log.updateMany({ where: { target_user_id: userId }, data: { reason: null } });
  await tx.forum_poll_options.updateMany({
    where: { forum_threads: { user_id } },
    data: { label: '' },
  });
  await tx.forum_threads.updateMany({
    where: { user_id, type: 'link' },
    data: { type: 'text', link_url: null, link_title: null, link_description: null },
  });
  // Das verborgene Thema eines Kanals trägt die Nachrichten aller und bleibt.
  await tx.forum_threads.updateMany({
    where: { user_id, type: { not: 'chat' } },
    data: {
      title: '',
      blocks: [],
      search_text: '',
      deleted_at: now,
      pinned_at: null,
    },
  });
  await tx.forum_comment_media.deleteMany({ where: { forum_comments: { user_id } } });
  await tx.forum_comments.updateMany({
    where: { user_id },
    data: { blocks: [], search_text: '', deleted_at: now },
  });
  // Der Text einer Frage, die nie bezahlt wurde.
  await tx.forum_paid_questions.updateMany({ where: { orders: { user_id } }, data: { blocks: [] } });
  const ownComments = {
    OR: [{ user_id, by_team: false }, ...(creator ? [{ creator_id: creator.id, by_team: true }] : [])],
  };
  await tx.comment_media.deleteMany({ where: { comments: ownComments } });
  // Der leere Kommentar bleibt, weil Antworten anderer auf ihn zeigen.
  await tx.comments.updateMany({
    where: ownComments,
    data: { body: '', deleted_at: now, pinned_at: null },
  });
  // Was das Team einer Seite geschrieben hat, gehört zu ihr: Es bleibt, wenn das Mitglied geht, und geht mit der Seite.
  await tx.messages.updateMany({
    where: {
      OR: [
        { sender_user_id: userId, from_creator: false },
        ...(creator ? [{ creator_id: creator.id, from_creator: true }] : []),
      ],
      NOT: { message_unlocks: { id: { in: keptIds('message_unlock') } } },
    },
    data: { body: null, seal: null, file_seal: null, key_id: null, deleted_at: now },
  });
  await tx.inbox_blobs.updateMany({ where: { messages: { deleted_at: now } }, data: { message_id: null } });
  await tx.inbox_emojis.deleteMany({ where: { user_id } });
  await tx.inbox_participants.deleteMany({ where: { user_id } });
  await tx.inbox_files.deleteMany({ where: { post: { author_id: userId, from_creator: false } } });
  await tx.inbox_emojis.deleteMany({ where: { post: { author_id: userId, from_creator: false } } });
  await tx.inbox_blobs.updateMany({
    where: { inbox_posts: { author_id: userId, from_creator: false } },
    data: { post_id: null },
  });
  await tx.inbox_keys.updateMany({ where: { user_id: userId, retired_at: null }, data: { retired_at: now } });
  await tx.inbox_posts.updateMany({
    where: { author_id: userId, from_creator: false },
    data: { body: null, seal: null, key_id: null, deleted: true, reply_seq: null },
  });
  if (creator) await tx.inbox_groups.deleteMany({ where: { creator_id: creator.id } });
  await tx.broadcasts.deleteMany({ where: { created_by: userId } });
  // Wer sein Konto löscht, wartet auf keine Lieferung mehr; Antworten und Begründung nennen oft Namen.
  await tx.requests.updateMany({ where: { user_id }, data: { answers: [], note: null } });
  await tx.bookings.updateMany({ where: { user_id }, data: { topic: null, note: null } });
  await tx.cancellation_feedback.updateMany({
    where: { subscriptions: { user_id } },
    data: { comment: null },
  });
  await tx.order_items.updateMany({
    where: { orders: { user_id }, tip_message: { not: null } },
    data: { tip_message: null },
  });
  // Ein offenes Geschenk lässt sich weiter einlösen, nur steht nicht mehr da, von wem es kam.
  await tx.gifts.updateMany({
    where: { order_items: { orders: { user_id } } },
    data: { sender_name: null, message: null, recipient_email: null },
  });
  if (email)
    await tx.gifts.updateMany({ where: { recipient_email: email }, data: { recipient_email: null } });
  // Einblendungen im Stream nennen den Fan und seine Nachricht.
  await tx.alert_events.updateMany({
    where: { payments: { user_id } },
    data: { display_name: '', message: null },
  });
  await tx.$executeRaw`
    update reports set copyright_claim = copyright_claim || '{"rights_holder": "", "signature": ""}'
    where reporter_user_id = ${userId}::uuid and copyright_claim is not null`;
  await tx.reports.updateMany({ where: { reporter_user_id: userId }, data: { reporter_email: null } });

  await tx.media_captions.deleteMany({
    where: { media_assets: { uploaded_by: userId }, media_id: { notIn: keptFiles } },
  });
  await tx.media_variants.deleteMany({
    where: { media_assets: { uploaded_by: userId }, media_id: { notIn: keptFiles } },
  });
  await tx.media_assets.updateMany({
    where: { uploaded_by: userId, id: { notIn: keptFiles } },
    data: { storage_key: null, file_name: '', alt_text: null, status: 'failed', deleted_at: now },
  });
  if (creator) {
    const posts = keptIds('post');
    await tx.post_blocks.deleteMany({ where: { creator_id: creator.id, post_id: { notIn: posts } } });
    await tx.posts.updateMany({
      where: { creator_id: creator.id, id: { notIn: posts } },
      data: { title: '', deleted_at: now },
    });
    // Gekauftes steht in keiner Liste mehr, nur noch in der Bibliothek der Käufer.
    await tx.posts.updateMany({
      where: { id: { in: posts }, status: 'published' },
      data: { status: 'archived', pinned_at: null },
    });
    await tx.products.updateMany({
      where: { creator_id: creator.id, id: { notIn: keptIds('product') } },
      data: { name: '', description: null, status: 'archived', deleted_at: now },
    });
    await tx.products.updateMany({
      where: { id: { in: keptIds('product') }, status: 'published' },
      data: { status: 'archived' },
    });
    const courses = keptIds('course');
    await tx.modules.deleteMany({ where: { creator_id: creator.id, course_id: { notIn: courses } } });
    await tx.courses.updateMany({
      where: { creator_id: creator.id, id: { notIn: courses } },
      data: { name: '', description: null, status: 'archived' },
    });
    await tx.courses.updateMany({ where: { id: { in: courses } }, data: { status: 'archived' } });
    await tx.bundles.updateMany({
      where: { creator_id: creator.id },
      data: { name: '', description: null, status: 'archived' },
    });
    await tx.passes.updateMany({ where: { creator_id: creator.id }, data: { status: 'draft' } });
    await tx.tiers.updateMany({ where: { creator_id: creator.id }, data: { status: 'archived' } });
    await tx.request_types.updateMany({
      where: { creator_id: creator.id },
      data: { status: 'archived', description: null, fields: [] },
    });
    await tx.booking_types.updateMany({
      where: { creator_id: creator.id },
      data: { status: 'archived', description: null },
    });
    await tx.shop_settings.deleteMany({ where: { creator_id: creator.id } });
    await tx.shop_boxes.deleteMany({ where: { products: { creator_id: creator.id } } });
    await tx.shop_watches.deleteMany({ where: { products: { creator_id: creator.id } } });
    await tx.booking_settings.deleteMany({ where: { creator_id: creator.id } });
    await tx.group_sessions.updateMany({
      where: { creator_id: creator.id, status: { in: ['draft', 'published'] } },
      data: { status: 'canceled', closed_at: now },
    });
    await tx.group_sessions.updateMany({
      where: { creator_id: creator.id },
      data: { description: null, note: null },
    });
    await tx.page_sections.deleteMany({ where: { creator_id: creator.id } });
    await tx.page_translations.deleteMany({ where: { creator_id: creator.id } });
    await tx.podcast_feeds.deleteMany({ where: { creator_id: creator.id } });
    await tx.pages.updateMany({
      where: { creator_id: creator.id },
      data: { seo_title: null, seo_description: null, og_image_media_id: null, settings: {} },
    });
    // Der Server stellt für die Domain sonst weiter Zertifikate aus, und niemand sonst könnte sie verbinden.
    await tx.custom_domains.deleteMany({ where: { creator_id: creator.id } });
    // Samt den E-Mail-Adressen aus der hochgeladenen Liste.
    await tx.imports.deleteMany({ where: { creator_id: creator.id } });
    await tx.forums.deleteMany({ where: { creator_id: creator.id } });
    await tx.forum_moderators.deleteMany({ where: { creator_id: creator.id } });
    await tx.community_bans.deleteMany({ where: { creator_id: creator.id } });
    await tx.community_log.deleteMany({ where: { creator_id: creator.id } });
    await tx.word_filters.deleteMany({ where: { creator_id: creator.id } });
    await tx.link_requests.deleteMany({ where: { creator_id: creator.id } });
    await tx.link_bookings.deleteMany({ where: { creator_id: creator.id } });
    await tx.waitlist_entries.deleteMany({ where: { creator_id: creator.id } });
    await tx.campaign_pages.deleteMany({ where: { creator_id: creator.id } });
    await tx.$executeRaw`delete from offer_tests where creator_id = ${creator.id}::uuid`;
    await tx.fan_referral_programs.deleteMany({ where: { creator_id: creator.id } });
    await tx.creator_recommendations.deleteMany({
      where: { OR: [{ creator_id: creator.id }, { partner_id: creator.id }] },
    });
    await tx.automations.deleteMany({ where: { creator_id: creator.id } });
    await tx.loyalty_rules.deleteMany({ where: { creator_id: creator.id } });
    await tx.win_back_steps.deleteMany({ where: { creator_id: creator.id } });
    await tx.member_activity.deleteMany({ where: { creator_id: creator.id } });
    await tx.alert_widgets.deleteMany({ where: { creator_id: creator.id } });
    await tx.highlight_runs.deleteMany({ where: { creator_id: creator.id } });
    await tx.avatar_packs.deleteMany({ where: { creator_id: creator.id } });
    await tx.funding_goals.deleteMany({ where: { creator_id: creator.id } });
    await tx.brand_proposals.deleteMany({ where: { creator_id: creator.id } });
    await tx.creator_apps.deleteMany({ where: { creator_id: creator.id } });
    await tx.creator_ecosystems.deleteMany({ where: { creator_id: creator.id } });
    await tx.creator_episodes.deleteMany({ where: { creator_id: creator.id } });
    await tx.overlay_widgets.deleteMany({ where: { creator_id: creator.id } });
    await tx.stream_message_settings.deleteMany({ where: { creator_id: creator.id } });
    await tx.alert_events.deleteMany({ where: { creator_id: creator.id, platform: { not: null } } });
    await tx.integration_accounts.deleteMany({ where: { creator_id: creator.id } });
    await tx.discord_servers.deleteMany({ where: { creator_id: creator.id } });
    await tx.guardian_consents.deleteMany({ where: { creator_id: creator.id } });
    // No new releases, shared links or stream keys after removal.
    const fm = { creator_id: creator.id };
    await tx.fm_stream.deleteMany({ where: fm });
    await tx.fm_studios.updateMany({ where: fm, data: { token_hash: null, paused: true } });
    await tx.fm_books.updateMany({
      where: fm,
      data: { archived: true, cover: null, featured: false, description: '', guest_lineup: false },
    });
    await tx.fm_snapshots.updateMany({
      where: { fm_books: fm, OR: [{ release_at: null }, { release_at: { gt: now } }] },
      data: { withdrawn_at: now, scheduled_at: null, replaces_id: null },
    });
    // Preserve the reference rows needed by historic rounds and receipts, but
    // erase unpurchased packets, private drafts and withdrawn revisions.
    await tx.$executeRaw`
      update fm_snapshots s
         set content='{}'::jsonb,editorial='{}'::jsonb,world='deleted',digest=s.id::text,
             withdrawn_at=coalesce(s.withdrawn_at,${now}),scheduled_at=null,replaces_id=null,schedule_error=null
        from fm_books b
       where b.creator_id=${creator.id}::uuid and s.book_id=b.id
         and (s.withdrawn_at is not null or not exists (
           select 1 from fm_rules r join entitlements e on e.resource_id=r.product_id and e.creator_id=b.creator_id
           join users u on u.id=e.user_id and u.status<>'deleted'
           where r.book_id=s.book_id and e.source_type='order' and e.resource_type='product' and e.revoked_at is null
             and (e.ends_at is null or e.ends_at>${now}) and e.user_id<>${userId}::uuid
             and (r.episode=0 or r.episode=s.episode) and (r.season='' or r.season=s.season)))`;
    await tx.fm_entries.updateMany({
      where: { fm_books: fm, share_hash: { not: null } },
      data: { share_hash: null },
    });
    await tx.creator_pilot.deleteMany({ where: { creator_id: creator.id } });
    await tx.astra_turns.deleteMany({ where: { creator_id: creator.id } });
    await tx.creator_websites.deleteMany({ where: { creator_id: creator.id } });
    await tx.creators.update({
      where: { id: creator.id },
      data: {
        // Die Adresse wird wieder frei.
        handle: `geloescht-${creator.id.replaceAll('-', '').slice(-24)}`,
        name: 'Gelöschte Seite',
        bio: null,
        avatar_media_id: null,
        cover_media_id: null,
        onboarding_data: {},
        review_reason: null,
        plan_checkout_session_id: null,
        plan_checkout_code: null,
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
  // Mit dem neuen Status zählen die Stimmen nicht mehr; erst danach dürfen die Zeilen weg.
  await tx.brand_reports.deleteMany({ where: { user_id } });
  await tx.$executeRaw`delete from sponsor_plans where user_id=${user_id}::uuid`;
  await tx.brand_campaigns.deleteMany({ where: { user_id } });
  await tx.episode_progress.deleteMany({ where: { user_id } });
  await tx.episode_votes.deleteMany({ where: { user_id } });
  await tx.fm_previews.deleteMany({ where: { user_id } });
  await tx.fm_entries.deleteMany({ where: { user_id } });
  await tx.fm_eligible.deleteMany({ where: { user_id } });
  await tx.fm_notices.deleteMany({ where: { user_id } });
  await tx.fm_private.deleteMany({ where: { user_id } });
  await tx.fm_seats.deleteMany({ where: { user_id } });
  await tx.fm_stickers.deleteMany({ where: { user_id } });
  await tx.fm_readers.deleteMany({ where: { user_id } });
  await tx.forum_votes.deleteMany({ where: { user_id } });
  await tx.deletion_requests.updateMany({
    where: { user_id, status: 'scheduled' },
    data: { status: 'completed', completed_at: now },
  });
}
