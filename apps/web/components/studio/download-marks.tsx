'use client';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { postDate } from '@/lib/post-time';
import type { DownloadMark } from '@/lib/types';
import { useArea } from '../area/area';
import { useLocale, useMessages } from '../i18n';
import { useAction } from '../use-action';
import { Toggle } from './toggle';

/** Persönliches Wasserzeichen in Downloads (I-10) und die Suche nach der Person hinter einem Code. */
export function DownloadMarks() {
  const t = useMessages().studio.marks;
  const locale = useLocale();
  const { data, act } = useArea();
  const { run, pending, error, setError } = useAction();
  const [code, setCode] = useState('');
  const [found, setFound] = useState<DownloadMark | null>(null);
  const find = () =>
    run('find', async () => {
      setFound(null);
      if (!code.trim()) return setError(t.none);
      try {
        setFound(
          await api<DownloadMark>('GET', `/creators/me/download-marks/${encodeURIComponent(code.trim())}`),
        );
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 404) throw err;
        setError(t.none);
      }
    });
  return (
    <section className="panel" aria-labelledby="settings-marks">
      <header>
        <h2 id="settings-marks">{t.title}</h2>
        <p className="sub">{t.text}</p>
      </header>
      <div className="inner">
        <Toggle
          title={t.allow}
          text={t.allowText}
          checked={data.creator.watermark_downloads}
          onChange={(watermark_downloads) =>
            act(
              () => api('PATCH', '/creators/me', { watermark_downloads }),
              watermark_downloads ? t.on : t.off,
            )
          }
        />
        <form
          className="add-domain"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void find();
          }}
        >
          <div className="field">
            <label htmlFor="mark-code">{t.code}</label>
            <input
              id="mark-code"
              value={code}
              maxLength={20}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="AB12-CD34"
              aria-invalid={Boolean(error)}
              aria-describedby="mark-error"
              onChange={(e) => {
                setCode(e.target.value);
                setError('');
              }}
            />
          </div>
          <button className="btn" aria-disabled={pending !== null}>
            {t.find}
          </button>
          <p className="err" id="mark-error" role="alert">
            {error}
          </p>
        </form>
        <p role="status">
          {found &&
            t.result(
              found.display_name ?? t.noName,
              found.file_name,
              postDate(found.created_at, data.user.time_zone, locale),
            )}
        </p>
      </div>
    </section>
  );
}
