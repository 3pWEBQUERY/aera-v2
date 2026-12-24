import type { DomainProbe } from '@aera/core/dns';
import { domainUrl } from '@aera/core/domain';
import { creatorUrl } from '@aera/core/page';
import type { creators, custom_domains, Db, DbLike } from './index';

/** Eigene Domains (S-2): warten auf DNS, warten auf das Zertifikat, aktiv. API und Worker prüfen auf demselben Weg. */

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
/** So lange sucht der Worker von selbst nach den Einträgen. Danach hilft «Jetzt prüfen». */
const GIVE_UP = 7 * DAY;

/** Die älteste aktive Domain ist die Hauptadresse, bis sie wegfällt. */
export async function keepPrimary(db: Pick<Db, '$executeRaw'>, creatorId: string) {
  await db.$executeRaw`
    update custom_domains set is_primary = true
    where id = (select id from custom_domains where creator_id = ${creatorId}::uuid and status = 'active'
                order by activated_at, id limit 1)
      and not exists (select 1 from custom_domains where creator_id = ${creatorId}::uuid and is_primary)`;
}

export async function checkDomain(db: Db, probe: DomainProbe, domain: custom_domains): Promise<void> {
  const now = new Date();
  const dns = await probe.dns(domain.hostname, domain.verification_token);
  const save = async (data: Partial<custom_domains>) => {
    // Inzwischen gelöscht oder von einer anderen Prüfung weitergebracht, etwa über «Jetzt prüfen»: nichts mehr zu tun.
    const { count } = await db.custom_domains.updateMany({
      where: { id: domain.id, status: domain.status },
      data: { checked_at: now, ...data },
    });
    if (count) await keepPrimary(db, domain.creator_id);
  };
  if (dns === 'unknown') return save({});
  const active = domain.status === 'active';
  const problem = dns ?? ((await probe.certificate(domain.hostname)) ? null : 'certificate');
  if (!problem)
    return save({ status: 'active', activated_at: domain.activated_at ?? now, failure_reason: null });
  // Eine aktive Domain fällt erst weg, wenn auch die zweite Prüfung scheitert. Einmal kann ein Aussetzer sein.
  if (active && !domain.failure_reason) return save({ failure_reason: problem });
  if (problem === 'certificate')
    return save({ status: 'issuing_certificate', is_primary: false, failure_reason: null });
  const old = !active && now.getTime() - domain.created_at.getTime() > GIVE_UP;
  return save({ status: old ? 'failed' : 'pending_dns', is_primary: false, failure_reason: problem });
}

/** Läuft jede Minute. Neue Domains kommen jedes Mal dran, ruhende stündlich, aktive täglich. */
export async function checkDueDomains(db: Db, probe: DomainProbe) {
  const ago = (ms: number) => new Date(Date.now() - ms);
  const due = await db.custom_domains.findMany({
    where: {
      OR: [
        { status: 'issuing_certificate' },
        { status: 'pending_dns', created_at: { gt: ago(DAY) } },
        { status: 'pending_dns', OR: [{ checked_at: null }, { checked_at: { lt: ago(HOUR) } }] },
        { status: 'active', failure_reason: null, checked_at: { lt: ago(DAY) } },
        { status: 'active', failure_reason: { not: null }, checked_at: { lt: ago(HOUR) } },
      ],
    },
    orderBy: { checked_at: { sort: 'asc', nulls: 'first' } },
    take: 50,
  });
  // Zehn aufs Mal, damit eine langsame Domain die anderen nicht aufhält.
  for (let i = 0; i < due.length; i += 10)
    await Promise.all(due.slice(i, i + 10).map((domain) => checkDomain(db, probe, domain)));
}

/** Hauptadresse der Seite: die eigene Domain, sobald sie aktiv ist, sonst name.<Domain>. */
export async function siteUrl(db: DbLike, webOrigin: string, creator: Pick<creators, 'id' | 'handle'>) {
  const own = await db.custom_domains.findFirst({
    where: { creator_id: creator.id, is_primary: true, status: 'active' },
    select: { hostname: true },
  });
  return own ? domainUrl(webOrigin, own.hostname) : creatorUrl(webOrigin, creator.handle);
}
