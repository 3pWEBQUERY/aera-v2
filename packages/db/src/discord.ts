import { DiscordError, type Discord } from '@aera/core/discord';
import { Prisma, type Db, type DbLike } from './index';

/** Rollen bei Discord nach Stufe (C-5). API, Worker und Cron arbeiten auf demselben Weg damit. */

/** So viele Personen gleicht ein Lauf ab. Der Rest kommt in der nächsten Minute dran. */
const BATCH = 200;
const HOUR = 3600_000;
type Report = (err: unknown, id: string) => void;

interface Row {
  id: string;
  creator_id: string;
  guild_id: string;
  user_id: string | null;
  discord_user_id: string;
  given: string[];
  wanted: string[];
}

/** Rollen, die eine Person zu ihren laufenden Stufen bekommt, sortiert und jede einmal. */
const wantedRoles = (creator: Prisma.Sql, user: Prisma.Sql) => Prisma.sql`
  array(select distinct r.role_id from discord_role_mappings r
    join entitlements e on e.resource_type = 'tier' and e.resource_id = r.tier_id
    join users u on u.id = e.user_id and u.status = 'active'
    where r.creator_id = ${creator} and e.user_id = ${user}
      and e.revoked_at is null and e.starts_at <= now() and (e.ends_at is null or e.ends_at > now())
    order by 1)`;

export async function rolesFor(db: DbLike, creator_id: string, user_id: string) {
  const [row] = await db.$queryRaw<{ roles: string[] }[]>`
    select ${wantedRoles(Prisma.sql`${creator_id}::uuid`, Prisma.sql`${user_id}::uuid`)} as roles`;
  return row!.roles;
}

/** Der Bot ist weg. Der Creator sieht das im Studio und verbindet neu. */
export const disconnectServer = (db: DbLike, creator_id: string) =>
  db.discord_servers.updateMany({
    where: { creator_id },
    data: { status: 'disconnected', updated_at: new Date() },
  });

/**
 * Vergibt fehlende Rollen und nimmt überzählige weg, aber nur solche, die von uns kommen. Der Vergleich mit den
 * laufenden Stufen findet jede Änderung selbst, gleich ob jemand kauft, kündigt oder etwas geschenkt bekommt.
 */
export async function syncDiscord(
  db: Db,
  discord: Discord | null,
  report: Report,
  only?: { creator_id: string; user_id: string },
) {
  if (!discord) return;
  const wanted = wantedRoles(Prisma.sql`m.creator_id`, Prisma.sql`m.user_id`);
  const rows = await db.$queryRaw<Row[]>`
    select * from (
      select m.id, m.creator_id, s.guild_id, m.user_id, m.discord_user_id, m.role_ids as given, ${wanted} as wanted
      from discord_members m join discord_servers s on s.creator_id = m.creator_id
      where s.status = 'active' and (m.retry_at is null or m.retry_at <= now())
        ${only ? Prisma.sql`and m.creator_id = ${only.creator_id}::uuid and m.user_id = ${only.user_id}::uuid` : Prisma.empty}
    ) x where x.given <> x.wanted or x.user_id is null
    order by x.id limit ${BATCH}`;
  const gone = new Set<string>();
  for (const row of rows) {
    if (gone.has(row.creator_id)) continue;
    try {
      await syncMember(db, discord, row);
    } catch (err) {
      const problem = err instanceof DiscordError ? err.problem : 'other';
      // Discord bremst oder nimmt unser Token nicht: Weiterfragen macht es schlimmer.
      if (problem === 'later') return;
      if (problem === 'token') throw err;
      if (problem === 'server') {
        gone.add(row.creator_id);
        await disconnectServer(db, row.creator_id);
      } else {
        report(err, row.id);
        await db.discord_members.updateMany({
          where: { id: row.id },
          data: { retry_at: new Date(Date.now() + HOUR) },
        });
      }
    }
  }
}

async function syncMember(db: Db, discord: Discord, row: Row) {
  const { id, creator_id, guild_id, discord_user_id, wanted } = row;
  const given = new Set(row.given);
  const save = () =>
    db.discord_members.updateMany({ where: { id }, data: { role_ids: [...given].sort(), retry_at: null } });
  const failed = (role_id: string, failed_at: Date | null) =>
    db.discord_role_mappings.updateMany({ where: { creator_id, role_id }, data: { failed_at } });
  let refused: unknown;
  /** Ergibt false, wenn die Person nicht mehr auf dem Server ist. */
  const change = async (role: string, add: boolean) => {
    try {
      await (add ? discord.addRole : discord.removeRole)(guild_id, discord_user_id, role);
      if (add) given.add(role);
      else given.delete(role);
      await failed(role, null);
    } catch (err) {
      const problem = err instanceof DiscordError ? err.problem : 'other';
      if (problem === 'member') return false;
      // Gibt es die Rolle nicht mehr, ist sie auch nicht mehr wegzunehmen.
      if (problem === 'role' && !add) given.delete(role);
      else if (problem === 'role' || problem === 'forbidden') {
        await failed(role, new Date());
        refused = err;
      } else {
        await save();
        throw err;
      }
    }
    return true;
  };
  const steps = [
    ...wanted.filter((role) => !given.has(role)).map((role) => [role, true] as const),
    ...row.given.filter((role) => !wanted.includes(role)).map((role) => [role, false] as const),
  ];
  for (const [role, add] of steps)
    if (!(await change(role, add))) {
      // Wer gegangen ist, kommt über uns wieder hinein und bekommt die Rollen dann neu.
      await db.discord_members.deleteMany({ where: { id } });
      return;
    }
  await save();
  if (refused) throw refused;
  if (row.user_id === null) await db.discord_members.deleteMany({ where: { id, user_id: null } });
}

/** Nimmt jemanden nach dem Beitritt auf. Laufende Rollen vergibt der Abgleich neu, falls die Person zwischendurch weg war. */
export async function addDiscordMember(
  db: Db,
  { creator_id, user_id, discord_user_id }: { creator_id: string; user_id: string; discord_user_id: string },
) {
  const wanted = await rolesFor(db, creator_id, user_id);
  const where = { creator_id_discord_user_id: { creator_id, discord_user_id } };
  const known = await db.discord_members.findUnique({ where });
  await db.discord_members.upsert({
    where,
    create: { creator_id, user_id, discord_user_id },
    update: {
      user_id,
      retry_at: null,
      role_ids: known?.role_ids.filter((role) => !wanted.includes(role)) ?? [],
    },
  });
}

/** Trennt das Konto bei Discord. Die Rollen nimmt der Worker weg. */
export async function unlinkDiscord(tx: DbLike, user_id: string) {
  await tx.discord_accounts.deleteMany({ where: { user_id } });
  await tx.discord_members.updateMany({ where: { user_id }, data: { user_id: null, retry_at: null } });
}

/** Holt den Bot vom Server. Was Discord dazu sagt, hält das Trennen nicht auf. */
export async function releaseServer(
  discord: Discord | null,
  guild_id: string,
  report: (err: unknown) => void,
) {
  try {
    await discord?.leave(guild_id);
  } catch (err) {
    if (!(err instanceof DiscordError && err.problem === 'server')) report(err);
  }
}
