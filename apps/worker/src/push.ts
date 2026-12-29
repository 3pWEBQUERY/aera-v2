import { PLATFORM_NAMES, type Platform } from '@aera/core/channels';
import { vapidPublicKey } from '@aera/core/push';
import { toLocal } from '@aera/core/time';
import { pushJob, type PushJob } from '@aera/core/queues';
import { textLines, type TextBlock } from '@aera/core/rich-text';
import { Prisma, type Db } from '@aera/db';
import { liveChannels, liveFans } from '@aera/db/channels';
import { sendNotification, WebPushError } from 'web-push';
import { createApplePush, type ApplePushConfig } from './apns';
import { loadCommunityNotice } from './community-email';
import { loadReply } from './reply-email';
import { money } from './receipt-email';

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}
export interface PushText {
  title: string;
  body: string;
  /** Pfad auf der Hauptdomain. Seiten der Creator stehen dort unter /c/<name>, damit die Web-App offen bleibt. */
  path: string;
  /** Eine neue Mitteilung mit demselben Wert ersetzt die bisherige. */
  tag: string;
}
/** `gone`: Das Gerät nimmt nichts mehr an, etwa weil jemand die Erlaubnis entzogen hat. */
export type SendPush = (target: PushTarget, text: PushText) => Promise<'sent' | 'gone'>;

/** So lange versucht der Dienst des Browsers, ein ausgeschaltetes Gerät zu erreichen. */
const TTL_SECONDS = 24 * 3600;
const BODY_MAX = 200;

type PushConfig = ApplePushConfig & { VAPID_PRIVATE_KEY?: string; WEB_ORIGIN: string };
export function createPush(env: PushConfig): SendPush | null {
  const web = createWebPush(env);
  const apple = createApplePush(env);
  if (!web && !apple) return null;
  return async (target, text) => {
    const send = target.endpoint.startsWith('apns://') ? apple : web;
    if (!send) throw new Error('Der angeforderte Push-Dienst ist nicht konfiguriert');
    return send(target, text);
  };
}

function createWebPush(env: PushConfig): SendPush | null {
  const { VAPID_PRIVATE_KEY: privateKey, WEB_ORIGIN } = env;
  if (!privateKey) return null;
  const vapidDetails = {
    // Der Dienst will wissen, an wen er sich wenden kann. Lokal gibt es keine Adresse mit https.
    subject: WEB_ORIGIN.startsWith('https:') ? WEB_ORIGIN : 'mailto:lokal@example.com',
    publicKey: vapidPublicKey(privateKey),
    privateKey,
  };
  return async ({ endpoint, p256dh, auth }, text) => {
    try {
      await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(text), {
        vapidDetails,
        TTL: TTL_SECONDS,
        timeout: 10_000,
      });
      return 'sent';
    } catch (err) {
      if (err instanceof WebPushError && [404, 410].includes(err.statusCode)) return 'gone';
      // Der ursprüngliche Fehler nennt die Adresse des Geräts, und die gehört nicht ins Log.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(
        `Push-Dienst ${new URL(endpoint).hostname}: ${err instanceof WebPushError ? err.statusCode : 'keine Antwort'}`,
      );
    }
  };
}

const shorten = (text: string) => {
  const line = text.replaceAll(/\s+/g, ' ').trim();
  return line.length > BODY_MAX ? `${line.slice(0, BODY_MAX - 1).trimEnd()}…` : line;
};
/** Verdecktes bleibt auch auf dem Sperrbildschirm verdeckt. */
const plainText = (blocks: TextBlock[]) =>
  blocks
    .flatMap(({ content }) => textLines(content))
    .map((line) => line.map((run) => (run.spoiler ? '…' : run.text)).join(''))
    .join(' ');
const localeOf = (user: { locale: string }) => (user.locale === 'en' ? 'en' : 'de');

const texts = {
  de: {
    reply: (name: string) => `${name} hat dir geantwortet`,
    comment: (name: string, title: string) =>
      title ? `${name} hat «${title}» kommentiert` : `${name} hat deinen Beitrag kommentiert`,
    someone: 'Jemand',
    live: (name: string) => `${name} ist jetzt live`,
    attachment: 'Anhang',
    paid: (amount: string) => `Bezahlte Nachricht, ${amount}`,
    call: (title: string, time: string) => `${title} beginnt um ${time}`,
  },
  en: {
    reply: (name: string) => `${name} replied to you`,
    comment: (name: string, title: string) =>
      title ? `${name} commented on “${title}”` : `${name} commented on your post`,
    someone: 'Someone',
    live: (name: string) => `${name} is live now`,
    attachment: 'Attachment',
    paid: (amount: string) => `Paid message, ${amount}`,
    call: (title: string, time: string) => `${title} starts at ${time}`,
  },
};

interface Notice extends PushText {
  user_id: string;
  creator_id: string;
  /** Art in `notification_prefs`. */
  pref: string;
}

/** Text und Ziel je Art. Ergibt null, wenn sich der Anlass inzwischen erledigt hat. */
const notices: {
  [K in PushJob['kind']]: (db: Db, job: Extract<PushJob, { kind: K }>) => Promise<Notice | null>;
} = {
  async football(db, { id }) {
    // Push text is deliberately neutral, even if the subscriber has read ahead.
    // Check both the live event and explicit book/topic consent at delivery.
    const [row] = await db.$queryRaw<
      { user_id: string; creator_id: string; locale: string }[]
    >`select r.user_id,b.creator_id,u.locale
      from fm_notices n join fm_readers r using(user_id,book_id) join users u on u.id=r.user_id and u.status='active'
      join fm_books b on b.id=r.book_id join fm_studios st on st.creator_id=b.creator_id and st.enabled
      join creators c on c.id=b.creator_id and c.status='published'
      where n.id=${id}::uuid and n.read_at is null and not r.blocked and n.kind=any(r.topics) and 'push'=any(r.topics)
      and exists(select 1 from feature_flags where key='football' and enabled)
      and exists(select 1 from fm_snapshots s where s.book_id=n.book_id and s.withdrawn_at is null and s.release_at<=now() and (
      (n.kind='edition' and 'edition-'||s.lineage=n.event_key) or
      (s.episode<=r.episode and (
       (n.kind='digest' and s.release_at>=greatest(r.arrived_at,((case when n.kind='digest' then substring(n.event_key from 8)::date end)-7)::timestamptz) and s.release_at<(case when n.kind='digest' then substring(n.event_key from 8)::date end)) or
       (n.kind='result' and exists(select 1 from fm_rounds o join fm_snapshots a on a.id=o.snapshot_id and a.withdrawn_at is null and a.release_at<=now() and a.episode<=r.episode
           where o.id::text=n.event_key and o.book_id=b.id and o.resolved_id=s.id and o.published_at<=now())) or
       (n.kind='sponsor' and exists(select 1 from fm_seats p join fm_rounds o on o.id=p.round_id where 'sponsor-'||p.id=n.event_key and p.status='active' and p.until_at>now() and p.user_id=r.user_id and o.snapshot_id=s.id))
      ))))`;
    if (!row) return null;
    const texts: Record<string, string> = {
      de: 'In deinem Vereinsheft gibt es Neuigkeiten.',
      en: 'There is news in your club magazine.',
      es: 'Hay novedades en tu revista del club.',
      fr: 'Du nouveau dans ton magazine du club.',
      it: 'Ci sono novità nella rivista del club.',
      nl: 'Er is nieuws in je clubblad.',
      pt: 'Há novidades na revista do clube.',
    };
    return {
      user_id: row.user_id,
      creator_id: row.creator_id,
      pref: 'new_post',
      tag: 'football-' + id,
      title: 'Ovateo',
      body: texts[row.locale] ?? texts.en!,
      path: '/mein-heft',
    };
  },
  async new_post(db, { id, user_id }) {
    const post = await db.posts.findFirst({
      where: { id, status: 'published', deleted_at: null, creators: { status: 'published' } },
      include: { creators: true },
    });
    const [access] = await db.$queryRaw<{ ok: boolean }[]>`
      select can_access(${user_id}::uuid, 'post', ${id}::uuid) and exists (
        select 1 from follows f join posts p on p.creator_id = f.creator_id
        where p.id = ${id}::uuid and f.user_id = ${user_id}::uuid and f.unfollowed_at is null) as ok`;
    if (!post || !access?.ok) return null;
    return {
      user_id,
      creator_id: post.creator_id,
      pref: 'new_post',
      title: post.creators.name,
      body: post.title,
      path: `/c/${post.creators.handle}/beitrag/${post.slug}`,
      tag: `post-${id}`,
    };
  },

  async comment_reply(db, job) {
    const found = await loadReply(db, job);
    if (!found) return null;
    const { reply, post, creator, person, name } = found;
    return {
      user_id: person.id,
      creator_id: creator.id,
      pref: 'comment_reply',
      title: texts[localeOf(person)].reply(name),
      body: reply.body,
      path: `/c/${creator.handle}/beitrag/${post.slug}#kommentare`,
      tag: `kommentar-${reply.id}`,
    };
  },

  async community(db, { id }) {
    const found = await loadCommunityNotice(db, id);
    if (!found) return null;
    const { creator, person, thread, blocks, text, path } = found;
    return {
      user_id: person.id,
      creator_id: creator.id,
      pref: 'community',
      title: text.subject,
      body: plainText(blocks) || thread.title,
      path: `/c/${creator.handle}${path}`,
      tag: `thema-${thread.id}`,
    };
  },

  /** Für den Creator. Von mehreren Kommentaren zum selben Beitrag meldet sich nur der erste, bis er sie gesehen hat. */
  async post_comment(db, { id }) {
    const notice = await db.community_notices.findFirst({
      where: {
        id,
        read_at: null,
        creators: { status: { not: 'deleted' } },
        comments: { deleted_at: null, status: { not: 'blocked' }, posts: { deleted_at: null } },
      },
      include: {
        creators: true,
        users_community_notices_user_idTousers: true,
        users_community_notices_actor_user_idTousers: true,
        comments: { include: { posts: true } },
      },
    });
    const comment = notice?.comments;
    if (!comment) return null;
    const { creators: creator, users_community_notices_user_idTousers: person, user_id } = notice;
    const { posts: post } = comment;
    const earlier = await db.community_notices.count({
      where: {
        user_id,
        kind: 'post_comment',
        read_at: null,
        id: { lt: id },
        comments: { post_id: post.id, deleted_at: null },
      },
    });
    if (earlier) return null;
    const t = texts[localeOf(person)];
    const name = notice.users_community_notices_actor_user_idTousers?.display_name ?? t.someone;
    return {
      user_id,
      creator_id: creator.id,
      pref: 'post_comment',
      title: t.comment(name, post.title),
      body: comment.body || t.attachment,
      path: `/c/${creator.handle}/beitrag/${post.slug}#kommentare`,
      tag: `kommentare-${post.id}`,
    };
  },

  async message(db, { id }) {
    const message = await db.messages.findFirst({
      where: {
        id,
        status: 'sent',
        deleted_at: null,
        conversations: { blocked_at: null, creators: { status: 'published' } },
      },
      include: {
        conversations: {
          include: { creators: { include: { users_creators_owner_user_idTousers: true } }, users: true },
        },
        paid_messages_paid_messages_creator_id_message_idTomessages: { include: { orders: true } },
      },
    });
    if (!message) return null;
    const { creators: creator, users: fan, id: talk, user_read_at, creator_read_at } = message.conversations;
    const { from_creator } = message;
    const read = from_creator ? user_read_at : creator_read_at;
    if (read && read >= message.created_at) return null;
    const paid = message.paid_messages_paid_messages_creator_id_message_idTomessages;
    if (paid && paid.status !== 'awaiting_reply') return null;
    const person = from_creator ? fan : creator.users_creators_owner_user_idTousers;
    const t = texts[localeOf(person)];
    const text = message.body || t.attachment;
    return {
      user_id: person.id,
      creator_id: creator.id,
      pref: from_creator ? 'message' : 'creator_tasks',
      title: from_creator ? creator.name : (fan.display_name ?? 'Fan'),
      body: paid
        ? `${t.paid(money(paid.orders.total_minor, paid.orders.currency, localeOf(person)))}: ${text}`
        : text,
      path: `${from_creator ? '/postfach' : '/studio/postfach'}/${talk}`,
      tag: `gespraech-${talk}`,
    };
  },

  async call(db, { id, user_id }) {
    const call = await db.bookings.findFirst({
      where: { id, status: 'booked', starts_at: { gt: new Date() } },
      include: { creators: { include: { users_creators_owner_user_idTousers: true } }, users: true },
    });
    if (!call) return null;
    const { creators: creator, users: fan } = call;
    const forFan = fan.id === user_id;
    const person = forFan ? fan : creator.users_creators_owner_user_idTousers;
    if (person.id !== user_id) return null;
    return {
      user_id,
      creator_id: creator.id,
      pref: forFan ? 'message' : 'creator_tasks',
      title: forFan ? creator.name : (fan.display_name ?? 'Fan'),
      body: texts[localeOf(person)].call(call.title, toLocal(call.starts_at, person.time_zone).time),
      path: `${forFan ? '/calls' : '/studio/calls'}/${id}`,
      tag: `call-${id}`,
    };
  },
  async group_session(db, { id, user_id }) {
    const session = await db.group_sessions.findFirst({
      where: { id, status: 'published', starts_at: { gt: new Date() } },
      include: {
        creators: { include: { users_creators_owner_user_idTousers: true } },
        group_seats: { where: { user_id, status: 'booked' }, include: { users: true } },
      },
    });
    if (!session) return null;
    const { creators: creator } = session;
    const owner = creator.users_creators_owner_user_idTousers;
    const fan = session.group_seats[0]?.users;
    const person = fan ?? (owner.id === user_id ? owner : null);
    if (!person) return null;
    return {
      user_id,
      creator_id: creator.id,
      pref: fan ? 'message' : 'creator_tasks',
      title: creator.name,
      body: texts[localeOf(person)].call(session.title, toLocal(session.starts_at, person.time_zone).time),
      path: `${fan ? '/calls/gruppe' : '/studio/calls/gruppen'}/${id}`,
      tag: `session-${id}`,
    };
  },
  async live(db, { id, user_id }) {
    const creator = Prisma.sql`${id}::uuid`;
    const [streams, [person], page] = await Promise.all([
      liveChannels(db, id),
      db.$queryRaw<{ locale: string }[]>`select u.locale ${liveFans(creator)} and u.id = ${user_id}::uuid`,
      db.creators.findUnique({ where: { id } }),
    ]);
    if (!streams.length || !person || !page) return null;
    const platforms = [...new Set(streams.map((s) => PLATFORM_NAMES[s.platform as Platform]))].join(', ');
    const title = streams.find((s) => s.live_title)?.live_title;
    return {
      user_id,
      creator_id: id,
      pref: 'live',
      title: texts[localeOf(person)].live(page.name),
      body: title ? `${title} · ${platforms}` : platforms,
      path: `/c/${page.handle}`,
      tag: `live-${id}`,
    };
  },
};

/** Ob jemand diese Art auf dem Gerät will. Die Einstellung für den Creator geht der Vorgabe für alle vor. */
const wanted = (user: Prisma.Sql, creator: Prisma.Sql, kind: string) => Prisma.sql`
  coalesce((
    select n.push_enabled from notification_prefs n
    where n.user_id = ${user} and n.kind = ${kind} and (n.creator_id = ${creator} or n.creator_id is null)
    order by n.creator_id nulls last limit 1
  ), true)`;
/** Geräte einer Person, solange sie dort angemeldet ist. */
const devices = (user: Prisma.Sql) => Prisma.sql`
  from push_subscriptions s
  join sessions x on x.id = s.session_id and x.revoked_at is null and x.expires_at > now()
  join users u on u.id = s.user_id and u.status = 'active'
  where s.user_id = ${user}`;

/**
 * Schickt eine Mitteilung an alle Geräte der Person. Scheitert eines, versucht es die Warteschlange für alle nochmals;
 * auf den übrigen ersetzt `tag` dann die Mitteilung, statt eine zweite zu zeigen.
 */
export async function sendPushNotice({ db, push }: { db: Db; push: SendPush | null }, data: unknown) {
  if (!push) return 'off';
  const job = pushJob.parse(data);
  const notice = await (notices[job.kind] as (db: Db, job: PushJob) => Promise<Notice | null>)(db, job);
  if (!notice) return 'obsolete';
  const { user_id, creator_id, pref, title, body, path, tag } = notice;
  const user = Prisma.sql`${user_id}::uuid`;
  const targets = await db.$queryRaw<(PushTarget & { id: string })[]>`
    select s.id, s.endpoint, s.p256dh, s.auth ${devices(user)}
      and (${!['creator_tasks', 'post_comment'].includes(pref)} or s.endpoint not like 'apns://%' or s.endpoint like 'apns://%/mac/%')
      and ${wanted(user, Prisma.sql`${creator_id}::uuid`, pref)}`;
  if (!targets.length) return 'obsolete';
  const results = await Promise.allSettled(
    targets.map((target) => push(target, { title, body: shorten(body), path, tag })),
  );
  const gone = targets.filter((_, i) => {
    const result = results[i]!;
    return result.status === 'fulfilled' && result.value === 'gone';
  });
  if (gone.length)
    await db.push_subscriptions.deleteMany({
      where: { OR: gone.map(({ id, endpoint }) => ({ id, endpoint })) },
    });
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
  return 'sent';
}

/** So viele Aufträge gehen auf einmal in die Warteschlange. */
const BATCH = 500;

/**
 * Meldet erschienene Beiträge allen, die dem Creator folgen, den Beitrag lesen dürfen und ein Gerät dafür haben. Was
 * älter als ein Tag ist, etwa nach einem Ausfall, meldet niemand mehr.
 */
export async function queuePostPushes(db: Db, add: (jobs: PushJob[]) => Promise<unknown>) {
  const posts = await db.posts.findMany({
    where: {
      status: 'published',
      push_sent_at: null,
      deleted_at: null,
      published_at: { gt: new Date(Date.now() - 24 * 3600_000), lte: new Date() },
      creators: { status: 'published' },
    },
    select: { id: true, creator_id: true },
    orderBy: { published_at: 'asc' },
  });
  for (const { id, creator_id } of posts) {
    const creator = Prisma.sql`${creator_id}::uuid`;
    const people = await db.$queryRaw<{ user_id: string }[]>`
      select f.user_id from follows f join creators c on c.id = f.creator_id
      where f.creator_id = ${creator} and f.unfollowed_at is null and f.user_id <> c.owner_user_id
        and exists (select 1 ${devices(Prisma.sql`f.user_id`)})
        and ${wanted(Prisma.sql`f.user_id`, creator, 'new_post')}
        and can_access(f.user_id, 'post', ${id}::uuid)`;
    for (let i = 0; i < people.length; i += BATCH)
      await add(people.slice(i, i + BATCH).map(({ user_id }) => ({ kind: 'new_post', id, user_id })));
    await db.posts.update({ where: { id }, data: { push_sent_at: new Date() } });
  }
  return posts.length;
}

/** Meldet einen neuen Stream allen, die folgen oder Mitglied sind und ein Gerät dafür haben (SA-4). */
export async function queueLivePushes(
  db: Db,
  creator_id: string,
  add: (jobs: PushJob[]) => Promise<unknown>,
) {
  const creator = Prisma.sql`${creator_id}::uuid`;
  const people = await db.$queryRaw<{ user_id: string }[]>`
    select p.id as user_id from (select u.id ${liveFans(creator)}) p
    where exists (select 1 ${devices(Prisma.sql`p.id`)}) and ${wanted(Prisma.sql`p.id`, creator, 'live')}`;
  for (let i = 0; i < people.length; i += BATCH)
    await add(people.slice(i, i + BATCH).map(({ user_id }) => ({ kind: 'live', id: creator_id, user_id })));
}

export async function queueFootballPushes(db: Db, enqueue: (jobs: PushJob[]) => Promise<unknown>) {
  const batch = await db.$queryRaw<
    { id: string; send: boolean }[]
  >`select n.id,coalesce(not r.blocked and n.kind=any(r.topics) and 'push'=any(r.topics) and n.created_at>now()-interval '24 hours',false) as send
 from fm_notices n left join fm_readers r using(book_id,user_id)
 where n.push_queued_at is null and n.read_at is null order by n.created_at,n.id limit 250`;
  const jobs = batch.filter((n) => n.send).map(({ id }) => ({ kind: 'football' as const, id }));
  if (jobs.length) await enqueue(jobs);
  // BullMQ's job ID is the notice ID, so retrying an interrupted batch is safe.
  if (batch.length)
    await db.fm_notices.updateMany({
      where: { id: { in: batch.map((n) => n.id) }, push_queued_at: null },
      data: { push_queued_at: new Date() },
    });
}
