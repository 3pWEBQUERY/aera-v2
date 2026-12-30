import { storedLocale, type PageLocale } from '@aera/core/translation';
import { EXPORT_DAYS } from '@aera/core/exports';
import { rowJob } from '@aera/core/queues';
import type { Storage } from '@aera/core/storage';
import { Prisma, type Db } from '@aera/db';
import { mailTexts } from './mail-texts';
import { deliver, renderEmail, type EmailDeps, type EmailText } from './email';

const texts: Record<PageLocale, EmailText> = mailTexts(
  {
    subject: 'Deine Daten sind bereit',
    intro: ['Die Datei mit deinen Daten liegt ', `${EXPORT_DAYS} Tage`, ' in deinem Konto bereit.'],
    button: 'Zum Herunterladen',
    note: 'Du hast das nicht angefordert? Melde im Konto unter «Angemeldete Geräte» fremde Geräte ab.',
  },
  (tr) => ({
    subject: tr('Your data is ready'),
    intro: [tr('The file with your data is in your account for '), tr('{0} days', EXPORT_DAYS), '.'],
    button: tr('Go to download'),
    note: tr('Didn’t request this? Sign out unknown devices under “Signed-in devices” in your account.'),
  }),
);

/** Was über eine Person gespeichert ist, je Bereich eine Liste. Ohne Prüfsummen, Schlüssel und Angaben über andere. */
const parts = (id: string): Record<string, Prisma.Sql> => {
  const user = Prisma.sql`${id}::uuid`;
  return {
    konto: Prisma.sql`select id, email, email_verified_at, display_name,
        (select file_name from media_assets where id = users.avatar_media_id) as profilbild, birth_date, locale, color_mode, time_zone, country, created_at
      from users where id = ${user}`,
    heftvorschauen: Prisma.sql`select book_id,episode,created_at from fm_previews where user_id=${user}`,
    heftmeldungen: Prisma.sql`select book_id,kind,created_at,read_at from fm_notices where user_id=${user}`,
    sammelkarten: Prisma.sql`select book_id,club,season,player,lineage,collected_at from fm_stickers where user_id=${user}`,
    vereinshefte: Prisma.sql`select book_id,episode,saved,topics,favorite from fm_readers where user_id=${user}`,
    mein_heft: Prisma.sql`select content,updated_at from fm_private where user_id=${user}`,
    vereinsbeitraege: Prisma.sql`select kind,body,created_at,state from fm_entries where user_id=${user}`,
    patenschaften: Prisma.sql`select player,status,created_at,until_at from fm_seats where user_id=${user}`,
    anmeldungen: Prisma.sql`select host(ip) as ip, user_agent, created_at, last_seen_at, revoked_at from sessions where user_id = ${user}`,
    passkeys: Prisma.sql`select label, created_at, last_used_at from passkeys where user_id = ${user}`,
    verknuepfte_anbieter: Prisma.sql`select provider, subject as kennung, created_at from oauth_accounts where user_id = ${user}`,
    einwilligungen: Prisma.sql`select analytics, policy_version, created_at from privacy_consents where user_id = ${user}`,
    startbegleitung: Prisma.sql`select p.live, p.applied_at, p.enrolled_at, p.next_contact_on, p.payout_received_on, p.stopped_at
      from creator_pilot p join creators c on c.id=p.creator_id where c.owner_user_id=${user}`,
    astra: Prisma.sql`select prompt, source, answer, state, steps, completed, created_at, updated_at
      from astra_turns where owner_id = ${user} order by id`,
    eigene_seite: Prisma.sql`select handle, name, bio, status, created_at, published_at from creators where owner_user_id = ${user}`,
    tarife: Prisma.sql`select p.plan_code as plan, p.status, p.started_at, p.current_period_end, p.cancel_at_period_end, p.ended_at
      from creator_plans p join creators c on c.id = p.creator_id where c.owner_user_id = ${user}`,
    gefolgt: Prisma.sql`select c.name as creator, c.handle, f.source, f.email_opt_in_at, f.created_at, f.unfollowed_at
      from follows f join creators c on c.id = f.creator_id where f.user_id = ${user}`,
    verknuepfte_kanaele: Prisma.sql`select a.platform, a.title as kanal, a.login, a.status, a.created_at
      from integration_accounts a join creators c on c.id = a.creator_id where c.owner_user_id = ${user}`,
    discord: Prisma.sql`select name, discord_user_id as kennung, created_at from discord_accounts where user_id = ${user}`,
    discord_server: Prisma.sql`select c.name as creator, s.name as server, m.created_at
      from discord_members m join discord_servers s on s.creator_id = m.creator_id join creators c on c.id = m.creator_id where m.user_id = ${user}`,
    fan_pass: Prisma.sql`select p.episode_id,p.done,p.servings,p.planned_on,p.note,p.completed_at,p.updated_at
      from episode_progress p where p.user_id = ${user}`,
    sponsoringplan: Prisma.sql`select plan,updated_at from sponsor_plans where user_id=${user} and plan is not null`,
    kampagnentermine: Prisma.sql`select m.proposal_id,m.day,m.title,m.done from sponsor_milestones m
      join brand_proposals p on p.id=m.proposal_id join creators c on c.id=p.creator_id
      join brand_campaigns b on b.id=p.campaign_id
      where (m.creator_side and c.owner_user_id=${user}) or (not m.creator_side and b.user_id=${user})`,
    kampagnenbuchungen: Prisma.sql`select b.proposal_id,b.period,b.request_id from sponsor_bookings b
      join requests r on r.id=b.request_id where r.user_id=${user}`,
    markenkampagnen: Prisma.sql`select id,brand,title,field,brief,deliverables,rights,currency,budget,deadline,state,created_at,updated_at from brand_campaigns where user_id=${user}`,
    bewerbungen: Prisma.sql`select p.id,p.campaign_id,p.pitch,p.package_title,p.amount,b.currency,p.state,p.created_at,p.updated_at
      from brand_proposals p join creators c on c.id=p.creator_id join brand_campaigns b on b.id=p.campaign_id where c.owner_user_id=${user}`,
    folgenpartnerschaften: Prisma.sql`select e.episode_id,b.id as campaign_id,b.brand,e.proposed_at,e.approved_at
      from episode_partners e join brand_proposals p on p.id=e.proposal_id join creators c on c.id=p.creator_id
      join brand_campaigns b on b.id=p.campaign_id where c.owner_user_id=${user} or b.user_id=${user}`,
    kooperationsnachrichten: Prisma.sql`select n.proposal_id,n.body,n.created_at from brand_notes n join brand_proposals p on n.proposal_id=p.id
      join brand_campaigns b on p.campaign_id=b.id join creators c on p.creator_id=c.id
      where (n.from_brand and b.user_id=${user}) or (not n.from_brand and c.owner_user_id=${user})`,
    kampagnenmeldungen: Prisma.sql`select campaign_id,reason,created_at from brand_reports where user_id=${user}`,
    erweiterungen: Prisma.sql`select a.name, a.scopes, a.created_at, a.last_used_at
      from creator_apps a join creators c on a.creator_id=c.id where c.owner_user_id = ${user}`,
    benachrichtigungen: Prisma.sql`select c.name as creator, n.kind, n.email_enabled, n.push_enabled, n.updated_at
      from notification_prefs n left join creators c on c.id = n.creator_id where n.user_id = ${user}`,
    mitteilungen_auf_geraeten: Prisma.sql`select split_part(p.endpoint, '/', 3) as dienst, s.user_agent, p.created_at
      from push_subscriptions p join sessions s on s.id = p.session_id where p.user_id = ${user}`,
    zugang: Prisma.sql`select c.name as creator, e.resource_type, coalesce(t.name, p.title, d.name, k.name) as title, e.source_type, e.starts_at, e.ends_at, e.revoked_at
      from entitlements e join creators c on c.id = e.creator_id
      left join tiers t on e.resource_type = 'tier' and t.id = e.resource_id
      left join posts p on e.resource_type = 'post' and p.id = e.resource_id
      left join products d on e.resource_type = 'product' and d.id = e.resource_id
      left join courses k on e.resource_type = 'course' and k.id = e.resource_id
      where e.user_id = ${user}`,
    mitgliedschaften: Prisma.sql`select c.name as creator, t.name as tier, s.status, s.currency, s.created_at, s.current_period_end, s.canceled_at, s.ended_at
      from subscriptions s join creators c on c.id = s.creator_id join tiers t on t.id = s.tier_id where s.user_id = ${user}`,
    kuendigungsgruende: Prisma.sql`select c.name as creator, f.reason, f.comment, f.offered, f.accepted, f.created_at
      from cancellation_feedback f join subscriptions s on s.id = f.subscription_id join creators c on c.id = s.creator_id where s.user_id = ${user}`,
    rabatte: Prisma.sql`select c.name as creator, o.kind, o.percent_off / 100.0 as percent, o.duration_months, o.redeemed_at, o.ended_at
      from offers o join creators c on c.id = o.creator_id where o.user_id = ${user} and o.redeemed_at is not null`,
    treue_belohnungen: Prisma.sql`select c.name as creator, r.months, r.reward, coalesce(r.badge, p.title, d.name) as title, g.granted_at
      from loyalty_grants g join loyalty_rules r on r.id = g.rule_id join creators c on c.id = g.creator_id
      left join posts p on p.id = r.post_id left join products d on d.id = r.product_id where g.user_id = ${user}`,
    lieferungen: Prisma.sql`select s.order_id,s.status,s.tracking,s.tracking_url,s.return_note,
      s.details->'address' as anschrift, s.details->'billing' as rechnungsadresse, s.details->'note' as nachricht,
      (select jsonb_agg(l->'answers') from jsonb_array_elements(s.details->'lines') l) as personalisierung
      from shipments s join orders o on o.id=s.order_id where o.user_id=${user}`,
    monatspakete: Prisma.sql`select product_id,destination,next_at from shop_boxes where user_id=${user} and destination is not null`,
    produktbenachrichtigungen: Prisma.sql`select product_id,variant from shop_watches where user_id=${user}`,
    bestellungen: Prisma.sql`select o.id, c.name as creator, o.status, o.currency, o.total_minor, o.created_at, o.paid_at,
        (select jsonb_agg(jsonb_build_object('kind', i.kind, 'title', coalesce(p.title, d.name, k.name, b.name), 'amount_minor', i.amount_minor, 'tip_message', i.tip_message))
          from order_items i left join posts p on p.id = i.post_id left join products d on d.id = i.product_id
            left join courses k on k.id = i.course_id left join bundles b on b.id = i.bundle_id where i.order_id = o.id) as items
      from orders o join creators c on c.id = o.creator_id where o.user_id = ${user}`,
    geschenke: Prisma.sql`select c.name as creator, coalesce(t.name, b.title) as geschenk, g.months, g.sender_name, g.recipient_email, g.message, g.created_at, g.redeemed_at,
        g.redeemed_by = ${user} as selbst_eingeloest
      from gifts g join creators c on c.id = g.creator_id left join tiers t on t.id = g.tier_id left join posts b on b.id = g.post_id
      join order_items i on i.id = g.order_item_id join orders o on o.id = i.order_id
      where o.status not in ('pending', 'failed', 'expired') and (o.user_id = ${user} or g.redeemed_by = ${user})`,
    zahlungen: Prisma.sql`select c.name as creator, p.status, p.method, p.currency, p.gross_minor, p.tax_minor, p.receipt_number, p.created_at, p.paid_at
      from payments p join creators c on c.id = p.creator_id where p.user_id = ${user}`,
    zahlungsarten: Prisma.sql`select type, wallet, brand, last4, exp_month, exp_year, created_at, revoked_at from payment_methods where user_id = ${user}`,
    kommentare: Prisma.sql`select c.name as creator, p.title as post, m.body,
        (select jsonb_agg(a.file_name order by t.position) from comment_media t join media_assets a on a.id = t.media_id
          where t.comment_id = m.id) as dateien, m.created_at, m.deleted_at
      from comments m join posts p on p.id = m.post_id join creators c on c.id = m.creator_id where m.user_id = ${user}`,
    reaktionen: Prisma.sql`select c.name as creator, r.emoji, r.post_id, r.comment_id, r.message_id, r.created_at
      from reactions r join creators c on c.id = r.creator_id where r.user_id = ${user}`,
    abstimmungen: Prisma.sql`select p.title as post, o.label as answer, v.created_at
      from poll_votes v join posts p on p.id = v.post_id join poll_options o on o.id = v.option_id where v.user_id = ${user}`,
    forum_themen: Prisma.sql`select c.name as creator, f.name as forum, t.type, t.title, t.search_text as text, t.link_url, t.status, t.status_reason, t.created_at, t.edited_at, t.deleted_at
      from forum_threads t join forums f on f.id = t.forum_id join creators c on c.id = t.creator_id where t.user_id = ${user}`,
    forum_antworten: Prisma.sql`select c.name as creator, t.title as thread, m.search_text as text, m.status, m.status_reason, m.created_at, m.edited_at, m.deleted_at
      from forum_comments m join forum_threads t on t.id = m.thread_id join creators c on c.id = m.creator_id where m.user_id = ${user}`,
    forum_wiki: Prisma.sql`select c.name as creator, f.name as forum, w.revision, w.blocks, w.created_at
      from forum_wiki_revisions w join forums f on f.id = w.forum_id join creators c on c.id = f.creator_id where w.user_id = ${user}`,
    forum_wertungen: Prisma.sql`select c.name as creator, v.thread_id, v.comment_id, v.value, v.created_at
      from forum_votes v join creators c on c.id = v.creator_id where v.user_id = ${user}`,
    forum_abstimmungen: Prisma.sql`select t.title as thread, o.label as answer, v.created_at
      from forum_poll_votes v join forum_threads t on t.id = v.thread_id join forum_poll_options o on o.id = v.option_id where v.user_id = ${user}`,
    forum_mitglied: Prisma.sql`select c.name as creator, f.name as forum, m.reputation, l.label as flair, m.created_at
      from forum_members m join forums f on f.id = m.forum_id join creators c on c.id = m.creator_id left join forum_flairs l on l.id = m.flair_id where m.user_id = ${user}`,
    forum_gemerkt: Prisma.sql`select c.name as creator, t.title as thread, s.saved_at, s.followed_at
      from forum_thread_follows s join forum_threads t on t.id = s.thread_id join creators c on c.id = s.creator_id where s.user_id = ${user}`,
    chat_reaktionen: Prisma.sql`select c.name as creator, r.emoji, r.created_at
      from forum_reactions r join forum_comments m on m.id = r.comment_id join creators c on c.id = m.creator_id where r.user_id = ${user}`,
    chat_gelesen: Prisma.sql`select c.name as creator, f.name as kanal, r.read_at
      from chat_reads r join forums f on f.id = r.forum_id join creators c on c.id = f.creator_id where r.user_id = ${user}`,
    community_moderation: Prisma.sql`select c.name as creator, m.created_at from forum_moderators m join creators c on c.id = m.creator_id where m.user_id = ${user}`,
    community_sperren: Prisma.sql`select c.name as creator, b.kind, b.reason, b.created_at, b.ends_at, b.lifted_at
      from community_bans b join creators c on c.id = b.creator_id where b.user_id = ${user}`,
    community_mitteilungen: Prisma.sql`select c.name as creator, n.kind, n.created_at, n.read_at
      from community_notices n join creators c on c.id = n.creator_id where n.user_id = ${user}`,
    community_meldungen: Prisma.sql`select c.name as creator, r.reason, r.created_at, r.resolved_at
      from community_reports r join creators c on c.id = r.creator_id where r.user_id = ${user}`,
    gehoert: Prisma.sql`select a.file_name, g.position_ms, g.completed_at, g.updated_at
      from content_progress g join media_assets a on a.id = g.media_id where g.user_id = ${user}`,
    lektionen: Prisma.sql`select c.name as creator, k.name as kurs, l.title as lektion, g.opened_at, g.completed_at, g.quiz_score, g.quiz_attempts
      from lesson_progress g join lessons l on l.id = g.lesson_id join courses k on k.id = g.course_id join creators c on c.id = g.creator_id
      where g.user_id = ${user}`,
    zertifikate: Prisma.sql`select z.number, z.holder_name, z.course_name as kurs, z.creator_name as creator, z.issued_at
      from certificates z where z.user_id = ${user}`,
    besuche_als_mitglied: Prisma.sql`select c.name as creator, a.day from member_activity a join creators c on c.id = a.creator_id
      where a.user_id = ${user}`,
    leseliste: Prisma.sql`select c.name as creator, p.title as post, r.created_at
      from reading_list_items r join posts p on p.id = r.post_id join creators c on c.id = p.creator_id where r.user_id = ${user}`,
    podcasts: Prisma.sql`select c.name as creator, f.created_at, f.last_opened_at
      from podcast_feeds f join creators c on c.id = f.creator_id where f.user_id = ${user}`,
    downloads_mit_wasserzeichen: Prisma.sql`select c.name as creator, a.file_name, d.code, d.created_at
      from download_marks d join creators c on c.id = d.creator_id join media_assets a on a.id = d.media_id where d.user_id = ${user}`,
    gruppennachrichten: Prisma.sql`select g.name as gruppe, p.body,p.seal as verschluesselt,p.created_at,p.edited_at
      from inbox_posts p join inbox_groups g on p.group_id=g.id where p.author_id=${user} and not p.deleted`,
    nachrichten: Prisma.sql`select c.name as creator, m.from_creator, m.body, m.seal as verschluesselt, m.file_seal as dateien_verschluesselt, m.created_at,
        (select jsonb_agg(a.file_name order by t.position) from message_attachments t join media_assets a on a.id = t.media_id
          where t.message_id = m.id and a.uploaded_by = ${user}) as attachments
      from messages m join conversations v on v.id = m.conversation_id join creators c on c.id = v.creator_id
      where v.user_id = ${user} and m.deleted_at is null and m.status = 'sent'`,
    wunsch_anfragen: Prisma.sql`select c.name as creator, r.title, r.answers, r.status, r.note, r.due_at, r.created_at, r.closed_at
      from requests r join creators c on c.id = r.creator_id where r.user_id = ${user} and r.status <> 'awaiting_payment'`,
    calls: Prisma.sql`select c.name as creator, b.title, b.topic, b.starts_at, b.ends_at, b.status, b.note, b.canceled_by, b.fan_joined_at, b.created_at
      from bookings b join creators c on c.id = b.creator_id where b.user_id = ${user} and b.status <> 'awaiting_payment'`,
    gruppen_sessions: Prisma.sql`select c.name as creator, s.title, s.starts_at, s.ends_at, t.status, t.canceled_by, t.joined_at, t.removed_at, t.created_at
      from group_seats t join group_sessions s on s.id = t.session_id join creators c on c.id = t.creator_id
      where t.user_id = ${user} and t.status <> 'awaiting_payment'`,
    rundnachrichten: Prisma.sql`select b.body, b.currency, b.amount_minor, b.status, b.send_at, b.sent_at, b.created_at
      from broadcasts b where b.created_by = ${user}`,
    einladungen: Prisma.sql`select c.name as creator, m.email, m.name, m.member_since, m.invited_at, m.opened_at, m.unsubscribed_at
      from import_members m join creators c on c.id = m.creator_id join users u on u.email = m.email where u.id = ${user}`,
    kontaktanfragen: Prisma.sql`select c.name as creator, r.form_title, r.name, r.email, r.phone, r.message, r.answers, r.created_at
      from link_requests r join creators c on c.id = r.creator_id join users u on u.email = r.email where u.id = ${user}`,
    termine: Prisma.sql`select c.name as creator, b.title, b.place, b.name, b.email, b.message, b.starts_at, b.ends_at, b.created_at, b.canceled_at, b.canceled_by
      from link_bookings b join creators c on c.id = b.creator_id join users u on u.email = b.email where u.id = ${user}`,
    teams: Prisma.sql`select c.name as creator, m.email, m.roles, m.invited_at, m.accepted_at
      from creator_members m join creators c on c.id = m.creator_id
      where m.user_id = ${user} or m.email = (select email from users where id = ${user})`,
    eigenes_team: Prisma.sql`select m.email, m.roles, m.invited_at, m.accepted_at
      from creator_members m join creators c on c.id = m.creator_id where c.owner_user_id = ${user}`,
    empfehlungen: Prisma.sql`select c.name as creator, l.code, l.created_at,
        (select count(*) from fan_referral_rewards r where r.link_id = l.id and r.status = 'granted') as rewards
      from fan_referral_links l join creators c on c.id = l.creator_id where l.user_id = ${user}`,
    guthaben: Prisma.sql`select c.name as creator, g.currency, g.amount_minor, g.reason, g.created_at
      from credits g join creators c on c.id = g.creator_id where g.user_id = ${user}`,
    wartelisten: Prisma.sql`select c.name as creator, p.title, w.email, w.confirmed_at, w.notified_at, w.created_at
      from waitlist_entries w join campaign_pages p on p.id = w.campaign_page_id join creators c on c.id = w.creator_id
      join users u on u.id = ${user} where w.user_id = u.id or w.email = u.email`,
    emails: Prisma.sql`select to_email, kind, status, created_at, sent_at from email_messages where user_id = ${user}`,
    meldungen: Prisma.sql`select target_type, category, description, copyright_claim, status, created_at from reports where reporter_user_id = ${user}`,
  };
};

/** Legt den Datenexport einer Person als JSON in den Bucket (F-7) und meldet ihn per E-Mail. */
export async function exportPersonalData(deps: EmailDeps & { storage: Storage; db: Db }, data: unknown) {
  const { db, storage, webOrigin } = deps;
  const { id } = rowJob.parse(data);
  const job = await db.export_jobs.findUnique({ where: { id }, include: { users: true } });
  if (job?.kind !== 'personal_data' || !['queued', 'running'].includes(job.status)) return 'obsolete';
  const { users: user } = job;
  if (user.status !== 'active' || !user.email) return 'obsolete';
  await db.export_jobs.update({ where: { id }, data: { status: 'running' } });

  const content: Record<string, unknown> = { erstellt_am: new Date() };
  for (const [name, query] of Object.entries(parts(user.id))) {
    // jsonb ergibt überall dieselbe Schreibweise für Zeiten und ganze Zahlen.
    const [row] = await db.$queryRaw<{ items: unknown }[]>`
      select coalesce(jsonb_agg(to_jsonb(x)), '[]') as items from (${query}) x`;
    content[name] = row!.items;
  }
  const storage_key = `exports/${id}.json`;
  await storage.put(storage_key, Buffer.from(JSON.stringify(content, null, 2)), 'application/json');
  await db.export_jobs.update({
    where: { id },
    data: {
      status: 'ready',
      storage_key,
      expires_at: new Date(Date.now() + EXPORT_DAYS * 24 * 3600 * 1000),
    },
  });
  const locale = storedLocale(user.locale);
  // Die Datei steht im Konto. Geht nur die E-Mail schief, soll der Auftrag nicht von vorn beginnen.
  await deliver(
    deps,
    { to: user.email, ...renderEmail(locale, `${webOrigin}/konto/datenschutz`, texts[locale]) },
    { kind: 'export_ready', user_id: user.id },
  ).catch(() => {});
  return 'ready';
}
