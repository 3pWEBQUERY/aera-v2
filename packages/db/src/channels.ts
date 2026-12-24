import { FROM_PARAM, REPORTING_PLATFORMS, type Platform } from '@aera/core/channels';
import {
  LiveNotEnabled,
  AccessLost,
  type Channels,
  type ChannelNotice,
  type Live,
  type PlatformClient,
  type ReportingClient,
  type Tokens,
} from '@aera/core/integrations';
import { creatorUrl } from '@aera/core/page';
import { recordChannelAlert } from './alerts';
import { Prisma, type creators, type Db, type DbLike, type integration_accounts } from './index';

/** Verknüpfte Kanäle (SA-1 bis SA-5). API, Worker und Cron arbeiten auf demselben Weg damit. */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Eine Meldung an Fans je Creator in dieser Zeit. Ein kurzer Abbruch oder ein zweiter Kanal löst keine neue aus. */
export const LIVE_NOTICE_HOURS = 12;
/** Twitch und Kick melden den Status selbst. Diese Prüfung holt nur nach, was verloren ging. */
const REPORTED_CHECK = 5 * MINUTE;
/** So lange nach einer Meldung kennt die Liste der Plattform den neuen Stream vielleicht noch nicht. */
const LIST_DELAY = 10 * MINUTE;
/** YouTube erlaubt 10'000 Abfragen am Tag. Der Rest bleibt für Verknüpfungen und «Jetzt prüfen». */
const YOUTUBE_DAILY = 8000;
const BATCH = 100;

type Account = integration_accounts;
type Report = (err: unknown, id: string) => void;

const client = (channels: Channels, platform: string): PlatformClient | undefined =>
  channels[platform as Platform];
const reporting = (channels: Channels, platform: string): ReportingClient | undefined =>
  platform === 'youtube' ? undefined : channels[platform as 'twitch' | 'kick'];
const subject = (account: Pick<Account, 'platform' | 'external_id'>) =>
  `${account.platform}:${account.external_id}`;

/** Verschlüsselte Tokens als Spalten der Zeile. */
export const sealedTokens = (
  platform: PlatformClient,
  account: Pick<Account, 'platform' | 'external_id'>,
  tokens: Tokens,
) => ({
  access_token_encrypted: platform.seal(subject(account), tokens.access),
  refresh_token_encrypted: tokens.refresh ? platform.seal(subject(account), tokens.refresh) : null,
  access_token_expires_at: tokens.expiresAt,
});

/** Nur Kanäle, deren Seite es noch gibt und die Streaming-Werkzeuge eingeschaltet hat. */
const inUse = {
  status: 'active',
  creators: {
    status: { in: ['draft', 'published'] },
    creator_features: { some: { feature: 'stream_tools', enabled: true } },
  },
} satisfies Prisma.integration_accountsWhereInput;

/** Der Zugang ist weg. Der Creator sieht das im Studio und verknüpft neu. */
export const disconnect = (db: DbLike, id: string) =>
  db.integration_accounts.updateMany({
    where: { id },
    data: {
      status: 'disconnected',
      live_started_at: null,
      live_title: null,
      live_video_id: null,
      updated_at: new Date(),
    },
  });

/**
 * Token des Creators, wenn nötig erneuert. Kick wechselt dabei auch das Token zum Erneuern; die Sperre auf der Zeile
 * verhindert, dass zwei Aufträge gleichzeitig erneuern und einer davon das gültige verliert.
 */
async function userToken(db: Db, channels: Channels, id: string): Promise<string> {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`select id from integration_accounts where id = ${id}::uuid for update`;
      const account = await tx.integration_accounts.findUniqueOrThrow({ where: { id } });
      const platform = client(channels, account.platform);
      if (!platform) throw new Error(`Zugangsdaten für ${account.platform} fehlen`);
      const open = (value: Uint8Array | null) => value && platform.open(subject(account), value);
      const access = open(account.access_token_encrypted);
      const expires = account.access_token_expires_at?.getTime() ?? Infinity;
      if (access && expires > Date.now() + MINUTE) return access;
      const refresh = open(account.refresh_token_encrypted);
      if (!refresh) throw new AccessLost('Kein Token zum Erneuern');
      const next = await platform.refresh(refresh);
      await tx.integration_accounts.update({ where: { id }, data: sealedTokens(platform, account, next) });
      return next.access;
    },
    { timeout: 20_000 },
  );
}

/** Führt etwas im Namen des Creators aus. Ein abgelehntes Token wird einmal erneuert, danach gilt der Kanal als getrennt. */
async function asCreator<T>(
  db: Db,
  channels: Channels,
  id: string,
  action: (access: string) => Promise<T>,
): Promise<T> {
  try {
    const access = await userToken(db, channels, id);
    try {
      return await action(access);
    } catch (err) {
      if (!(err instanceof AccessLost)) throw err;
    }
    await db.integration_accounts.updateMany({
      where: { id },
      data: { access_token_expires_at: new Date(0) },
    });
    return await action(await userToken(db, channels, id));
  } catch (err) {
    if (err instanceof AccessLost) await disconnect(db, id);
    throw err;
  }
}

/** Meldet einen Kanal an und frischt Name und Adresse auf. Läuft nach dem Verknüpfen und danach jede Stunde. */
export async function syncChannel(db: Db, channels: Channels, id: string) {
  const account = await db.integration_accounts.findUnique({ where: { id } });
  const platform = account && client(channels, account.platform);
  if (!platform || account.status !== 'active') return 'obsolete';
  // Zuerst festhalten, sonst hält ein Kanal mit Fehlern die übrigen auf.
  await db.integration_accounts.update({ where: { id }, data: { synced_at: new Date() } });
  const known = await asCreator(db, channels, id, (access) => platform.channels(access));
  const own = known.find((channel) => channel.external_id === account.external_id);
  if (own) {
    await db.integration_accounts.update({ where: { id }, data: { login: own.login, title: own.title } });
  }
  try {
    await reporting(channels, account.platform)?.subscribe(account.external_id, account.chat_enabled);
  } catch (err) {
    if (err instanceof AccessLost) await disconnect(db, id);
    throw err;
  }
  return 'synced';
}

/** Speichert den Live-Status, geprüft (`checked`) oder gemeldet. Eine Meldung ohne Titel lässt den bekannten stehen, solange derselbe Stream läuft. */
async function saveLive(db: DbLike, account: Account, live: Live | null, checked = true) {
  const known = account.live_started_at;
  if (
    checked &&
    !live &&
    known &&
    Date.now() - known.getTime() < LIST_DELAY &&
    account.platform !== 'youtube'
  )
    return;
  await db.integration_accounts.updateMany({
    where: { id: account.id, status: 'active' },
    data: {
      live_started_at: live && ((checked && known) || live.started_at),
      live_title: live && (live.title ?? (known ? account.live_title : null)),
      live_video_id: live && live.video_id,
      live_checked_at: new Date(),
    },
  });
}

/** Fragt den Live-Status eines Kanals sofort ab. */
export async function checkLive(db: Db, channels: Channels, account: Account) {
  const { id, external_id, platform } = account;
  const live =
    platform === 'youtube'
      ? await asCreator(db, channels, id, async (access) => (await channels.youtube?.live(access)) ?? null)
      : ((await reporting(channels, platform)?.live([external_id]))?.get(external_id) ?? null);
  await saveLive(db, account, live);
}

/** Läuft jede Minute: erneuert Abonnements und prüft, wer sendet. */
export async function checkChannels(db: Db, channels: Channels, webOrigin: string, report: Report) {
  const now = Date.now();
  const before = (ms: number) => ({ lt: new Date(now - ms) });
  const available = Object.keys(channels).filter((key) => channels[key as Platform]);

  // Twitch und Kick erreichen uns nur über HTTPS, also nie auf einem Entwicklungsrechner.
  if (webOrigin.startsWith('https://')) {
    const due = await db.integration_accounts.findMany({
      where: {
        ...inUse,
        platform: { in: available },
        OR: [{ synced_at: null }, { synced_at: before(HOUR) }],
      },
      select: { id: true },
      orderBy: { synced_at: { sort: 'asc', nulls: 'first' } },
      take: 20,
    });
    for (const { id } of due) await syncChannel(db, channels, id).catch((err) => report(err, id));
  }

  for (const platform of REPORTING_PLATFORMS) {
    const list = await db.integration_accounts.findMany({
      where: {
        ...inUse,
        platform,
        OR: [{ live_checked_at: null }, { live_checked_at: before(REPORTED_CHECK) }],
      },
      orderBy: { live_checked_at: { sort: 'asc', nulls: 'first' } },
      take: BATCH,
    });
    const service = channels[platform];
    if (!list.length || !service) continue;
    try {
      const live = await service.live(list.map((account) => account.external_id));
      for (const account of list) await saveLive(db, account, live.get(account.external_id) ?? null);
    } catch (err) {
      report(err, platform);
    }
  }

  if (channels.youtube) {
    const where = { ...inUse, platform: 'youtube' };
    const count = await db.integration_accounts.count({ where });
    const pause = Math.max(2, Math.ceil((count * 24 * 60) / YOUTUBE_DAILY)) * MINUTE;
    const list = await db.integration_accounts.findMany({
      where: { ...where, OR: [{ live_checked_at: null }, { live_checked_at: before(pause - MINUTE / 2) }] },
      orderBy: { live_checked_at: { sort: 'asc', nulls: 'first' } },
      take: BATCH,
    });
    for (let i = 0; i < list.length; i += 10)
      await Promise.all(
        list.slice(i, i + 10).map(async (account) => {
          try {
            await checkLive(db, channels, account);
          } catch (err) {
            if (err instanceof LiveNotEnabled) return saveLive(db, account, null);
            // Auch ein Fehler zählt als Prüfung, sonst verbraucht ein Kanal das Kontingent aller anderen.
            await db.integration_accounts.updateMany({
              where: { id: account.id },
              data: { live_checked_at: new Date() },
            });
            report(err, account.id);
          }
        }),
      );
  }
}

/** Gibt es zu einem Kanal nichts mehr zu melden, weil er getrennt oder ausgeschaltet ist? */
export const findChannel = (db: DbLike, platform: string, external_id: string) =>
  db.integration_accounts.findFirst({ where: { ...inUse, platform, external_id } });

/** Meldungen, deren Auftrag verloren ging. */
export const stuckNotices = (db: DbLike) =>
  db.integration_events.findMany({
    where: {
      processed_at: null,
      created_at: { lt: new Date(Date.now() - 2 * MINUTE), gt: new Date(Date.now() - 30 * MINUTE) },
    },
    select: { id: true },
    orderBy: { id: 'asc' },
    take: BATCH,
  });

export interface NoticeDeps {
  db: Db;
  channels: Channels;
  webOrigin: string;
  notifyAlert(creatorId: string, id: string): Promise<unknown>;
  /** Ergibt false, wenn diese Person dem Kanal eben erst gefolgt ist. */
  isNewFollow(person: string, eventId: string): Promise<boolean>;
}

/** Verarbeitet eine Meldung von Twitch oder Kick, je Zeile einmal. */
export async function processNotice(deps: NoticeDeps, id: string) {
  const { db, channels } = deps;
  const row = await db.integration_events.findUnique({
    where: { id },
    include: { integration_accounts: { include: { creators: true } } },
  });
  if (!row || row.processed_at) return 'obsolete';
  const { integration_accounts: account } = row;
  const notice = row.payload as ChannelNotice;
  const done = () => db.integration_events.update({ where: { id }, data: { processed_at: new Date() } });

  if (notice.kind === 'live') {
    await saveLive(
      db,
      account,
      { title: notice.title, video_id: null, started_at: new Date(notice.started_at) },
      false,
    );
  } else if (notice.kind === 'offline') {
    await saveLive(db, account, null, false);
  } else if (notice.kind === 'revoked') {
    // Vielleicht fehlt nur ein Abonnement. Das Anmelden stellt fest, ob der Zugang noch gilt, und trennt sonst.
    await syncChannel(db, channels, account.id).catch((err) => {
      if (!(err instanceof AccessLost)) throw err;
    });
  } else if (notice.kind === 'chat') {
    // Zuerst abschliessen: Lieber fehlt eine Antwort, als dass sie doppelt im Chat steht.
    await done();
    if (account.chat_enabled) {
      const text = `${account.chat_text} ${chatUrl(deps.webOrigin, account.creators, account.platform)}`;
      await asCreator(db, channels, account.id, async (access) =>
        reporting(channels, account.platform)?.say(access, account.external_id, text, notice.message_id),
      );
    }
    return 'answered';
  } else {
    // Wer mehrmals folgt und wieder entfolgt, erscheint nur einmal am Tag.
    if (
      notice.event === 'channel_follow' &&
      notice.user_id &&
      !(await deps.isNewFollow(`${account.id}:${notice.user_id}`, row.event_id))
    ) {
      await done();
      return 'repeated';
    }
    const alert = await recordChannelAlert(db, {
      creator_id: account.creator_id,
      integration_event_id: id,
      event: notice.event,
      platform: account.platform,
      display_name: notice.name,
      quantity: notice.count,
      message: notice.message,
    });
    if (alert) await deps.notifyAlert(account.creator_id, alert);
  }
  await done();
  return 'processed';
}

/** Adresse, die der Befehl im Chat nennt. Der Zusatz blendet Player anderer Plattformen aus. */
export const chatUrl = (webOrigin: string, creator: Pick<creators, 'handle'>, platform: string) => {
  const url = new URL(creatorUrl(webOrigin, creator.handle));
  url.searchParams.set(FROM_PARAM, platform);
  return url.href;
};

/** Meldet einen Kanal ab und gibt den Zugang zurück. Die Plattform darf das Trennen nicht verhindern. */
export async function releaseChannel(channels: Channels, account: Account, report: Report) {
  const platform = client(channels, account.platform);
  if (!platform) return;
  const open = (value: Uint8Array | null) => value && platform.open(subject(account), value);
  await reporting(channels, account.platform)
    ?.unsubscribe(account.external_id)
    .catch((err) => report(err, account.id));
  await platform
    .revoke({ access: open(account.access_token_encrypted), refresh: open(account.refresh_token_encrypted) })
    .catch((err) => report(err, account.id));
}

// ------------------------------------------------------------------ Mitteilung an Fans (SA-4)

/** Follower und Mitglieder von `c`, jede Person einmal. */
const fans = Prisma.sql`
  from creators c join users u on u.status = 'active' and u.id <> c.owner_user_id
  left join follows f on f.creator_id = c.id and f.user_id = u.id and f.unfollowed_at is null
  left join lateral (
    select true as member from entitlements e where e.creator_id = c.id and e.user_id = u.id and e.resource_type = 'tier'
      and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now()) limit 1
  ) m on true
  where c.status = 'published' and (f.user_id is not null or m.member)`;
/**
 * Wer per E-Mail erfährt, dass `c` live ist: Follower, die E-Mails zugestimmt haben, und Mitglieder. Die eigene
 * Einstellung geht vor, die für diesen Creator zuerst.
 */
export const liveAudience = Prisma.sql`${fans} and u.email is not null
    and not exists (select 1 from email_suppressions s where s.email = u.email)
    and coalesce((
      select n.email_enabled from notification_prefs n
      where n.user_id = u.id and n.kind = 'live' and (n.creator_id = c.id or n.creator_id is null)
      order by n.creator_id nulls last limit 1
    ), f.email_opt_in_at is not null or m.member)`;
/** Wer es auf seinen Geräten erfahren kann. Das Einschalten der Mitteilungen ist die Zustimmung. */
export const liveFans = (creator: Prisma.Sql) => Prisma.sql`${fans} and c.id = ${creator}`;

/**
 * Plant die Mitteilungen zu neuen Streams und ergibt die Aufträge. Ein Stream gilt erst nach zwei Minuten: So löst ein
 * kurzer Test keine E-Mails aus, und bei Twitch ist der Titel bekannt.
 */
export async function queueLiveNotices(
  db: Db,
  add: (ids: string[]) => Promise<unknown>,
  /** Reiht die Mitteilungen auf Geräte ein, sobald der Stream als gemeldet gilt. */
  push?: (creator_id: string) => Promise<unknown>,
) {
  const due = await db.$queryRaw<{ creator_id: string }[]>`
    select distinct a.creator_id from integration_accounts a join creators c on c.id = a.creator_id
    where a.status = 'active' and a.show_live and a.notify_fans and c.status = 'published'
      and a.live_started_at between now() - interval '3 hours' and now() - interval '2 minutes'
      and exists (select 1 from creator_features t where t.creator_id = c.id and t.feature = 'stream_tools' and t.enabled)
      and not exists (select 1 from integration_accounts o where o.creator_id = a.creator_id
        and o.notified_at > now() - make_interval(hours => ${LIVE_NOTICE_HOURS}))`;
  for (const { creator_id } of due) {
    const fresh = await db.$transaction(async (tx) => {
      const { count } = await tx.integration_accounts.updateMany({
        where: {
          creator_id,
          OR: [
            { notified_at: null },
            { notified_at: { lte: new Date(Date.now() - LIVE_NOTICE_HOURS * HOUR) } },
          ],
        },
        data: { notified_at: new Date() },
      });
      if (!count) return false;
      await tx.$executeRaw`
        insert into email_messages (creator_id, user_id, to_email, kind)
        select c.id, u.id, u.email, 'live' ${liveAudience} and c.id = ${creator_id}::uuid`;
      return true;
    });
    if (fresh) await push?.(creator_id);
  }
  // Auch, was ein abgebrochener Lauf stehen liess. Dieselbe Kennung reiht nichts doppelt ein.
  const waiting = await db.email_messages.findMany({
    where: { kind: 'live', status: 'queued', created_at: { gt: new Date(Date.now() - HOUR) } },
    select: { id: true },
  });
  for (let i = 0; i < waiting.length; i += 500)
    await add(waiting.slice(i, i + 500).map((message) => message.id));
  return due.length;
}

/** Kanäle, die eine Seite immer zeigt. Der Link stimmt auch, wenn die Plattform uns nicht mehr zulässt. */
export const shownChannels = (db: DbLike, creator_id: string) =>
  db.integration_accounts.findMany({ where: { creator_id, show_live: true }, orderBy: { id: 'asc' } });

/** Laufende Streams, die eine Seite zeigt. */
export const liveChannels = (db: DbLike, creator_id: string) =>
  db.integration_accounts.findMany({
    where: { ...inUse, creator_id, show_live: true, live_started_at: { not: null } },
    orderBy: { live_started_at: 'asc' },
  });
