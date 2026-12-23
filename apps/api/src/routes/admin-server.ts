import { readFile } from 'node:fs/promises';
import { serverReport, serverWarnings, type ServerReport } from '@aera/core/server-report';
import type { FastifyBaseLogger } from 'fastify';
import type { App } from '../plugins/validation';

const DAY = 24 * 3600_000;

/** Null, wenn der Server keinen Bericht schreibt oder er sich nicht lesen lässt. */
async function readReport(file: string | undefined, log: FastifyBaseLogger): Promise<ServerReport | null> {
  if (!file) return null;
  try {
    return serverReport.parse(JSON.parse(await readFile(file, 'utf8')));
  } catch (err) {
    log.warn({ err }, 'Bericht des Servers ist nicht lesbar');
    return null;
  }
}

/** Zustand des Servers (A-11). Nur ansehen; die Anwendung hat keinen Zugriff auf Docker oder das Betriebssystem. */
export async function adminServerRoutes(app: App) {
  const { db, env, queues } = app.ctx;

  /** Schema `ServerStatus`. */
  app.get('/admin/server', { config: { role: 'admin' } }, async (request) => {
    const [report, status, [size]] = await Promise.all([
      readReport(env.SERVER_REPORT_FILE, request.log),
      queues.read(),
      db.$queryRaw<{ bytes: bigint }[]>`select pg_database_size(current_database()) as bytes`,
    ]);
    const recent = status.failed.filter((job) => Date.now() - job.failed_at.getTime() < DAY);
    return {
      warnings: serverWarnings(report, { workers: status.workers, failed: recent.length }),
      report,
      workers: status.workers,
      database_bytes: Number(size!.bytes),
      queues: status.queues,
      failed_jobs: status.failed,
    };
  });
}
