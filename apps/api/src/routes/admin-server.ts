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
  const { env, queues, db } = app.ctx;

  /** Schema `ServerStatus`. */
  app.get('/admin/server', { config: { role: 'admin' } }, async (request) => {
    const cutoff = new Date(Date.now() - 15 * 60_000);
    const [report, status, events, deliveries] = await Promise.all([
      readReport(env.SERVER_REPORT_FILE, request.log),
      queues.read(),
      // Kein Payload, keine E-Mail und keine rohen Fehlermeldungen im Serverbericht.
      db.webhook_events.findMany({
        where: { provider: 'stripe', status: { not: 'processed' }, received_at: { lt: cutoff } },
        select: { event_id: true, type: true, received_at: true },
        orderBy: { received_at: 'desc' },
        take: 10,
      }),
      db.payment_notifications.findMany({
        where: { created_at: { lt: cutoff } },
        select: { id: true, created_at: true },
        orderBy: { created_at: 'desc' },
        take: 10,
      }),
    ]);
    const recent = status.failed.filter((job) => Date.now() - job.failed_at.getTime() < DAY);
    return {
      warnings: serverWarnings(report, { workers: status.workers, failed: recent.length }),
      report,
      workers: status.workers,
      queues: status.queues,
      failed_jobs: status.failed,
      payment_issues: [
        ...events.map((event) => ({ reference: event.event_id, kind: event.type, since: event.received_at })),
        ...deliveries.map((job) => ({ reference: job.id, kind: 'notification', since: job.created_at })),
      ],
    };
  });
}
