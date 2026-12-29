import { isDemoCreator } from '@aera/core/demo';
import { toLocal } from '@aera/core/time';
import type { DbLike, creator_pilot } from '@aera/db';
import { z } from 'zod';
import { STATS_ZONE } from './daily';
import { pilotMilestones, testEmail, type PilotMilestones } from './pilot-milestones';
import { Problem } from './problem';

export const CAPACITY = 10;
export const day = (value: Date) => toLocal(value, STATS_ZONE).day;
const calendar = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null;
export const changed = () => new Problem(409, 'pilot_changed', 'Die Teilnahme hat sich geändert');
export const full = () => new Problem(409, 'pilot_full', 'Alle zehn Plätze sind belegt');
export const invalidDate = () => new Problem(422, 'pilot_date', 'Das Datum passt nicht zum Verlauf');

// Für die seltenen Änderungen einer einzigen Gruppe genügt eine gemeinsame Transaktionssperre.
// Sie schützt auch den Übergang von der Anmeldung zur Aufnahme vor gleichzeitigem Widerruf.
export async function lockPilot(tx: DbLike) {
  await tx.$executeRaw`select pg_advisory_xact_lock(hashtextextended('ovateo:creator-pilot', 0))`;
}

const testAddress = new RegExp(testEmail, 'i');

export async function eligible(db: DbLike, id: string, live: boolean) {
  if (isDemoCreator(id)) return false;
  // Auch der Hinweis im Studio nutzt diese Prüfung. Keine Profildaten dafür laden.
  const [entry] = await db.$queryRaw<{ id: string }[]>`
    select c.id from creators c join users u on u.id=c.owner_user_id
    where c.id=${id}::uuid and c.deleted_at is null and c.status in ('draft','published')
      and u.status='active' and u.deleted_at is null and not u.is_guest
      and u.email_verified_at is not null and (u.email::text ~* ${testEmail}) <> ${live}
      and not exists (select 1 from platform_roles p where p.user_id=u.id)
      and not exists (select 1 from deletion_requests r where r.user_id=u.id and r.status='scheduled')`;
  return !!entry;
}

export const snapshot = (m: PilotMilestones) => ({
  ...m,
  registered_at: m.registered_at.toISOString(),
  created_at: m.created_at.toISOString(),
  published_at: m.published_at?.toISOString() ?? null,
  first_sale_at: m.first_sale_at?.toISOString() ?? null,
});

const finalMetrics = z.strictObject({
  registered_at: z.iso.datetime(),
  created_at: z.iso.datetime(),
  published_at: z.iso.datetime().nullable(),
  first_sale_at: z.iso.datetime().nullable(),
  first_visit_on: z.iso.date().nullable(),
  access_ms: z.number().nonnegative().nullable(),
  payout_expected_on: z.iso.date().nullable(),
});

function summary(items: (ReturnType<typeof snapshot> & Pick<creator_pilot, 'stopped_at'>)[], now: Date) {
  // Erst vollständig beobachtete Zeitfenster vergleichen. Ein früher Ausstieg ist kein Misserfolg am Tag 30.
  function sold(days: number) {
    let total = 0,
      count = 0;
    for (const item of items) {
      const end = Date.parse(item.registered_at) + days * 86_400_000;
      if ((item.stopped_at ?? now).getTime() < end) continue;
      total++;
      if (item.first_sale_at && Date.parse(item.first_sale_at) <= end) count++;
    }
    return { count, total };
  }
  const access = items.flatMap(({ access_ms }) => (access_ms === null ? [] : [access_ms]));
  return {
    published_under_15m: items.filter(
      (i) => i.published_at && Date.parse(i.published_at) - Date.parse(i.registered_at) < 900_000,
    ).length,
    sold_7d: sold(7),
    sold_30d: sold(30),
    access_under_5s: { count: access.filter((ms) => ms <= 5000).length, total: access.length },
  };
}

export async function pilotOverview(db: DbLike, live: boolean) {
  const rows = await db.creator_pilot.findMany({
    where: { live, creators: { deleted_at: null } },
    orderBy: [{ enrolled_at: 'asc' }, { applied_at: 'asc' }, { id: 'asc' }],
    include: {
      creators: {
        select: {
          name: true,
          handle: true,
          users_creators_owner_user_idTousers: {
            select: { email: true, email_verified_at: true, status: true },
          },
        },
      },
      pilot_checkins: {
        select: { created_at: true, note: true },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      },
    },
  });
  const running = rows.filter((row) => row.enrolled_at && !row.stopped_at);
  const current = await pilotMilestones(
    db,
    running.map((row) => row.creator_id),
    live,
  );
  const now = new Date();
  const applications = rows.flatMap((row) => {
    const { name, handle, users_creators_owner_user_idTousers: owner } = row.creators;
    if (
      row.enrolled_at ||
      !row.applied_at ||
      !owner.email ||
      !owner.email_verified_at ||
      owner.status !== 'active' ||
      testAddress.test(owner.email) === live
    )
      return [];
    return [
      {
        id: row.id,
        creator_id: row.creator_id,
        name,
        handle,
        applied_at: row.applied_at,
        email: owner.email,
      },
    ];
  });
  const items = rows.flatMap((row) => {
    if (!row.enrolled_at) return [];
    const {
      id,
      revision,
      creator_id,
      blocker,
      stopped_at,
      enrolled_at,
      creators: { name, handle },
    } = row;
    const m = current.get(creator_id);
    if (!stopped_at && !m) return [];
    const metrics = stopped_at ? finalMetrics.parse(row.final_metrics) : snapshot(m!);
    const receipt = calendar(row.payout_received_on);
    // Eine vollständige Erstattung kann den ersten noch gültigen Verkauf verschieben.
    const valid = metrics.first_sale_at && receipt && receipt >= day(new Date(metrics.first_sale_at));
    return [
      {
        id,
        revision,
        creator_id,
        name,
        handle,
        enrolled_at,
        ...metrics,
        blocker,
        stopped_at,
        next_contact_on: calendar(row.next_contact_on),
        payout_received_on: valid ? receipt : null,
        checkins: row.pilot_checkins,
      },
    ];
  });
  return { live, now, items, applications, summary: summary(items, now) };
}
