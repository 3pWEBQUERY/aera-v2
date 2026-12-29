'use client';
import { formatLocale } from '@aera/core/translation';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { postDate, postTime } from '@/lib/post-time';
import type { ServerStatus, User } from '@/lib/types';
import { useLocale, useMessages } from '../i18n';
import { BarChart } from '../studio/chart';
import { Figures, useNumbers } from '../studio/stats';
import { AdminShell } from './shell';

const METRICS = ['cpu', 'memory', 'disk'] as const;
const RELOAD_MS = 60_000;
/** Darunter lohnt sich kein eigener Balken. */
const REST_MIN = 1e8;

/** Zustand des Servers (A-11). Nur ansehen. */
export function ServerPage({ user, status }: { user: User; status: ServerStatus }) {
  const { server: t } = useMessages();
  const locale = useLocale();
  const router = useRouter();
  const { number, percent } = useNumbers();
  const [metric, setMetric] = useState<(typeof METRICS)[number]>('cpu');
  const { report, warnings, queues, failed_jobs, payment_issues = [] } = status;

  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === 'visible' && router.refresh(), RELOAD_MS);
    return () => clearInterval(timer);
  }, [router]);

  const time = (at: string) => postTime(at, user.time_zone, locale);
  const tag = formatLocale(locale);
  const hour = (at: string, brief?: boolean) =>
    new Intl.DateTimeFormat(tag, {
      ...(!brief && { weekday: 'long' }),
      hour: '2-digit',
      minute: '2-digit',
      timeZone: user.time_zone,
    }).format(new Date(at));
  const share = (value: number) => percent(Math.round(value * 100));
  const size = (bytes: number) => {
    const [unit, by] =
      bytes >= 1e9
        ? (['gigabyte', 1e9] as const)
        : bytes >= 1e6
          ? (['megabyte', 1e6] as const)
          : (['kilobyte', 1e3] as const);
    const value = bytes / by;
    return new Intl.NumberFormat(tag, {
      style: 'unit',
      unit,
      maximumFractionDigits: value < 10 ? 1 : 0,
    }).format(value);
  };
  const result = (run: { ok: boolean } | null, good: string) => (!run ? '' : run.ok ? good : t.failed);
  const facts: [name: string, value: string, note: string][] = report
    ? [
        [
          t.backup,
          report.backup ? time(report.backup.at) : t.unknown,
          result(report.backup, report.backup?.media ? t.backupOk : t.backupPartial),
        ],
        [t.cron, report.cron ? time(report.cron.at) : t.unknown, result(report.cron, t.done)],
        [
          t.release,
          report.release?.commit.slice(0, 7) ?? t.unknown,
          report.release ? t.since(time(report.release.at)) : '',
        ],
        [
          t.certificate,
          report.certificate_expires_at
            ? postDate(report.certificate_expires_at, user.time_zone, locale)
            : t.unknown,
          t.certificateNote,
        ],
        [t.uptime, time(report.host.started_at), ''],
      ]
    : [];

  return (
    <AdminShell user={user} view="server">
      {warnings.length > 0 ? (
        <section className="notice server-warnings" aria-labelledby="warnings-title">
          <h2 id="warnings-title">{t.warnings}</h2>
          <ul>
            {warnings.map((key) => (
              <li key={key}>{t.warning[key]}</li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="notice good">{t.fine}</p>
      )}
      {report && (
        <>
          <p className="sub">{t.asOf(time(report.at))}</p>
          <Figures
            title={t.now}
            numbers={[
              [t.free, size(report.host.disk_free), t.ofTotal(size(report.host.disk_total))],
              [
                t.cpu,
                report.host.cpu_percent === null ? '–' : share(report.host.cpu_percent),
                t.cores(report.host.cpus),
              ],
              [t.memory, size(report.host.memory_used), t.ofTotal(size(report.host.memory_total))],
            ]}
          />
          <section className="panel" aria-labelledby="runs-title">
            <header>
              <h2 id="runs-title">{t.operation}</h2>
            </header>
            <ul className="rows server-rows">
              {facts.map(([name, value, note]) => (
                <li key={name}>
                  <span>
                    <strong>{name}</strong>
                    {note && <small>{note}</small>}
                  </span>
                  <span>{value}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="panel" aria-labelledby="load-title">
            <div className="topline">
              <h2 id="load-title">
                {t.load} <small>{t.perHour}</small>
              </h2>
              <div className="segments scroll" role="group" aria-labelledby="load-title">
                {METRICS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={key === metric}
                    onClick={() => setMetric(key)}
                  >
                    {t.metric[key]}
                  </button>
                ))}
              </div>
            </div>
            {report.history.length > 0 ? (
              <BarChart
                key={metric}
                bars={report.history.map((h) => ({ day: h.at, value: h[`${metric}_percent`] }))}
                weekly={false}
                label={`${t.metric[metric]} ${t.perHour}`}
                unit={1}
                format={share}
                hourly={hour}
              />
            ) : (
              <p className="nothing">{t.noHistory}</p>
            )}
          </section>
          <div className="halves">
            <Usage report={report} size={size} />
            <Services report={report} size={size} time={time} />
          </div>
        </>
      )}
      <section className="panel" aria-labelledby="queues-title">
        <header>
          <h2 id="queues-title">{t.queues}</h2>
          <p className="sub">{t.queuesNote}</p>
        </header>
        <div className="table-box server-table" tabIndex={0} role="region" aria-labelledby="queues-title">
          <table>
            <thead>
              <tr>
                <th scope="col">{t.name}</th>
                <th scope="col">{t.waiting}</th>
                <th scope="col">{t.active}</th>
                <th scope="col">{t.gone}</th>
              </tr>
            </thead>
            <tbody>
              {queues.map((queue) => (
                <tr key={queue.name}>
                  <th scope="row">{t.queue[queue.name]}</th>
                  <td>{number(queue.waiting)}</td>
                  <td>{number(queue.active)}</td>
                  <td>{number(queue.failed)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {payment_issues.length > 0 && (
          <>
            <h3 className="inner">{t.paymentIssues}</h3>
            <ul className="rows server-rows">
              {payment_issues.map((issue) => (
                <li key={issue.reference}>
                  <span>
                    <strong>{issue.kind === 'notification' ? t.paymentDelivery : issue.kind}</strong>
                    <small>
                      <code>{issue.reference}</code>
                    </small>
                  </span>
                  <time dateTime={issue.since}>{time(issue.since)}</time>
                </li>
              ))}
            </ul>
          </>
        )}
        {failed_jobs.length > 0 && (
          <>
            <h3 className="inner">{t.failedJobs}</h3>
            <ul className="rows server-rows">
              {failed_jobs.map((job, i) => (
                <li key={i}>
                  <span>
                    <strong>{t.queue[job.queue]}</strong>
                    <small>
                      <code>{job.name}</code>
                    </small>
                  </span>
                  <time dateTime={job.failed_at}>{time(job.failed_at)}</time>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {report && (
        <section className="panel" aria-labelledby="errors-title">
          <header>
            <h2 id="errors-title">{t.errors}</h2>
            <p className="sub">{t.errorsNote}</p>
          </header>
          {report.errors.length > 0 ? (
            <ul className="rows server-rows server-errors">
              {report.errors.map((error) => (
                <li key={`${error.service} ${error.text}`}>
                  <span>
                    <strong>{t.service[error.service] ?? error.service}</strong>
                    <small>
                      <code>{error.text}</code>
                    </small>
                  </span>
                  <span>
                    <time dateTime={error.at}>{time(error.at)}</time>
                    {error.count > 1 && <small>{t.times(error.count)}</small>}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="nothing">{t.noErrors}</p>
          )}
        </section>
      )}
    </AdminShell>
  );
}

type Report = NonNullable<ServerStatus['report']>;

function Usage({ report, size }: { report: Report; size: (bytes: number) => string }) {
  const { server: t } = useMessages();
  const known = report.usage.reduce((sum, part) => sum + part.bytes, 0);
  const rest = report.host.disk_used - known;
  const parts = [...report.usage].sort((a, b) => b.bytes - a.bytes);
  if (parts.length && rest > REST_MIN) parts.push({ name: 'rest', bytes: rest });
  const most = Math.max(1, ...parts.map((part) => part.bytes));
  return (
    <section className="panel" aria-labelledby="usage-title">
      <header>
        <h2 id="usage-title">{t.usage}</h2>
        <p className="sub">{t.usageNote}</p>
      </header>
      {parts.length > 0 ? (
        <ul className="shares">
          {parts.map(({ name, bytes }) => (
            <li key={name}>
              <span>{t.part[name] ?? name}</span>
              <b>{size(bytes)}</b>
              <i aria-hidden="true" style={{ width: `${(bytes / most) * 100}%` }} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="nothing">{t.noUsage}</p>
      )}
    </section>
  );
}

function Services({
  report,
  size,
  time,
}: {
  report: Report;
  size: (bytes: number) => string;
  time: (at: string) => string;
}) {
  const { server: t } = useMessages();
  return (
    <section className="panel" aria-labelledby="services-title">
      <header>
        <h2 id="services-title">{t.services}</h2>
      </header>
      {report.services ? (
        <ul className="rows server-rows">
          {report.services.map((service) => {
            const good = service.running && service.healthy !== false;
            const notes = [
              service.started_at && t.since(time(service.started_at)),
              service.memory !== null && size(service.memory),
              service.restarts > 0 && t.restarts(service.restarts),
            ].filter(Boolean);
            return (
              <li key={service.name}>
                <span>
                  <strong>{t.service[service.name] ?? service.name}</strong>
                  {notes.length > 0 && <small>{notes.join(' · ')}</small>}
                </span>
                <span className={good ? 'tag calm' : 'tag warn'}>
                  {good ? t.running : service.running ? t.unhealthy : t.down}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="nothing">{t.noServices}</p>
      )}
    </section>
  );
}
