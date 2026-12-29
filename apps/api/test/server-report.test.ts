import { execFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { serverReport, serverWarnings } from '@aera/core/server-report';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, createHarness, type Harness } from './harness';
import { signInStaff } from './staff';

const run = promisify(execFile);
const SCRIPT = fileURLToPath(new URL('../../../deploy/vps/server-bericht.py', import.meta.url));

/** Zeilen, wie sie in den Logs stehen. Nichts davon darf den Server so verlassen. */
const LOG = [
  { level: 30, msg: 'request completed' },
  {
    level: 50,
    queue: 'email',
    msg: 'Auftrag gescheitert',
    err: { type: 'MailError', message: 'Resend lehnt lea.muster@example.com ab\n  at send (/app/x.js)' },
  },
  {
    level: 50,
    queue: 'email',
    msg: 'Auftrag gescheitert',
    err: { type: 'MailError', message: 'Resend lehnt noah@example.org ab' },
  },
  {
    level: 50,
    msg: 'Unerwarteter Fehler',
    err: {
      type: 'Error',
      code: 'P2002',
      message:
        "Schlüssel sk_live_51HxAbCdEfGhIjKl von 203.0.113.9 bei https://x.example/?token=abc für 'Lea Muster', Konto 756123456789",
    },
  },
]
  .map((entry) => `2026-12-23T10:00:00.123456789Z ${JSON.stringify(entry)}`)
  .concat('2026-12-23T10:00:01.5Z  ⨯ TypeError: Seite von "Lea Muster" fehlt', '2026-12-23T10:00:02Z ok');

const DOCKER = `#!/bin/sh
case "$1 $2" in
  'stats '*) echo '{"Name":"aera-api","CPUPerc":"3.20%","MemUsage":"310.5MiB / 7.6GiB"}' ;;
  'system '*) printf '%s\\n' '{"Type":"Images","Size":"12.5GB"}' '{"Type":"Volumes","Size":"9GB"}' '{"Type":"Build Cache","Size":"500MB"}' ;;
  'inspect '*)
    if [ "$3" = image ]; then echo '[{"RepoTags":["anderes:1","aera-app:ba9deb5"]}]'; exit; fi
    [ "$4" = aera-api ] || exit 1
    echo '[{"Image":"sha256:1","Created":"2026-12-23T08:59:00.1Z","RestartCount":2,"State":{"Running":true,"Restarting":false,"StartedAt":"2026-12-23T09:00:00.123456789Z","Health":{"Status":"healthy"}}}]' ;;
  'logs '*) [ "$7" = aera-api ] && cat "$(dirname "$0")/log" ;;
esac
`;

/** Der Cron ist gescheitert, die Sicherung lief durch. */
const SYSTEMCTL = `#!/bin/sh
case "$2" in
  aera-cron.service) printf 'Result=exit-code\\nExecMainStatus=1\\nExecMainExitTimestamp=@1798000000\\n' ;;
  *) printf 'Result=success\\nExecMainStatus=0\\nExecMainExitTimestamp=\\n' ;;
esac
`;

let dir: string;
let file: string;
let env: NodeJS.ProcessEnv;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'bericht-'));
  file = join(dir, 'aus', 'server.json');
  await mkdir(join(dir, 'bin'));
  // Feste Messwerte, damit die Tests auch ohne Linux und unabhängig von der Auslastung laufen.
  await mkdir(join(dir, 'proc'));
  await writeFile(join(dir, 'proc', 'stat'), 'cpu 10 0 10 80 0 0 0 0');
  await writeFile(join(dir, 'proc', 'meminfo'), 'MemTotal: 4096 kB\nMemAvailable: 2048 kB\n');
  await writeFile(join(dir, 'proc', 'uptime'), '300 120');
  await writeFile(join(dir, 'bin', 'du'), '#!/bin/sh\necho 1024\n', { mode: 0o755 });
  await writeFile(join(dir, 'bin', 'docker'), DOCKER);
  await chmod(join(dir, 'bin', 'docker'), 0o755);
  await writeFile(join(dir, 'bin', 'systemctl'), SYSTEMCTL);
  await chmod(join(dir, 'bin', 'systemctl'), 0o755);
  await mkdir(join(dir, 'sicherungen', '20261222T023000Z', 'medien'), { recursive: true });
  await mkdir(join(dir, 'sicherungen', '20261223T023000Z', 'medien'), { recursive: true });
  await mkdir(join(dir, 'sicherungen', '.unfertig-20261224T023000Z'));
  await writeFile(join(dir, 'bin', 'log'), `${LOG.join('\n')}\n`);
  env = {
    PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
    PROC_ORDNER: join(dir, 'proc'),
    BERICHT_ORDNER: join(dir, 'aus'),
    ZUSTAND_ORDNER: join(dir, 'zustand'),
    CONTAINER: 'api=aera-api worker=aera-worker',
    SICHERUNGEN: join(dir, 'sicherungen'),
    SICHERUNG_DIENST: 'aera-sicherung.service',
    CRON_DIENST: 'aera-cron.service',
    IMAGE: 'aera-app',
    ORDNER: `media=${join(dir, 'bin')}`,
  };
});
afterAll(() => rm(dir, { recursive: true }));
const read = async () => serverReport.parse(JSON.parse(await readFile(file, 'utf8')));

describe('Skript auf dem Server', () => {
  it('schreibt einen Bericht im vereinbarten Format', async () => {
    await run(SCRIPT, { env });
    // Der Prozessor lässt sich erst im Vergleich mit dem letzten Lauf messen.
    expect((await read()).history).toEqual([]);
    await writeFile(join(dir, 'proc', 'stat'), 'cpu 20 0 10 90 0 0 0 0');
    await run(SCRIPT, { env });

    const report = await read();
    expect(report.host.cpu_percent).toBe(50);
    expect(report.history).toHaveLength(1);
    expect(report.usage).toEqual([
      { name: 'media', bytes: expect.any(Number) },
      { name: 'images', bytes: 13_000_000_000 },
    ]);
    expect(report.services).toEqual([
      {
        name: 'api',
        running: true,
        healthy: true,
        restarts: 2,
        started_at: '2026-12-23T09:00:00Z',
        cpu_percent: 3.2,
        memory: Math.floor(310.5 * 1024 ** 2),
      },
      expect.objectContaining({ name: 'worker', running: false }),
    ]);
    expect(report.backup).toEqual({ at: '2026-12-23T02:30:00Z', ok: true, media: true });
    expect(report.cron).toEqual({ at: '2026-12-23T04:26:40Z', ok: false });
    expect(report.release).toEqual({ at: '2026-12-23T08:59:00Z', commit: 'ba9deb5' });
  });

  it('nennt Fehler ohne Angaben zu Personen und ohne Geheimnisse', async () => {
    await rm(join(dir, 'zustand'), { recursive: true });
    // Alte Einträge fallen weg, darum mit der Uhrzeit von jetzt.
    const now = new Date().toISOString();
    await writeFile(join(dir, 'bin', 'log'), `${LOG.map((l) => l.replace(/^\S+/, now)).join('\n')}\n`);
    await run(SCRIPT, { env });
    const { errors } = await read();
    expect(errors.map((e) => [e.service, e.text, e.count])).toEqual(
      expect.arrayContaining([
        ['api', 'email MailError: Auftrag gescheitert: Resend lehnt ‹E-Mail› ab', 2],
        ['api', '⨯ TypeError: Seite von ‹…› fehlt', 1],
      ]),
    );
    expect(errors).toHaveLength(3);
    expect(JSON.stringify(errors)).not.toMatch(/Muster|example|sk_live|203\.0|token|756123/);
    expect(errors.find((e) => e.text.includes('P2002'))).toBeTruthy();
  });

  it('zählt denselben Fehler von Stripe zusammen, auch wenn die Nummer der Anfrage anders ist', async () => {
    await rm(join(dir, 'zustand'), { recursive: true });
    const lines = [
      'req_YOJkDFtAcUZjAd',
      'req_7aBcDeFgHiJkLm',
      'req_aBcDeFgHiJkLm7',
      'req_AbCdEfGhIjKlMn',
    ].map((id) => {
      const err = {
        type: 'StripeInvalidRequestError',
        code: 'property_expansion_max_depth',
        message: `Stripe: [${id}] You cannot expand more than 4 levels`,
      };
      return `${new Date().toISOString()} ${JSON.stringify({ level: 50, err, msg: err.message })}`;
    });
    await writeFile(join(dir, 'bin', 'log'), `${lines.join('\n')}\n`);
    await run(SCRIPT, { env });
    const { errors } = await read();
    expect(errors.map((e) => [e.text, e.count])).toEqual([
      [
        'StripeInvalidRequestError property_expansion_max_depth: Stripe: [‹…›] You cannot expand more than 4 levels',
        4,
      ],
    ]);
  });
});

describe('Warnungen', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  const base = serverReport.parse({
    version: 1,
    at: '2026-12-23T11:59:30Z',
    host: {
      started_at: '2026-12-01T00:00:00Z',
      cpus: 4,
      cpu_percent: 10,
      memory_total: 100,
      memory_used: 50,
      disk_total: 250e9,
      disk_used: 147e9,
      disk_free: 103e9,
    },
    usage: [],
    services: [],
    backup: { at: '2026-12-23T03:00:00Z', ok: true, media: true },
    cron: { at: '2026-12-23T03:00:00Z', ok: true },
    release: null,
    certificate_expires_at: '2027-03-01T00:00:00Z',
    errors: [],
    history: [],
  });
  const fine = { workers: 1, failed: 0, now };

  it('schweigt, wenn alles läuft', () => expect(serverWarnings(base, fine)).toEqual([]));

  it('nennt, was jemand anschauen sollte', () => {
    expect(
      serverWarnings(
        {
          ...base,
          host: { ...base.host, disk_free: 9e9, memory_used: 95 },
          backup: { at: '2026-12-21T03:00:00Z', ok: true, media: true },
          cron: { at: '2026-12-23T03:00:00Z', ok: false },
          certificate_expires_at: '2026-12-30T00:00:00Z',
        },
        { workers: 0, failed: 2, now },
      ),
    ).toEqual([
      'disk_full',
      'memory_low',
      'worker_down',
      'backup_old',
      'cron_failed',
      'certificate_ends',
      'jobs_failed',
    ]);
  });

  it('schliesst aus einem alten Bericht nichts über den Server', () => {
    const old = { ...base, at: '2026-12-23T11:00:00Z', host: { ...base.host, disk_free: 1 } };
    expect(serverWarnings(old, fine)).toEqual(['report_stale']);
    expect(serverWarnings(null, fine)).toEqual(['report_missing']);
  });
});

describe('GET /v1/admin/server', () => {
  let h: Harness;
  beforeAll(async () => {
    await run(SCRIPT, { env });
    h = await createHarness({
      reportFile: file,
      queues: {
        read: async () => ({
          workers: 1,
          queues: [{ name: 'email', waiting: 2, active: 1, failed: 1 }],
          failed: [{ queue: 'email', name: 'sign_in', failed_at: new Date() }],
        }),
        close: async () => {},
      },
    });
  });
  afterAll(() => h?.close());

  it('zeigt nach 15 Minuten nur die Referenzen offener Zahlungen und Versandaufträge', async () => {
    const since = new Date(Date.now() - 16 * 60_000);
    const data = { provider: 'stripe', type: 'refund.created', payload: { secret: 'privat' } };
    await h.db.webhook_events.createMany({
      data: [
        {
          ...data,
          event_id: 'evt_early',
          received_at: since,
          waiting_charge_id: 'ch_42',
          last_error: 'privat',
        },
        { ...data, event_id: 'evt_new' },
        { ...data, event_id: 'evt_done', status: 'processed', received_at: since, processed_at: since },
      ],
    });
    const job = await h.db.payment_notifications.create({
      data: { created_at: since, payload: { secret: 'privat' } },
    });
    const admin = await signInStaff(h, 'admin');
    const status = (await admin.request('GET', '/v1/admin/server')).json();
    expect(status.payment_issues).toEqual([
      { reference: 'evt_early', kind: 'refund.created', since: since.toISOString() },
      { reference: job.id, kind: 'notification', since: since.toISOString() },
    ]);
    expect(JSON.stringify(status)).not.toContain('privat');
  });

  it('zeigt Bericht und Warteschlangen nur Admins', async () => {
    const moderator = await signInStaff(h, 'moderator');
    expect(code(await moderator.request('GET', '/v1/admin/server'))).toEqual([403, 'role_required']);
    const admin = await signInStaff(h, 'admin');
    const status = (await admin.request('GET', '/v1/admin/server')).json();
    expect(status).toMatchObject({
      report: { version: 1 },
      queues: [{ name: 'email', waiting: 2 }],
      failed_jobs: [{ name: 'sign_in' }],
    });
    expect(status.warnings).toEqual(expect.arrayContaining(['service_down', 'jobs_failed']));

    await writeFile(file, '{"version":2}');
    const broken = (await admin.request('GET', '/v1/admin/server')).json();
    expect(broken).toMatchObject({ report: null, warnings: ['report_missing', 'jobs_failed'] });
  });
});
