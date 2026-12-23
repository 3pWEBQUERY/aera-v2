import { z } from 'zod';

/** Was der Server über sich meldet (A-11). Schreibt deploy/vps/server-bericht.py, liest die API. */
const at = z.iso.datetime({ offset: true });
const bytes = z.number().int().min(0);
const percent = z.number().min(0).max(100);

/** Ergebnis eines Laufs, den der Server selbst anstösst: Sicherung oder tägliche Aufgaben. */
const run = z.object({ at, ok: z.boolean() });

export const serverReport = z.object({
  version: z.literal(1),
  at,
  host: z.object({
    started_at: at,
    cpus: z.number().int().min(1),
    /** Schnitt seit dem letzten Bericht; beim ersten noch leer. */
    cpu_percent: percent.nullable(),
    memory_total: bytes,
    memory_used: bytes,
    disk_total: bytes,
    disk_used: bytes,
    disk_free: bytes,
  }),
  /** Grösse einzelner Teile, einmal je Stunde gemessen. */
  usage: z.array(z.object({ name: z.string().max(40), bytes })).max(20),
  /** Null, wenn der Server die Dienste nicht abfragen konnte. */
  services: z
    .array(
      z.object({
        name: z.string().max(40),
        running: z.boolean(),
        /** Null, wenn der Dienst keine eigene Prüfung hat. */
        healthy: z.boolean().nullable(),
        restarts: z.number().int().min(0),
        started_at: at.nullable(),
        cpu_percent: z.number().min(0).nullable(),
        memory: bytes.nullable(),
      }),
    )
    .max(30)
    .nullable(),
  /** `media` fehlt, wenn der Platz dafür nicht reichte. */
  backup: run.extend({ media: z.boolean() }).nullable(),
  cron: run.nullable(),
  release: z.object({ at, commit: z.string().regex(/^[0-9a-f]{7,40}$/) }).nullable(),
  certificate_expires_at: at.nullable(),
  /** Neuste zuerst, gleiche zusammengefasst und ohne Angaben zu Personen. */
  errors: z
    .array(
      z.object({
        at,
        service: z.string().max(40),
        text: z.string().max(200),
        count: z.number().int().min(1),
      }),
    )
    .max(20),
  /** Ein Eintrag je Stunde, ältester zuerst. */
  history: z
    .array(z.object({ at, cpu_percent: percent, memory_percent: percent, disk_percent: percent }))
    .max(48),
});
export type ServerReport = z.infer<typeof serverReport>;

export const SERVER_WARNINGS = [
  'report_missing',
  'report_stale',
  'disk_full',
  'disk_low',
  'memory_low',
  'service_down',
  'worker_down',
  'backup_failed',
  'backup_old',
  'backup_partial',
  'cron_failed',
  'cron_old',
  'certificate_ends',
  'jobs_failed',
] as const;
export type ServerWarning = (typeof SERVER_WARNINGS)[number];

/** Der Bericht kommt jede Minute. */
export const REPORT_STALE_MS = 3 * 60_000;
const HOUR = 3600_000;
/** Sicherung und Aufgaben laufen täglich; zwei Stunden Spielraum. */
const DAILY_MS = 26 * HOUR;
/** Wie auf dem Server: Darunter geht eine E-Mail an die Admins, dann entfallen die Medien in der Sicherung. */
const DISK_LOW = 40e9;
const DISK_FULL = 15e9;
const CERTIFICATE_MS = 14 * 24 * HOUR;

/** Was jemand anschauen sollte, das Dringendste zuerst. Aus einem alten Bericht folgt nur, dass er alt ist. */
export function serverWarnings(
  report: ServerReport | null,
  { workers, failed, now = Date.now() }: { workers: number; failed: number; now?: number },
): ServerWarning[] {
  const found = new Set<ServerWarning>();
  if (!workers) found.add('worker_down');
  if (failed) found.add('jobs_failed');
  const age = (time: string) => now - Date.parse(time);
  if (!report) found.add('report_missing');
  else if (age(report.at) > REPORT_STALE_MS) found.add('report_stale');
  else {
    const { host, services, backup, cron, certificate_expires_at: ends } = report;
    if (host.disk_free < DISK_FULL) found.add('disk_full');
    else if (host.disk_free < DISK_LOW) found.add('disk_low');
    if (host.memory_used / host.memory_total > 0.9) found.add('memory_low');
    if (services?.some((service) => !service.running || service.healthy === false)) found.add('service_down');
    if (backup && !backup.ok) found.add('backup_failed');
    else if (backup && age(backup.at) > DAILY_MS) found.add('backup_old');
    else if (backup && !backup.media) found.add('backup_partial');
    if (cron && !cron.ok) found.add('cron_failed');
    else if (cron && age(cron.at) > DAILY_MS) found.add('cron_old');
    if (ends && Date.parse(ends) - now < CERTIFICATE_MS) found.add('certificate_ends');
  }
  return SERVER_WARNINGS.filter((key) => found.has(key));
}
