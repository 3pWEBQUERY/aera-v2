'use client';
import { formatLocale } from '@aera/core/translation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { Export, DeletionState, Page, User } from '@/lib/types';
import { Dialog } from './dialog';
import { useLocale, useMessages } from './i18n';
import { useAction } from './use-action';

const CHECK_MS = 3000;
const running = (item: Export | undefined) => item?.status === 'queued' || item?.status === 'running';

/** Datenexport und Löschung des Kontos (F-7). */
export function PersonalData({
  user,
  exports,
  deletion,
  onDone,
}: {
  user: User;
  exports: Export[];
  deletion: DeletionState;
  onDone: (text: string) => void;
}) {
  const { personalData: t, account } = useMessages();
  const locale = formatLocale(useLocale());
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: user.time_zone }).format(new Date(iso));
  const { run, pending, error } = useAction();
  const [file, setFile] = useState(exports[0]);
  const [request, setRequest] = useState(deletion.request);
  const [asking, setAsking] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const requested = useRef(false);
  const waiting = running(file);

  // Die Schaltfläche, die den Dialog öffnete, gibt es nicht mehr. Solange er offen ist, nimmt die Seite keinen Fokus an.
  useEffect(() => {
    if (asking || !requested.current) return;
    requested.current = false;
    heading.current?.focus();
  }, [asking]);

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      // Kommt gerade keine Antwort, versucht es der nächste Durchgang wieder.
      api<Page<Export>>('GET', '/exports?kind=personal_data&limit=1')
        .then(({ items }) => setFile(items[0]))
        .catch(() => {});
    }, CHECK_MS);
    return () => clearInterval(timer);
  }, [waiting]);

  return (
    <>
      <div className="inner">
        <div>
          <h3>{t.export}</h3>
          <p className="sub">{t.exportText}</p>
        </div>
        <p role="status">
          {waiting && t.exportRunning}
          {file?.status === 'ready' && file.expires_at && t.exportReady(date(file.expires_at))}
          {file?.status === 'failed' && t.exportFailed}
        </p>
        {!waiting && (
          <div className="actions start">
            {file?.status === 'ready' && (
              <button
                type="button"
                className="btn primary"
                aria-disabled={pending !== null}
                onClick={() =>
                  run('download', async () => {
                    const { url } = await api<{ url: string }>('GET', `/exports/${file.id}/download`);
                    location.assign(url);
                  })
                }
              >
                {t.download}
              </button>
            )}
            <button
              type="button"
              className="btn"
              aria-disabled={pending !== null}
              onClick={() =>
                run('export', async () =>
                  setFile(await api<Export>('POST', '/exports', { kind: 'personal_data' })),
                )
              }
            >
              {t.exportStart}
            </button>
          </div>
        )}
      </div>
      <div className="inner">
        <div>
          <h3 ref={heading} tabIndex={-1}>
            {request ? t.scheduled(date(request.execute_at)) : t.remove}
          </h3>
          <p className="sub">
            {request
              ? request.by_staff
                ? t.scheduledByStaff
                : user.creator_id
                  ? t.scheduledPage
                  : t.scheduledText
              : deletion.blocked_by
                ? t.blocked[deletion.blocked_by]
                : t.removeText}
          </p>
        </div>
        <p className="err" role="alert">
          {!asking && error}
        </p>
        {request?.by_staff ? null : request ? (
          <div>
            <button
              type="button"
              className="btn"
              aria-disabled={pending !== null}
              onClick={() =>
                run('keep', async () => {
                  await api('DELETE', '/me/deletion');
                  setRequest(null);
                  onDone(t.kept);
                  heading.current?.focus();
                })
              }
            >
              {t.keep}
            </button>
          </div>
        ) : (
          !deletion.blocked_by && (
            <div>
              <button type="button" className="btn danger" onClick={() => setAsking(true)}>
                {t.removeStart}
              </button>
            </div>
          )
        )}
      </div>
      {asking && (
        <Dialog title={t.confirmTitle} onClose={() => setAsking(false)}>
          {t.confirm.map((text) => (
            <p key={text}>{text}</p>
          ))}
          {user.creator_id && <p>{t.confirmPage}</p>}
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            <button type="button" className="btn" autoFocus onClick={() => setAsking(false)}>
              {account.cancel}
            </button>
            <button
              type="button"
              className="btn danger"
              aria-disabled={pending !== null}
              onClick={() =>
                run('remove', async () => {
                  setRequest(await api<NonNullable<DeletionState['request']>>('POST', '/me/deletion'));
                  requested.current = true;
                  setAsking(false);
                  onDone(t.requested);
                })
              }
            >
              {t.confirmAction}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
