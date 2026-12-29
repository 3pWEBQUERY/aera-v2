import { randomBytes, randomUUID } from 'node:crypto';
import { blank } from '@aera/core/episodes';
import { TEAM_ROLES, type TeamRole } from '@aera/core/team';
import { Prisma } from '@aera/db';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { creator, fan } from './fans';
import { createHarness, spec, type Harness } from './harness';

/*
 * Abnahme 15: Kein Creator sieht oder ändert Daten eines anderen. Der Test liest alle Operationen aus openapi.yaml und
 * ruft sie als fremder Creator mit den Kennungen von «Mira» auf, im Pfad, in der Abfrage und im Text. Alles, was
 * privat ist, trägt das Wort GEHEIM. Danach darf keine Antwort es enthalten und keine Zeile von Mira anders sein.
 * Kommt eine Operation mit einer neuen Kennung dazu, scheitert er, bis sie hier ein Beispiel hat.
 */

const SECRET = 'GEHEIM';
/** Beträge einer Monatsabrechnung, alle null. */
const TOTALS = [
  'gross_minor',
  'processing_fee_minor',
  'platform_fee_minor',
  'tax_minor',
  'net_minor',
  'returned_gross_minor',
  'returned_net_minor',
  'referral_minor',
  'transferred_minor',
];
let h: Harness;
beforeAll(async () => {
  h = await createHarness();
}, 60_000);
afterAll(() => h?.close());

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Schema = Record<string, any>;
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const operations = Object.entries<Schema>(spec.paths).flatMap(([path, item]) =>
  (['get', 'post', 'put', 'patch', 'delete'] as const).flatMap((method) =>
    item[method]
      ? [
          {
            method: method.toUpperCase() as Method,
            path,
            id: item[method].operationId as string,
            tag: item[method].tags?.[0] as string,
            parameters: [...(item.parameters ?? []), ...(item[method].parameters ?? [])].map(resolve),
            /** Rollen, mit denen ein Teammitglied die Operation für die Seite nutzt (ST-9). */
            team: (item[method]['x-team-roles'] ?? []) as TeamRole[],
            body: item[method].requestBody?.content?.['application/json']?.schema as Schema | undefined,
          },
        ]
      : [],
  ),
);
function resolve(schema: Schema): Schema {
  if (!schema.$ref) return schema;
  return resolve(
    (schema.$ref as string)
      .slice(2)
      .split('/')
      .reduce((at: Schema, key) => at[key], spec),
  );
}

/** Ob irgendwo darin eine Kennung aus `known` stehen kann. */
function points(given: Schema, known: Record<string, unknown>, depth = 0): boolean {
  if (depth > 6) return false;
  const schema = resolve(given);
  const parts = [...(schema.oneOf ?? []), ...(schema.anyOf ?? []), ...(schema.allOf ?? []), schema.items];
  return (
    Object.entries<Schema>(schema.properties ?? {}).some(
      ([key, value]) => key in known || points(value, known, depth + 1),
    ) || parts.some((part) => part && points(part, known, depth + 1))
  );
}

/** Kleinster gültiger Wert zu einem Schema. Kennungen und Namen in `known` gehen vor. */
function example(given: Schema, known: Record<string, unknown>, name = '', depth = 0): unknown {
  const schema = resolve(given);
  if (name in known) return schema.type === 'array' ? [known[name]] : known[name];
  if (schema.const !== undefined) return schema.const;
  if (schema.enum) return schema.enum.find((value: unknown) => value !== null);
  const choice: Schema[] | undefined = schema.oneOf ?? schema.anyOf;
  if (choice) return example(choice.find((part) => points(part, known)) ?? choice[0]!, known, name, depth);
  const merged: Schema = schema.allOf
    ? Object.assign({}, schema, ...schema.allOf.map((part: Schema) => resolve(part)))
    : schema;
  const type = Array.isArray(merged.type) ? merged.type.find((t: string) => t !== 'null') : merged.type;
  if (type === 'object' || merged.properties) {
    const all = Object.entries<Schema>(merged.properties ?? {});
    // Auch freiwillige Felder, wenn sie auf etwas von Mira zeigen können.
    const used = all.filter(
      ([key, value]) => merged.required?.includes(key) || key in known || points(value, known),
    );
    return Object.fromEntries(used.map(([key, value]) => [key, example(value, known, key, depth + 1)]));
  }
  if (type === 'array')
    return Array.from({ length: Math.max(merged.minItems ?? 0, points(merged.items, known) ? 1 : 0) }, () =>
      example(merged.items, known, name, depth + 1),
    );
  if (type === 'integer' || type === 'number') return merged.minimum ?? 1;
  if (type === 'boolean') return true;
  if (merged.format === 'uuid') return randomUUID();
  if (merged.format === 'date-time') return new Date(Date.now() + 7 * 86_400_000).toISOString();
  if (merged.format === 'date') return '2027-01-15';
  if (merged.format === 'email') return 'angreifer@example.com';
  if (merged.format === 'uri') return 'https://example.com';
  return 'x'.repeat(Math.max(merged.minLength ?? 3, 3));
}

async function seed() {
  const { db } = h;
  const c = await creator(h, 'public', { status: 'draft', title: `${SECRET} Entwurf` });
  const lea = await fan(h, `${SECRET} Lea`);
  const creator_id = c.id;
  const user_id = lea.user.id;
  await db.users.update({ where: { id: user_id }, data: { email: 'geheim-lea@example.com' } });
  const file = (kind: string, purpose: string) =>
    db.media_assets.create({
      data: {
        creator_id,
        uploaded_by: c.user.id,
        kind,
        purpose,
        status: 'ready',
        storage_key: `${SECRET}/${randomUUID()}`,
        file_name: `${SECRET}.bin`,
        mime_type: kind === 'image' ? 'image/webp' : 'video/mp4',
        size_bytes: 1,
      },
    });
  const video = await file('video', 'content');
  const list = await file('file', 'export');
  const picture = await file('image', 'public_image');
  await db.post_media.create({
    data: { creator_id, post_id: c.postId, media_id: video.id, position: 0, is_locked: true },
  });
  const caption = await db.media_captions.create({
    data: { media_id: video.id, language: 'de', label: SECRET, storage_key: `${SECRET}.vtt` },
  });
  const comment = await db.comments.create({
    data: { creator_id, post_id: c.postId, user_id, body: SECRET },
  });
  const tier = await db.tiers.create({ data: { creator_id, name: SECRET, rank: 1 } });
  const monthly = { creator_id, tier_id: tier.id, currency: 'CHF', amount_minor: 800 };
  const price = await db.prices.create({ data: { ...monthly, billing_interval: 'month' } });
  const collection = await db.collections.create({ data: { creator_id, title: SECRET, slug: 'geheim' } });
  await db.collection_posts.create({
    data: { creator_id, collection_id: collection.id, post_id: c.postId, position: 0 },
  });
  const template = await db.pricing_templates.create({
    data: { creator_id, name: SECRET, settings: { access: [{ kind: 'public' }], prices: [] } },
  });
  const promo = await db.promo_codes.create({
    data: { creator_id, code: SECRET, percent_off: 2000, applies_to: 'tier', tier_id: tier.id },
  });
  const product = await db.products.create({
    data: { creator_id, kind: 'license_key', name: SECRET, slug: 'geheim' },
  });
  await db.license_keys.create({
    data: { creator_id, product_id: product.id, key_encrypted: randomBytes(8), key_hash: randomBytes(32) },
  });
  const bundle = await db.bundles.create({ data: { creator_id, name: SECRET, slug: 'geheim' } });
  const course = await db.courses.create({
    data: {
      creator_id,
      name: SECRET,
      slug: 'geheim',
      modules: { create: { title: SECRET, position: 0 } },
    },
    include: { modules: true },
  });
  const module = course.modules[0]!;
  const lesson = await db.lessons.create({
    data: {
      creator_id,
      course_id: course.id,
      module_id: module.id,
      kind: 'video',
      title: SECRET,
      position: 0,
      media_id: video.id,
      blocks: [{ kind: 'paragraph', content: { text: SECRET } }],
    },
  });
  await db.lesson_progress.create({
    data: { creator_id, course_id: course.id, lesson_id: lesson.id, user_id },
  });
  await db.certificates.create({
    data: {
      creator_id,
      course_id: course.id,
      user_id,
      number: SECRET,
      holder_name: SECRET,
      course_name: SECRET,
      creator_name: SECRET,
    },
  });
  await db.passes.create({ data: { creator_id, hours: 24 } });
  const order = await db.orders.create({
    data: { creator_id, user_id, currency: 'CHF', total_minor: 500, status: 'paid', paid_at: new Date() },
  });
  const payment = await db.payments.create({
    data: {
      creator_id,
      user_id,
      order_id: order.id,
      status: 'succeeded',
      method: 'card',
      currency: 'CHF',
      gross_minor: 500,
      creator_net_minor: 450,
      item_name: SECRET,
      receipt_number: 'A-GEHEIM',
      paid_at: new Date(),
    },
  });
  const subscription = await db.subscriptions.create({
    data: {
      creator_id,
      user_id,
      tier_id: tier.id,
      price_id: price.id,
      currency: 'CHF',
      status: 'active',
      stripe_subscription_id: 'sub_geheim',
      current_period_end: new Date(Date.now() + 86_400_000),
    },
  });
  const entitlement = await db.entitlements.create({
    data: {
      user_id,
      creator_id,
      resource_type: 'tier',
      resource_id: tier.id,
      source_type: 'subscription',
      source_id: subscription.id,
    },
  });
  const inboxGroup = await db.inbox_groups.create({ data: { creator_id, name: SECRET } });
  const talk = await db.conversations.create({ data: { creator_id, user_id, last_message_at: new Date() } });
  const message = await db.messages.create({
    data: {
      creator_id,
      conversation_id: talk.id,
      sender_user_id: user_id,
      from_creator: false,
      body: SECRET,
    },
  });
  const broadcast = await db.broadcasts.create({
    data: { creator_id, created_by: c.user.id, body: SECRET, send_at: new Date(Date.now() + 86_400_000) },
  });
  const requestType = await db.request_types.create({
    data: { creator_id, kind: 'other', title: SECRET, description: SECRET },
  });
  const wish = await db.requests.create({
    data: {
      creator_id,
      user_id,
      order_id: order.id,
      request_type_id: requestType.id,
      conversation_id: talk.id,
      kind: 'other',
      title: SECRET,
      delivery_days: 7,
      status: 'open',
      decide_by: new Date(Date.now() + 86_400_000),
      due_at: new Date(Date.now() + 86_400_000),
    },
  });
  const callType = await db.booking_types.create({
    data: { creator_id, title: SECRET, description: SECRET, minutes: 30 },
  });
  const callStart = new Date(Date.now() + 5 * 60_000);
  const call = await db.bookings.create({
    data: {
      creator_id,
      user_id,
      order_id: order.id,
      booking_type_id: callType.id,
      title: SECRET,
      topic: SECRET,
      minutes: 30,
      cancel_hours: 24,
      starts_at: callStart,
      ends_at: new Date(callStart.getTime() + 1_800_000),
      status: 'booked',
    },
  });
  const group = await db.group_sessions.create({
    data: {
      creator_id,
      title: SECRET,
      description: SECRET,
      seats: 2,
      cancel_hours: 24,
      status: 'published',
      starts_at: callStart,
      ends_at: new Date(callStart.getTime() + 1_800_000),
    },
  });
  const groupSeat = await db.group_seats.create({
    data: {
      creator_id,
      session_id: group.id,
      user_id,
      order_id: order.id,
      cancel_hours: 24,
      status: 'booked',
    },
  });
  const reply = await db.message_templates.create({ data: { creator_id, title: SECRET, body: SECRET } });
  const widget = await db.alert_widgets.create({
    data: { creator_id, name: SECRET, token_hash: randomBytes(32) },
  });
  const alert = await db.alert_events.create({
    data: { creator_id, event: 'tip', payment_id: payment.id, display_name: SECRET, message: SECRET },
  });
  const overlay = await db.overlay_widgets.create({
    data: { creator_id, kind: 'recent', name: SECRET, token_hash: randomBytes(32) },
  });
  const streamMessage = await db.stream_messages.create({
    data: { creator_id, alert_event_id: alert.id, status: 'pending', read_aloud: false },
  });
  const imported = await db.imports.create({
    data: {
      creator_id,
      source: 'patreon_csv',
      import_members: { create: { email: 'geheim@example.com', name: SECRET } },
    },
  });
  const link = await db.tracking_links.create({ data: { creator_id, code: 'geheim1', label: SECRET } });
  const note = await db.member_notes.create({
    data: { creator_id, user_id, author_user_id: c.user.id, body: SECRET },
  });
  const segment = await db.member_segments.create({ data: { creator_id, name: SECRET, filter: {} } });
  const statement = await db.creator_statements.create({
    data: {
      creator_id,
      period_start: new Date('2026-11-01'),
      currency: 'CHF',
      totals: { note: SECRET, sales: [], ...Object.fromEntries(TOTALS.map((name) => [name, 0])) },
    },
  });
  const exported = await db.export_jobs.create({
    data: {
      requested_by: c.user.id,
      creator_id,
      kind: 'members',
      status: 'ready',
      storage_key: `${SECRET}.csv`,
      expires_at: new Date(Date.now() + 86_400_000),
    },
  });
  const colleague = await db.creator_members.create({
    data: {
      creator_id,
      email: 'geheim-team@example.com',
      roles: ['finance'],
      invited_by: c.user.id,
    },
  });
  const automation = await db.automations.create({
    data: { creator_id, kind: 'custom', name: SECRET, trigger: 'followed', actions: [] },
  });
  const domain = await db.custom_domains.create({
    data: { creator_id, hostname: 'geheim.example', verification_token: SECRET },
  });
  const page = await db.pages.create({
    data: { creator_id, kind: 'links', slug: 'geheim', name: SECRET, settings: {} },
  });
  const block = await db.page_sections.create({
    data: {
      creator_id,
      page_id: page.id,
      kind: 'link',
      position: 0,
      is_visible: false,
      content: { title: SECRET },
    },
  });
  const request = await db.link_requests.create({
    data: { creator_id, form_title: SECRET, name: SECRET, email: 'geheim@example.com', message: SECRET },
  });
  const loyalty = await db.loyalty_rules.create({
    data: { creator_id, months: 3, reward: 'badge', badge: SECRET, message: SECRET },
  });
  const starts_at = new Date(Date.now() + 86_400_000);
  const partner = await creator(h);
  const recommendation = await db.creator_recommendations.create({
    data: { creator_id: partner.id, partner_id: creator_id, creator_note: SECRET },
  });
  const highlights = await db.highlight_runs.create({
    data: {
      ...{ creator_id, media_id: video.id, source_ms: 90_000, status: 'ready' },
      words: [{ from: 0, to: 400, text: SECRET }],
      highlight_clips: {
        create: {
          ...{ creator_id, position: 1, title: SECRET, reason: SECRET, post_text: SECRET },
          ...{ starts_at_ms: 0, ends_at_ms: 20_000, status: 'ready', storage_key: `${SECRET}.mp4` },
          words: [{ from: 0, to: 400, text: SECRET }],
        },
      },
    },
    include: { highlight_clips: true },
  });
  const split = await db.splits.create({
    data: {
      creator_id,
      recipient_id: partner.id,
      scope: 'post',
      post_id: c.postId,
      role: SECRET,
      share_bps: 1000,
      invited_by: c.user.id,
    },
  });
  const guestPost = await db.guest_posts.create({
    data: {
      creator_id,
      guest_id: partner.id,
      share_bps: 1000,
      topic: SECRET,
      note: SECRET,
      invited_by: c.user.id,
    },
  });
  // Mira ist selbst Partnerin, damit auch die Seite geschützt ist, die mitmacht.
  const joint = await db.bundles.create({
    data: {
      creator_id: partner.id,
      name: `${SECRET} zusammen`,
      slug: 'zusammen',
      bundle_partners: { create: { partner_id: creator_id, share_bps: 1000, invited_by: partner.user.id } },
    },
    include: { bundle_partners: true },
  });
  const face = await file('image', 'avatar_pack');
  const pack = await db.avatar_packs.create({
    data: { creator_id, name: SECRET, avatar_pack_images: { create: { media_id: face.id, position: 0 } } },
  });
  const goal = await db.funding_goals.create({
    data: { creator_id, title: SECRET, text: SECRET, currency: 'CHF', target_minor: 100_000 },
  });
  const campaign = await db.campaign_pages.create({
    data: { creator_id, slug: 'geheim', title: SECRET, tier_id: tier.id, starts_at },
  });
  await db.waitlist_entries.create({
    data: { creator_id, campaign_page_id: campaign.id, email: 'geheim@example.com' },
  });
  await db.fan_referral_programs.create({
    data: { creator_id, reward_kind: 'credit', credit_minor: 500, currency: 'CHF' },
  });
  const friend = await db.fan_referral_links.create({ data: { creator_id, user_id, code: 'geheim3' } });
  await db.credits.create({
    data: { creator_id, user_id, currency: 'CHF', amount_minor: 500, reason: 'referral' },
  });
  const booking = await db.link_bookings.create({
    data: {
      creator_id,
      title: SECRET,
      name: SECRET,
      email: 'geheim@example.com',
      starts_at,
      ends_at: new Date(starts_at.getTime() + 1_800_000),
      time_zone: 'Europe/Zurich',
    },
  });
  const channel = await db.integration_accounts.create({
    data: {
      creator_id,
      platform: 'twitch',
      external_id: '1',
      login: SECRET,
      title: SECRET,
      chat_command: '!hallo',
      chat_text: SECRET,
    },
  });
  const session = await db.sessions.findFirstOrThrow({ where: { user_id: c.user.id } });
  const passkey = await db.passkeys.findFirstOrThrow({ where: { user_id: c.user.id } });
  await db.stripe_customers.create({ data: { user_id, currency: 'CHF', stripe_customer_id: 'cus_geheim' } });
  const method = await db.payment_methods.create({
    data: { user_id, currency: 'CHF', type: 'card', stripe_payment_method_id: 'pm_geheim', brand: SECRET },
  });
  const report = await db.reports.create({
    data: {
      creator_id,
      reporter_user_id: user_id,
      target_type: 'post',
      target_id: c.postId,
      category: 'spam',
      description: SECRET,
      due_at: new Date(),
    },
  });
  const action = await db.moderation_actions.create({
    data: { creator_id, target_type: 'post', target_id: c.postId, action: 'block_content', reason: SECRET },
  });
  const scan = await db.content_scans.create({
    data: { media_id: video.id, kind: 'prohibited_content' },
  });
  const support = await db.support_access_sessions.create({
    data: {
      admin_user_id: c.user.id,
      subject_user_id: user_id,
      reason: SECRET,
      expires_at: new Date(Date.now() + 86_400_000),
    },
  });
  const fee = await db.fee_rules.create({
    data: { plan_code: 'standard', item_kind: 'post', fee_bps: 500, creator_id },
  });
  const notice = await db.system_messages.create({
    data: {
      audience: 'creators',
      severity: 'info',
      body_de: 'x',
      body_en: 'x',
      starts_at: new Date(Date.now() + 86_400_000),
      created_by: c.user.id,
    },
  });
  await db.creator_features.create({ data: { creator_id, feature: 'forum', enabled: true } });
  // Der Name eines gesperrten Forums steht auf der Seite, seine Titel hier nicht.
  const forum = await db.forums.create({
    data: {
      creator_id,
      name: 'Runde',
      slug: 'geheim',
      titles_public: false,
      forum_auto_rules: { create: {} },
      forum_access_rules: {
        create: ['read', 'thread', 'comment'].map((action) => ({ action, kind: 'tier', tier_id: tier.id })),
      },
    },
  });
  const room = await db.forums.create({
    data: {
      creator_id,
      kind: 'chat',
      name: 'Runde',
      slug: 'geheim-chat',
      titles_public: false,
      forum_auto_rules: { create: {} },
      forum_access_rules: {
        create: ['read', 'comment'].map((action) => ({ action, kind: 'tier', tier_id: tier.id })),
      },
    },
  });
  const roomLog = await db.forum_threads.create({
    data: {
      creator_id,
      forum_id: room.id,
      user_id: c.user.id,
      type: 'chat',
      title: 'Runde',
      slug: 'chat',
    },
  });
  const chatId = randomUUID();
  await db.forum_comments.create({
    data: {
      id: chatId,
      path: [chatId],
      creator_id,
      forum_id: room.id,
      thread_id: roomLog.id,
      user_id,
      blocks: [{ kind: 'paragraph', content: { text: SECRET } }],
    },
  });
  await db.discord_servers.create({
    data: {
      creator_id,
      guild_id: randomUUID(),
      name: SECRET,
      discord_role_mappings: { create: { tier_id: tier.id, role_id: '10003', role_name: SECRET } },
      discord_members: { create: { user_id, discord_user_id: '70001' } },
    },
  });
  await db.discord_accounts.create({ data: { user_id, discord_user_id: randomUUID(), name: SECRET } });
  const flair = await db.forum_flairs.create({
    data: { creator_id, forum_id: forum.id, kind: 'member', label: 'Profi', color: '#112233' },
  });
  await db.forum_members.create({ data: { creator_id, forum_id: forum.id, user_id } });
  const blocks = [{ kind: 'paragraph', content: { text: SECRET } }];
  const thread = await db.forum_threads.create({
    data: {
      creator_id,
      forum_id: forum.id,
      user_id,
      type: 'poll',
      title: SECRET,
      slug: 'geheim',
      blocks,
      forum_poll_options: { create: { label: SECRET, position: 0 } },
    },
    include: { forum_poll_options: true },
  });
  const answerId = randomUUID();
  await db.forum_comments.create({
    data: {
      id: answerId,
      creator_id,
      forum_id: forum.id,
      thread_id: thread.id,
      user_id,
      path: [answerId],
      blocks,
    },
  });
  const ban = await db.community_bans.create({
    data: { creator_id, user_id: c.user.id, kind: 'mute', reason: SECRET, created_by: c.user.id },
  });
  await db.community_notices.create({
    data: { creator_id, user_id, kind: 'reply', thread_id: thread.id, comment_id: answerId },
  });
  await db.word_filters.create({ data: { creator_id, word: SECRET } });
  const episode = await db.creator_episodes.create({
    data: {
      creator_id,
      content: { ...blank('beauty'), title: SECRET, question: 'Look?', choices: ['A', 'B'] },
    },
  });
  const app = await db.creator_apps.create({
    data: { creator_id, name: SECRET, scopes: ['profile'], token_hash: randomBytes(32) },
  });
  const ids = {
    extension_id: app.id,
    episode_id: episode.id,
    creator_id,
    handle: c.handle,
    post_id: c.postId,
    media_id: video.id,
    file_media_id: list.id,
    ...Object.fromEntries(
      ['cover', 'logo', 'avatar', 'og_image', 'image', 'sound'].map((use) => [`${use}_media_id`, picture.id]),
    ),
    post_ids: c.postId,
    media_ids: video.id,
    tier_ids: tier.id,
    caption_id: caption.id,
    comment_id: comment.id,
    parent_id: comment.id,
    tier_id: tier.id,
    price_id: price.id,
    collection_id: collection.id,
    product_id: product.id,
    product_ids: product.id,
    bundle_id: bundle.id,
    course_id: course.id,
    course_ids: course.id,
    module_id: module.id,
    lesson_id: lesson.id,
    lesson_ids: lesson.id,
    order_id: order.id,
    payment_id: payment.id,
    subscription_id: subscription.id,
    entitlement_id: entitlement.id,
    group_id: inboxGroup.id,
    file_id: randomUUID(),
    conversation_id: talk.id,
    message_id: message.id,
    loyalty_rule_id: loyalty.id,
    broadcast_id: broadcast.id,
    request_type_id: requestType.id,
    wish_request_id: wish.id,
    booking_type_id: callType.id,
    call_id: call.id,
    group_session_id: group.id,
    seat_id: groupSeat.id,
    widget_id: widget.id,
    event_id: alert.id,
    overlay_id: overlay.id,
    goal_id: goal.id,
    avatar_pack_id: pack.id,
    own_avatar_pack_id: pack.id,
    highlight_run_id: highlights.id,
    highlight_clip_id: highlights.highlight_clips[0]!.id,
    stream_message_id: streamMessage.id,
    import_id: imported.id,
    link_id: link.id,
    promo_code_id: promo.id,
    user_id,
    note_id: note.id,
    segment_id: segment.id,
    statement_id: statement.id,
    export_id: exported.id,
    domain_id: domain.id,
    block_id: block.id,
    request_id: request.id,
    booking_id: booking.id,
    integration_id: channel.id,
    recommendation_id: recommendation.id,
    split_id: split.id,
    guest_post_id: guestPost.id,
    bundle_partner_id: joint.bundle_partners[0]!.id,
    campaign_id: campaign.id,
    fan_referral_link_id: friend.id,
    session_id: session.id,
    passkey_id: passkey.id,
    payment_method_id: method.id,
    report_id: report.id,
    action_id: action.id,
    scan_id: scan.id,
    support_session_id: support.id,
    rule_id: fee.id,
    forum_id: forum.id,
    forum_ids: forum.id,
    flair_id: flair.id,
    thread_id: thread.id,
    thread_ids: thread.id,
    option_ids: thread.forum_poll_options[0]!.id,
    comment_ids: answerId,
    ban_id: ban.id,
    member_id: colleague.id,
    automation_id: automation.id,
  };
  return {
    c,
    lea,
    ids,
    templates: { pricing: template.id, inbox: reply.id },
    notice: notice.id,
    answerId,
    chat: [room.id, chatId],
  };
}

/** Das migrierte Schema bleibt pro Prüflauf gleich. Nach jeder Operation alle Zeilen neu lesen. */
async function prepareSnapshot(creatorId: string, userIds: string[]) {
  const columns = await h.db.$queryRaw<{ table_name: string; column_name: string }[]>`
    select c.table_name::text, c.column_name::text from information_schema.columns c
    join information_schema.tables t using (table_schema, table_name)
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.column_name in ('creator_id', 'user_id')`;
  const parts = columns.map(({ table_name: table, column_name: column }) => {
    const owners = column === 'creator_id' ? [creatorId] : userIds;
    return Prisma.sql`select ${`${table}.${column}`} as name, md5(coalesce(string_agg(t::text, '' order by t::text), '')) as sum
      from ${Prisma.raw(`"${table}"`)} t where ${Prisma.raw(`t."${column}"`)}::text = any(${owners})`;
  });
  const query = Prisma.sql`${Prisma.join(parts, ' union all ')}
      union all select 'creators', md5(string_agg(c::text, '')) from creators c where c.id = ${creatorId}::uuid
      union all select 'media', md5(string_agg(m::text, '' order by m.id)) from media_assets m where m.creator_id = ${creatorId}::uuid`;
  return async () => {
    const rows = await h.db.$queryRaw<{ name: string; sum: string }[]>(query);
    return Object.fromEntries(rows.map(({ name, sum }) => [name, sum]));
  };
}

/** Was sich aus dem Schema allein nicht gültig bilden lässt. */
const bodies = (ids: Record<string, unknown>): Record<string, object> => {
  const guest = { name: 'Tom', email: 'tom@example.com' };
  const access = [{ kind: 'tier', tier_id: ids.tier_id }];
  const template = { name: 'Vorlage', access, prices: [] };
  const site = {
    format: 1,
    type: 'portfolio',
    brand: 'Atelier',
    style: { bg: '#ffffff', ink: '#222222', color: '#0033ff', font: 'sans', r: 8, gap: 24 },
    pages: [
      {
        id: 'home',
        name: 'Start',
        slug: '',
        blocks: [{ id: 'titel', kind: 'hero', title: 'Atelier', visible: true }],
      },
    ],
    nav: [],
    foot: [],
  };
  const forum = {
    name: 'Neu',
    access: ['read', 'thread', 'comment'].map((action) => ({ action, kind: 'tier', tier_id: ids.tier_id })),
  };
  const blocks = [{ kind: 'paragraph', content: { text: 'Hallo' } }];
  const filter = { tier_id: ids.tier_id };
  const item = { kind: 'post', id: ids.post_id };
  const purchase = {
    creator_id: ids.creator_id,
    item,
    currency: 'CHF',
    age_confirmed: true,
    withdrawal_waiver: true,
  };
  const automation = {
    name: 'Danke',
    trigger: 'member_started',
    tier_ids: [ids.tier_id],
    item_ids: [],
    once: true,
    enabled: true,
    steps: [{ type: 'access', delay_hours: 0, resource_type: 'post', resource_id: ids.post_id, days: null }],
  };
  return {
    saveWebsite: { action: 'save', revision: 0, site: { ...site, logo: ids.logo_media_id } },
    previewWebsite: { site, preview_as: 'tier', tier_id: ids.tier_id },
    publishWebsite: { revision: 0, basis: 'anderer-stand', site: { ...site, logo: ids.logo_media_id } },
    createSplit: { to: 'neu@example.com', scope: 'post', post_id: ids.post_id, share_bps: 1000 },
    inviteGuestPost: { to: 'seite1', share_bps: 1000 },
    inviteBundlePartner: { to: 'seite1', share_bps: 1000 },
    acceptBundleOffer: { product_ids: [ids.product_id], invited_at: new Date().toISOString() },
    createCourseLesson: { module_id: ids.module_id, kind: 'text', title: 'Neu' },
    updateCourseLesson: { title: 'Neu', blocks },
    orderCourse: { modules: [{ id: ids.module_id, lesson_ids: [ids.lesson_id] }] },
    answerQuiz: { answers: [[0]] },
    createOfferTest: {
      name: 'Zwei Varianten',
      a: { price_id: ids.price_id, title: 'Monatlich', text: 'A' },
      b: { price_id: ids.price_id, title: 'Jeden Monat', text: 'B' },
    },
    createAutomation: automation,
    updateAutomation: automation,
    sendLinkRequest: { ...guest, message: 'Hallo' },
    bookAppointment: {
      ...guest,
      start: new Date(Date.now() + 86_400_000).toISOString(),
      time_zone: 'Europe/Zurich',
    },
    addCaption: { language: 'de', label: 'Deutsch', size_bytes: 10 },
    createPost: { type: 'text', title: 'Neu', access },
    updatePost: { title: 'Neu', access },
    updateNotificationPrefs: {
      prefs: [{ creator_id: ids.creator_id, kind: 'new_post', push_enabled: false }],
    },
    bulkUpdatePosts: { post_ids: [ids.post_id], access: [{ kind: 'public' }] },
    createPromoCode: { code: 'NEU', percent: 10, applies_to: 'tier', tier_id: ids.tier_id },
    createPricingTemplate: template,
    updatePricingTemplate: template,
    createLoyaltyRule: { months: 3, message: null, reward: { type: 'post', post_id: ids.post_id } },
    updateLoyaltyRule: { months: 3, message: null, reward: { type: 'badge', badge: 'Neu' } },
    subscribeBox: {
      product_id: ids.product_id,
      tier_id: ids.tier_id,
      variant: randomUUID(),
      rate: randomUUID(),
      destination: { name: 'Anna', street: 'Weg 1', zip: '8000', city: 'Zürich', country: 'CH' },
      confirm: true,
    },
    updateShipment: { status: 'ready', tracking: null, tracking_url: null },
    requestReturn: { note: 'Defekt' },
    saveShopSettings: { rates: [], origin: null, returns: '', member_free: false, pickup_info: '' },
    watchStock: { product_id: ids.product_id, variant: randomUUID(), active: true },
    episodeSave: {
      prior: { id: ids.episode_id, version: 1 },
      content: { ...blank('beauty'), title: 'Neu' },
      publish: false,
    },
    episodeControl: { id: ids.episode_id, version: 1, action: 'delete' },
    saveGuide: {
      id: ids.episode_id,
      version: 1,
      revision: 0,
      servings: 2,
      done: [],
      note: '',
      planned_on: null,
    },
    removeGuide: { id: ids.episode_id, revision: 1 },
    managePartnership: { action: 'close', campaign: ids.episode_id, revision: 1 },
    ecosystemSetup: {
      revision: 0,
      listed: false,
      pitch: '',
      show_channels: false,
      show_stats: false,
      challenge_goal: 0,
      package_ids: [ids.request_type_id],
    },
    markSponsor: { post_id: ids.post_id, name: 'Partner' },
    issueExtension: { name: 'Studio', scopes: ['episodes'] },
    rotateExtension: { id: ids.extension_id },
    revokeExtension: { id: ids.extension_id },
    episodeVote: { id: ids.episode_id, version: 1, choice: 0 },
    updateMyCreator: { post_defaults: { access } },
    createInboxGroup: { name: 'Team', users: [ids.user_id] },
    sendInboxGroupPost: { seal: 'a.b.c' },
    setChatKey: {
      owner: ids.user_id,
      previous: null,
      key: { kid: 'A'.repeat(43), enc: 'B'.repeat(87), sign: 'C'.repeat(87) },
      proof: 'a.b.c',
    },
    prepareGroupFile: { bytes: 100 },
    changeInboxGroup: { action: 'settings', name: 'Team' },
    sendMessage: { seal: 'a.b.c' },
    startConversation: { creator_id: ids.creator_id, seal: 'a.b.c' },
    writeToMember: { seal: 'a.b.c' },
    reactToMessage: { seal: 'a.b.c' },
    prepareDirectFile: { bytes: 100 },
    setInboxKey: {
      owner: ids.user_id,
      previous: null,
      key: { kid: 'A'.repeat(43), enc: 'B'.repeat(87), sign: 'C'.repeat(87) },
      proof: 'a.b.c',
    },
    createBroadcast: { body: 'Hallo', filter },
    updateBroadcast: { body: 'Hallo', filter },
    updateBookingType: {
      title: 'Call',
      minutes: 30,
      prices: [{ currency: 'CHF', amount_minor: 500 }],
      published: false,
    },
    updateGroupSession: {
      title: 'Runde',
      starts_at: new Date(Date.now() + 86_400_000).toISOString(),
      minutes: 60,
      seats: 2,
      cancel_hours: 24,
      prices: [{ currency: 'CHF', amount_minor: 500 }],
      published: false,
    },
    muteGroupGuest: { seat_id: ids.seat_id },
    removeGroupGuest: { seat_id: ids.seat_id },
    updateRequestType: {
      kind: 'other',
      title: 'Wunsch',
      delivery_days: 7,
      fields: [],
      prices: [{ currency: 'CHF', amount_minor: 500 }],
      published: false,
    },
    createSegment: { name: 'Auswahl', filter },
    updateSegment: { name: 'Auswahl', filter },
    createImport: { source: 'patreon_csv', file_media_id: ids.file_media_id },
    createUpload: {
      kind: 'image',
      purpose: 'message',
      conversation_id: ids.conversation_id,
      file_name: 'a.png',
      mime_type: 'image/png',
      size_bytes: 10,
    },
    setDiscordRoles: { items: [{ tier_id: ids.tier_id, role_id: '10003' }] },
    createForum: forum,
    updateForum: forum,
    createChatMessage: { blocks },
    createForumThread: { type: 'text', title: 'Neu' },
    saveForumWiki: { blocks, revision: 0 },
    updateForumThread: { title: 'Neu', blocks, answer_comment_id: ids.answer_comment_id },
    createForumComment: { blocks, parent_id: ids.parent_id },
    updateForumComment: { blocks },
    vote: { thread_id: ids.thread_id, value: 1 },
    reportToCommunity: { thread_id: ids.thread_id },
    decideCommunityEntries: { action: 'approve', thread_ids: [ids.thread_id] },
    createExport: { kind: 'revenue' },
    createCampaign: {
      title: 'Neu',
      offer: { kind: 'tier', id: ids.tier_id },
      starts_at: new Date(Date.now() + 86_400_000).toISOString(),
    },
    updateCampaign: { offer: { kind: 'tier', id: ids.tier_id } },
    createReport: { target_type: 'post', target_id: ids.post_id, category: 'spam' },
    updateIntegration: { show_live: false },
    quoteCheckout: purchase,
    createCheckout: purchase,
  };
};

/** Hier handelt jeder als Besucher einer öffentlichen Seite, und die Zeile gehört danach Miras Seite. */
const AS_VISITOR = ['followCreator', 'unfollowCreator', 'recordVisit'];
/**
 * Nennt je Beitrag, warum er unverändert blieb; eine gespeicherte Auswahl wirkt nur auf eigene Mitglieder; gelesen sind
 * danach nur eigene Mitteilungen, und von der eigenen Leseliste lässt sich nehmen, was nicht darauf steht.
 */
const HARMLESS = ['bulkUpdatePosts', 'createSegment', 'readCommunityNotices', 'removeFromReadingList'];
/** Beendet die eigene Sitzung oder das eigene Konto des Angreifers und hat keine fremde Kennung. */
const OWN_SESSION = ['signOut', 'signOutEverywhere', 'requestDeletion', 'revokeOtherSessions'];

it('kennt jede Operation aus openapi.yaml', () => {
  const missing = operations.filter(
    ({ method, path }) => !h.app.hasRoute({ method, url: path.replace(/\{(\w+)\}/g, ':$1') }),
  );
  expect(missing.map(({ id }) => id)).toEqual([]);
});

type Mira = Awaited<ReturnType<typeof seed>>;

/** Ruft Operationen mit Miras Kennungen auf und meldet, wo etwas hinaus- oder hineinkommt. */
async function attack(
  mira: Mira,
  other: { cookies: Record<string, string> },
  chosen: typeof operations,
  harmless: string[] = [],
) {
  const users = [mira.c.user.id, mira.lea.user.id];
  const snapshot = await prepareSnapshot(mira.ids.creator_id, users);
  const before = await snapshot();

  /** Werte, die keine Kennung sind, aber gültig sein müssen. */
  const plain: Record<string, string> = {
    id: randomUUID(), // Die Freigabe eines anderen Geräts hat ihre eigene kurzlebige Kennung.
    hours: '24',
    provider: 'google',
    platform: 'twitch',
    step: '1',
    feature: 'posts',
    kind: 'home',
    slug: 'geheim',
    forumSlug: 'geheim',
    threadSlug: 'geheim',
    hostname: 'geheim.example',
    variant: 'display',
    playlist: 'high.m3u8',
    revision: '1',
    calendarToken: 'x'.repeat(43),
    checkoutToken: 'x'.repeat(43),
    markCode: 'GEHE-1M00',
    feedToken: 'x'.repeat(65),
    episodeFile: `${randomUUID()}.mp3`,
    token: 'x'.repeat(43),
    code: 'geheim2',
    key: 'signups',
    action: 'confirm',
  };
  const snake = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
  const leaks: string[] = [];
  const reached: string[] = [];
  const invalid: string[] = [];
  const refused: string[] = [];
  for (const { method, path, id, body, parameters } of chosen) {
    if (OWN_SESSION.includes(id)) continue;
    const known: Record<string, unknown> = {
      ...mira.ids,
      ...(id === 'previewWebsiteCommunity' && { preview_as: 'tier' }),
      ...(path.startsWith('/v1/episodes/') && { id: mira.ids.episode_id }),
      template_id: path.includes('inbox') ? mira.templates.inbox : mira.templates.pricing,
      ...(/threads|forum|community|chats/.test(path) && {
        comment_id: mira.answerId,
        parent_id: mira.answerId,
        answer_comment_id: mira.answerId,
      }),
      ...(path.includes('/chats/') && {
        forum_id: mira.chat[0],
        message_id: mira.chat[1],
        parent_id: mira.chat[1],
      }),
      ...(path.includes('/group-sessions/') && { session_id: mira.ids.group_session_id }),
      ...(path.includes('system-messages') && { message_id: mira.notice }),
    };
    const payload = body && (bodies(known)[id] ?? (example(body, known) as object));
    const values = Object.values(known).filter((value) => value !== known.handle);
    let foreign = Boolean(payload) && values.some((value) => JSON.stringify(payload).includes(String(value)));
    const url = path.replace(/\{(\w+)\}/g, (_, name: string) => {
      const value =
        path.startsWith('/v1/social-profiles/') && name === 'platform'
          ? 'x'
          : (known[snake(name)] ?? plain[name]);
      expect(value, `${id}: kein Beispiel für {${name}}`).toBeTruthy();
      if (snake(name) in known && name !== 'handle') foreign = true;
      return encodeURIComponent(String(value));
    });
    const query = new URLSearchParams();
    for (const { in: where, name, required, schema } of parameters) {
      if (where !== 'query' || (id === 'getInboxDirectory' && name !== 'conversation_id')) continue;
      if (required && !(name in known) && name !== 'emoji')
        query.set(name, String(example(schema, known, name)));
      else if (name in known) query.set(name, String(known[name]));
      else if (name === 'emoji') query.set(name, '❤️');
    }
    const response = await h.app.inject({
      method,
      url: query.size ? `${url}?${query}` : url,
      cookies: other.cookies,
      headers: {
        'x-forwarded-for': `10.9.${Math.floor(reached.length / 250)}.${(reached.length % 250) + 1}`,
        'x-csrf-token': other.cookies.csrf,
        'idempotency-key': randomUUID(),
        ...(method !== 'GET' && { origin: 'https://aera.example' }),
      },
      ...(payload && { payload }),
    });
    reached.push(id);
    const status = response.statusCode;
    if (status === 403 && response.json().code === 'team_role_required') refused.push(id);
    if (/geheim/i.test(response.body.replaceAll(/geheim[12]?(\.example)?"/g, '"')))
      leaks.push(`${id} zeigt ${SECRET}`);
    if (status >= 500) leaks.push(`${id} antwortet mit ${status}`);
    if (foreign && status < 400 && ![...AS_VISITOR, ...HARMLESS, ...harmless].includes(id))
      leaks.push(`${id} antwortet mit ${status}`);
    if (foreign && [400, 422].includes(status)) {
      const errors: { field: string; code: string }[] = response.json().errors ?? [
        { field: '', code: 'bad' },
      ];
      const wrong = errors.filter(({ code }) => code !== 'not_found');
      if (wrong.length) invalid.push(`${id}: ${JSON.stringify(wrong)}`);
    }
    const now = await snapshot();
    for (const name of Object.keys(before)) {
      if (now[name] !== before[name] && !AS_VISITOR.includes(id)) leaks.push(`${id} ändert ${name}`);
      before[name] = now[name]!;
    }
  }
  return { leaks, invalid, refused };
}

it('trennt die Creator bei jeder Operation', async () => {
  const other = await creator(h);
  await h.db.payout_accounts.create({
    data: {
      creator_id: other.id,
      stripe_account_id: 'acct_other',
      account_type: 'express',
      country: 'CH',
      payout_currency: 'CHF',
      payouts_enabled: true,
    },
  });
  await h.db.pages.createMany({
    data: ['home', 'links'].map((kind) => ({ creator_id: other.id, kind })),
  });
  const { leaks, invalid } = await attack(await seed(), other, operations);
  expect(leaks).toEqual([]);
  // Eine ungültige Anfrage beweist nichts. Darum muss jede bis zur Prüfung der Kennung kommen.
  expect(invalid).toEqual([]);
}, 120_000);

/*
 * ST-9: Wer für Mira handelt, kommt mit seiner Rolle nur an das, was openapi.yaml unter `x-team-roles` nennt. Alles
 * andere bleibt ihm verschlossen wie einem Fremden.
 */
it.each(TEAM_ROLES)(
  'gibt der Rolle %s nur, was ihr zusteht',
  async (role) => {
    const own = await createHarness();
    const shared = h;
    h = own;
    try {
      const mira = await seed();
      await h.db.creator_plans.create({
        data: {
          creator_id: mira.c.id,
          plan_code: 'pro',
          status: 'active',
          stripe_subscription_id: 'sub_team',
        },
      });
      await h.db.pages.create({ data: { creator_id: mira.c.id, kind: 'home' } });
      const helper = await fan(h, 'Tom');
      await h.db.creator_members.create({
        data: {
          creator_id: mira.c.id,
          user_id: helper.user.id,
          email: helper.user.email,
          roles: [role],
          invited_by: mira.c.user.id,
          accepted_at: new Date(),
        },
      });
      await h.db.sessions.updateMany({
        where: { user_id: helper.user.id },
        data: { mfa_verified_at: new Date(), team_creator_id: mira.c.id },
      });
      const open = operations.filter(({ team }) => team.includes(role));
      const closed = operations.filter(({ team }) => !team.includes(role));
      // Zuerst das Verbotene, solange noch alles da ist. Die Seite wechseln darf jedes Mitglied, und wer ein Video
      // abspielen darf, merkt sich dabei nur die eigene Stelle.
      const outside = await attack(mira, helper, closed, ['switchWorkspace', 'saveProgress']);
      expect(outside.leaks).toEqual([]);
      expect(outside.invalid).toEqual([]);
      const inside = await attack(mira, helper, open);
      expect(inside.refused).toEqual([]);
      expect(inside.leaks.filter((leak) => leak.includes('antwortet mit 5'))).toEqual([]);
    } finally {
      h = shared;
      await own.close();
    }
  },
  120_000,
);
