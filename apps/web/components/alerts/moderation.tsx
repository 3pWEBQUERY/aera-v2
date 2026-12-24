'use client';
import { MODERATION_TOKEN_HEADER } from '@aera/core/stream';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { PendingStreamMessage } from '@/lib/types';
import { useMessages } from '../i18n';
import { PendingMessages } from './pending-messages';
import { usePending } from './use-pending';

interface Moderation {
  creator_name: string;
  pending: PendingStreamMessage[];
}

/** Freigabe durch die Moderation. Das Token steht hinter dem Rautezeichen und reist nur im Kopf der Anfragen. */
export function StreamModeration() {
  const t = useMessages().stream;
  const [token, setToken] = useState('');
  const [name, setName] = useState('');
  const [state, setState] = useState<'loading' | 'open' | 'offline' | 'invalid'>('loading');
  useEffect(() => {
    const value = location.hash.slice(1);
    if (/^[\w-]+$/.test(value)) setToken(value);
    else setState('invalid');
    const reload = () => location.reload();
    addEventListener('hashchange', reload);
    return () => removeEventListener('hashchange', reload);
  }, []);
  const headers = { [MODERATION_TOKEN_HEADER]: token };
  const refused = (err: unknown) => {
    const invalid = err instanceof ApiError && err.status === 401;
    setState(invalid ? 'invalid' : 'offline');
    return invalid;
  };
  const { items, decide, error } = usePending(
    [],
    async () => {
      const next = await api<Moderation>('GET', '/stream-moderation', undefined, headers);
      setName(next.creator_name);
      setState('open');
      return next.pending;
    },
    async (id, approve) => {
      try {
        await api('POST', `/stream-moderation/${id}/decision`, { approve }, headers);
      } catch (err) {
        if (!refused(err)) throw err;
      }
    },
    { active: token !== '' && state !== 'invalid', onError: refused },
  );
  if (state === 'invalid')
    return (
      <>
        <h1>{t.moderationInvalid}</h1>
        <p className="lead">{t.moderationInvalidLead}</p>
      </>
    );
  const problem = error || (state === 'offline' && t.moderationOffline);
  return (
    <>
      <h1>{name ? t.moderationTitle(name) : t.messages}</h1>
      <p className="lead">{t.moderationLead}</p>
      {problem && (
        <p className="err" role="alert">
          {problem}
        </p>
      )}
      <section className="panel stream-panel" aria-label={t.pending}>
        {items.length > 0 ? (
          <PendingMessages
            items={items}
            timeZone={Intl.DateTimeFormat().resolvedOptions().timeZone}
            onDecide={decide}
          />
        ) : (
          <p className="stream-empty" role="status">
            {name ? t.nonePending : t.moderationLoading}
          </p>
        )}
      </section>
    </>
  );
}
