'use client';
import { formatLocale } from '@aera/core/translation';
import { creatorUrl } from '@aera/core/page';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useLocale, useMessages } from './i18n';
import { useAction } from './use-action';

interface Answer {
  title: string;
  slug: string;
  starts_at: string;
  handle: string;
  creator_name: string;
}

/** Seite hinter dem Link aus der E-Mail zur Warteliste. Erst der Knopf zählt, denn Virenfilter öffnen Links von selbst. */
export function WaitlistAnswer({ origin }: { origin: string }) {
  const t = useMessages().waitlist;
  const locale = formatLocale(useLocale());
  const [ended, setEnded] = useState<(Answer & { action: 'confirm' | 'leave' }) | 'failed' | null>(null);
  const { run, pending, error } = useAction();
  const answer = (action: 'confirm' | 'leave') =>
    run(action, async () => {
      try {
        // Das Token steht hinter # und erreicht so keinen Server-Log.
        const token = location.hash.slice(1) || '-';
        setEnded({ ...(await api<Answer>('POST', `/waitlist/${action}`, { token })), action });
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'link_invalid') throw err;
        setEnded('failed');
      }
    });

  if (ended) {
    const [title, lead] =
      ended === 'failed'
        ? [t.failed, t.failedLead]
        : ended.action === 'leave'
          ? [t.left, t.leftLead]
          : [
              t.done,
              t.doneLead(
                ended.title,
                ended.creator_name,
                new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(
                  new Date(ended.starts_at),
                ),
              ),
            ];
    return (
      <>
        <h1 tabIndex={-1} ref={(el) => el?.focus()}>
          {title}
        </h1>
        <p className="lead">{lead}</p>
        {ended !== 'failed' && (
          <a className="btn" href={`${creatorUrl(origin, ended.handle)}/aktion/${ended.slug}`}>
            {t.toCampaign}
          </a>
        )}
      </>
    );
  }
  return (
    <>
      <h1>{t.title}</h1>
      <p className="lead">{t.lead}</p>
      <div className="stack">
        <button
          type="button"
          className="btn primary"
          aria-disabled={pending !== null}
          onClick={() => answer('confirm')}
        >
          {t.confirm}
        </button>
        <button
          type="button"
          className="btn"
          aria-disabled={pending !== null}
          onClick={() => answer('leave')}
        >
          {t.leave}
        </button>
        <p className="err" role="alert">
          {error}
        </p>
      </div>
    </>
  );
}
