'use client';
import { PERIOD_EXPORTS, type CreatorExport } from '@aera/core/exports';
import { toLocal } from '@aera/core/time';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { EXPORT_PERIODS, periodDays, type ExportPeriod } from '@/lib/income';
import type { Export } from '@/lib/types';
import { useArea } from '../area/area';
import { useMessages } from '../i18n';
import { useDay } from './member-parts';
import { Shell } from './shell';

const ORDER: CreatorExport[] = ['creator_full', 'content', 'members', 'revenue', 'accounting'];
/** Einem Teammitglied stehen nur die Zahlen zu, nicht die Daten der Seite (ST-9). */
const TEAM_ORDER: CreatorExport[] = ['revenue', 'accounting'];
const isOpen = (job?: Export) => job?.status === 'queued' || job?.status === 'running';

/** Daten als Datei mitnehmen (ST-5, ST-6). Von jeder Art zählt der neuste Export. */
export function Exports({ exports }: { exports: Export[] }) {
  const { exports: t, studio } = useMessages();
  const { refresh, data } = useArea();
  const { team } = data.user;
  const order = team ? TEAM_ORDER : ORDER;
  const latest = (kind: string) => exports.find((job) => job.kind === kind);
  const waiting = order.some((kind) => isOpen(latest(kind)));
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, [waiting, refresh]);
  return (
    <Shell
      view="settings"
      title={studio.exports}
      back={
        team
          ? { href: '/studio/einnahmen', label: studio.income }
          : { href: '/studio/einstellungen', label: studio.settings }
      }
    >
      <p className="sub">{t.intro}</p>
      <section className="panel" aria-label={t.list}>
        <ul className="rows inner-rows">
          {order.map((kind) => (
            <Row key={kind} kind={kind} job={latest(kind)} />
          ))}
        </ul>
      </section>
    </Shell>
  );
}

function Row({ kind, job }: { kind: CreatorExport; job?: Export }) {
  const { exports: t, payments } = useMessages();
  const { data, act, say } = useArea();
  const day = useDay();
  const [period, setPeriod] = useState<ExportPeriod>('all');
  const [busy, setBusy] = useState(false);
  const [title, text] = t.kind[kind] as [string, string];
  const open = busy || isOpen(job);
  const ready = job?.status === 'ready' && job.expires_at ? job : null;
  const create = async () => {
    const { from, to } = periodDays(period, toLocal(new Date(), data.user.time_zone).day);
    setBusy(true);
    await act(() => api('POST', '/exports', { kind, period_start: from, period_end: to }), t.started);
    setBusy(false);
  };
  const download = async (id: string) => {
    try {
      location.assign((await api<{ url: string }>('GET', `/exports/${id}/download`)).url);
    } catch {
      say(t.downloadFailed);
    }
  };
  return (
    <li className="between export">
      <div>
        <strong>{title}</strong>
        <small>{text}</small>
        {ready && <small>{t.ready(day(ready.created_at), day(ready.expires_at!))}</small>}
        {job?.status === 'failed' && !open && <small className="err">{t.failed}</small>}
      </div>
      <span className="actions">
        {open ? (
          <span className="tag" role="status">
            {t.running}
          </span>
        ) : (
          <>
            {PERIOD_EXPORTS.includes(kind) && (
              <span className="picks">
                <select
                  aria-label={t.period(title)}
                  value={period}
                  onChange={({ target }) => setPeriod(target.value as ExportPeriod)}
                >
                  {EXPORT_PERIODS.map((key) => (
                    <option key={key} value={key}>
                      {key === 'last_year' ? t.lastYear : payments.periods[key]}
                    </option>
                  ))}
                </select>
              </span>
            )}
            <button
              type="button"
              className="btn small"
              aria-label={`${title}: ${ready ? t.again : t.create}`}
              onClick={create}
            >
              {ready ? t.again : t.create}
            </button>
            {ready && (
              <button
                type="button"
                className="btn small primary"
                aria-label={`${title}: ${t.download}`}
                onClick={() => download(ready.id)}
              >
                {t.download}
              </button>
            )}
          </>
        )}
      </span>
    </li>
  );
}
