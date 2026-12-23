'use client';
import { REASON_MAX } from '@aera/core/moderation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { mediaPath } from '@/lib/images';
import { postTime } from '@/lib/post-time';
import type { ContentScan, User } from '@/lib/types';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { useAction } from '../use-action';
import { OpenFile, OpenVideo } from './report-detail';
import { AdminShell, Pager } from './shell';

const PATH = '/admin/uploads';
const TABS = {
  pending: PATH,
  clean: `${PATH}?stand=freigegeben`,
  flagged: `${PATH}?stand=gesperrt`,
};
export type UploadTab = keyof typeof TABS;

/** Jeder Upload zum Ansehen, der älteste zuerst (A-2). */
export function Uploads({
  user,
  items,
  next_cursor,
  tab,
  paged,
}: {
  user: User;
  items: ContentScan[];
  next_cursor: string | null;
  tab: UploadTab;
  paged: boolean;
}) {
  const t = useMessages().admin;
  const locale = useLocale();
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [blocking, setBlocking] = useState<ContentScan | null>(null);
  const open = tab === 'pending';
  const approve = (ids: string[]) =>
    run('approve', async () => {
      await api('POST', '/admin/scans/approve', { ids });
      router.refresh();
    });
  return (
    <AdminShell user={user} view="uploads">
      <section className="panel" aria-label={t.uploads}>
        <div className="topline">
          <nav className="segments" aria-label={t.filter}>
            {(Object.keys(TABS) as UploadTab[]).map((key) => (
              <Link key={key} href={TABS[key]} aria-current={key === tab ? 'page' : undefined}>
                {t.uploadTabs[key]}
              </Link>
            ))}
          </nav>
        </div>
        {open && <p className="inner sub">{t.uploadsText}</p>}
        {tab === 'flagged' && items.some((item) => item.kind === 'prohibited_content') && (
          <p className="inner">
            <span className="notice">{t.scanHitText}</span>
          </p>
        )}
        {items.length ? (
          <ul className="uploads">
            {items.map((item) => {
              const name = item.media?.file_name ?? '';
              return (
                <li key={item.id}>
                  <div className="upload-view">
                    {item.media_id && item.preview_url ? (
                      <a href={mediaPath(item.media_id)} target="_blank" rel="noopener">
                        <img src={mediaPath(item.media_id)} alt={name} loading="lazy" />
                      </a>
                    ) : item.media_id && item.media?.status === 'ready' ? (
                      item.media.kind === 'video' ? (
                        <OpenVideo id={item.media_id} name={name} />
                      ) : (
                        <OpenFile id={item.media_id} name={name} />
                      )
                    ) : (
                      <span className="sub">{t.notShown}</span>
                    )}
                  </div>
                  <strong>{name}</strong>
                  <small>
                    {item.creator_id && (
                      <Link href={`/admin/creator/${item.creator_id}`}>{item.creator_name}</Link>
                    )}
                    <br />
                    {postTime(item.created_at, user.time_zone, locale)}
                  </small>
                  {tab === 'flagged' && item.kind !== 'manual_sample' && (
                    <span className="tag warn">{t.scanHits[item.kind]}</span>
                  )}
                  {open &&
                    item.checks.map((check) => (
                      <small key={check.kind}>{t.scanChecks[check.kind][check.result]}</small>
                    ))}
                  {open && (
                    <div className="actions start">
                      <button
                        type="button"
                        className="btn small"
                        aria-disabled={pending !== null}
                        onClick={() => approve([item.id])}
                      >
                        {t.fine}
                        <span className="vh">: {name}</span>
                      </button>
                      <button type="button" className="btn small" onClick={() => setBlocking(item)}>
                        {t.blockUpload}
                        <span className="vh">: {name}</span>
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="nothing">{t.noUploads[tab]}</p>
        )}
        {open && items.length > 1 && (
          <div className="inner approve-all">
            <button
              type="button"
              className="btn primary"
              aria-disabled={pending !== null}
              onClick={() => approve(items.map((item) => item.id))}
            >
              {t.allFine(items.length)}
            </button>
          </div>
        )}
        <p className="err in-panel" role="alert">
          {error}
        </p>
      </section>
      <Pager path={TABS[tab]} next={next_cursor} paged={paged} />
      {blocking && <BlockDialog scan={blocking} onClose={() => setBlocking(null)} />}
    </AdminShell>
  );
}

function BlockDialog({ scan, onClose }: { scan: ContentScan; onClose: () => void }) {
  const t = useMessages().admin;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  return (
    <Dialog title={t.blockUploadTitle} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setMissing(!reason.trim());
          if (!reason.trim()) return event.currentTarget.querySelector('textarea')?.focus();
          void run('block', async () => {
            await api('POST', `/admin/scans/${scan.id}/decision`, { result: 'flagged', reason });
            onClose();
            router.refresh();
          });
        }}
      >
        <p>{t.blockUploadText(scan.media?.file_name ?? '')}</p>
        <p className="notice">{t.blockUploadCrime}</p>
        <div className="field">
          <label htmlFor="block-reason">{t.reason}</label>
          <textarea
            id="block-reason"
            rows={4}
            maxLength={REASON_MAX}
            value={reason}
            onChange={({ target }) => {
              setReason(target.value);
              setMissing(false);
            }}
            aria-invalid={missing}
            aria-describedby="block-hint block-error"
          />
          <p className="sub" id="block-hint">
            {t.reasonHint}
          </p>
          <p className="err" id="block-error" role="alert">
            {missing ? t.missingReason : error}
          </p>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button className="btn danger" aria-disabled={pending !== null}>
            {t.blockUpload}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
