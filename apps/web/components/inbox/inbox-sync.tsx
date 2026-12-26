'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  newIdentity,
  pairingCode,
  receiveIdentity,
  sendIdentity,
  type Identity,
  type InboxPairing,
} from '@aera/core/group-seal';
import { api, ApiError } from '@/lib/api';
import { inboxAccount as account, prepareInbox, syncEvent } from '@/lib/inbox-identity';
import { loadIdentity, saveIdentity } from '@/lib/group-vault';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { Dialog } from '../dialog';

type Pending = InboxPairing & { kid: string; mine: boolean; transfer: string | null };
type Status =
  | { kind: 'wait' | 'approve'; pending: Pending; code: string }
  | { kind: 'expired' | 'busy' | 'failed' | 'cancelled'; stale?: string };
type Response = { pending: Pending | null };
const path = '/inbox/sync';
export const InboxSyncContext = createContext(false);

async function close(id: string) {
  try {
    await api('DELETE', path + '/' + id);
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error;
  }
}

/** Also used for first contact outside the full inbox layout. */
export function StandaloneSync() {
  const present = useContext(InboxSyncContext);
  return present ? null : <InboxSync />;
}

export function InboxSync() {
  const {
    inbox: { sync: t, retry },
  } = useMessages();
  const [status, setStatus] = useState<Status | null>(null);
  const [connected, setConnected] = useState(false);
  const [detail, setDetail] = useState(false);
  const [hiddenApproval, setHiddenApproval] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [attempt, restart] = useState(0);
  const device = useRef<Identity | null>(null);
  const request = useRef<string | null>(null);
  const identity = useRef<string | null>(null);
  const acting = useRef(false);
  const paused = status?.kind === 'expired' || status?.kind === 'cancelled';

  useEffect(() => {
    if (paused) {
      const resume = () => setStatus(null);
      window.addEventListener(syncEvent, resume);
      return () => window.removeEventListener(syncEvent, resume);
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let nextAccountCheck = 0;
    let trusted = false;
    let running = false;
    let checked: string | undefined;
    const poll = async () => {
      if (running || acting.current || !alive || document.hidden) return;
      running = true;
      clearTimeout(timer);
      try {
        let { pending } = await api<Response>('GET', path);
        if (!alive || acting.current) return;
        if (!trusted || pending || Date.now() >= nextAccountCheck) {
          const { owner, key: initial } = await account();
          if (!alive || acting.current) return;
          if (pending && pending.owner !== owner) throw Error('account');
          if (pending && pending.kid !== initial?.kid) pending = null;
          let key = initial;
          let local = key && (await loadIdentity(owner, key));
          if (!alive || acting.current) return;
          if (!local && !pending?.transfer && (!key || checked !== owner + '/' + key.kid)) {
            await prepareInbox(owner, key);
            if (!alive || acting.current) return;
            // Even an ineligible response may mean another tab just finished setup.
            // Resolve the active key before opening any device request.
            const current = await account();
            if (!alive || acting.current) return;
            if (current.owner !== owner) throw Error('account');
            key = current.key;
            if (!key) return;
            checked = owner + '/' + key.kid;
            local = await loadIdentity(owner, key);
            if (!alive || acting.current) return;
          }
          if (!key) return;
          const slot = owner + '/' + key.kid;
          if ((identity.current && identity.current !== slot) || initial?.kid !== key.kid) {
            request.current = null;
            device.current = null;
            if (pending?.kid !== key.kid) pending = null;
            window.dispatchEvent(new Event(syncEvent));
          }
          identity.current = slot;
          trusted = !!local;
          setConnected(trusted);
          nextAccountCheck = Date.now() + 30000;
          if (local) {
            if (request.current) {
              const previous = request.current;
              request.current = null;
              device.current = null;
              window.dispatchEvent(new Event(syncEvent));
              await close(previous);
            }
            if (pending && !pending.mine) {
              const code = await pairingCode(pending.target);
              if (alive && !acting.current) setStatus({ kind: 'approve', pending, code });
            } else setStatus(null);
          } else {
            if (!pending && request.current) {
              device.current = null;
              request.current = null;
              setStatus({ kind: 'expired' });
              return;
            }
            if (!pending) {
              const fresh = await newIdentity();
              if (!alive || acting.current) return;
              device.current = fresh;
              ({ pending } = await api<Response>('POST', path, {
                owner,
                kid: key.kid,
                target: fresh.public,
              }));
              if (!pending || pending.owner !== owner || pending.kid !== key.kid) throw Error('account');
            }
            if (!alive || acting.current) return;
            const target = device.current;
            if (!pending.mine || !target || target.public.kid !== pending.target.kid) {
              setStatus(pending.mine ? { kind: 'expired', stale: pending.id } : { kind: 'busy' });
              return;
            }
            request.current = pending.id;
            if (pending.transfer) {
              const keyPair = await receiveIdentity(target, key, owner, pending.id, pending.transfer);
              const latest = await account();
              if (!alive || acting.current) return;
              if (latest.owner !== owner || latest.key?.kid !== key.kid) throw Error('account');
              await saveIdentity(owner, keyPair);
              device.current = null;
              request.current = null;
              trusted = true;
              setConnected(true);
              setStatus(null);
              window.dispatchEvent(new Event(syncEvent));
              await close(pending.id);
            } else {
              const code = await pairingCode(target.public);
              if (alive && !acting.current) setStatus({ kind: 'wait', code, pending });
            }
          }
        } else setStatus(null);
      } catch {
        if (alive && !acting.current) {
          trusted = false;
          setStatus({ kind: 'failed' });
        }
      } finally {
        running = false;
        if (alive && !acting.current) timer = setTimeout(poll, trusted ? 4000 : 2500);
      }
    };
    void poll();
    document.addEventListener('visibilitychange', poll);
    window.addEventListener(syncEvent, poll);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener(syncEvent, poll);
    };
  }, [attempt, paused]);

  const act = async (action: 'accept' | 'reject' | 'retry') => {
    if (!status || acting.current) return;
    acting.current = true;
    setBusy(true);
    try {
      if (action === 'retry') {
        if ('stale' in status && status.stale) await close(status.stale);
        if (status.kind !== 'failed') {
          request.current = null;
          device.current = null;
        }
      } else if ('pending' in status) {
        const { pending } = status;
        if (action === 'accept' && status.kind === 'approve') {
          const { owner, key } = await account();
          if (
            owner !== pending.owner ||
            key?.kid !== pending.kid ||
            (await pairingCode(pending.target)) !== status.code
          )
            throw Error('account');
          const local = await loadIdentity(owner, key);
          if (!local) throw Error('device');
          const transfer = await sendIdentity(local, pending);
          await api('PUT', path + '/' + pending.id, { transfer });
        } else {
          await close(pending.id);
          if (pending.mine) {
            device.current = null;
            request.current = null;
            setStatus({ kind: 'cancelled' });
            return;
          }
        }
      }
      setStatus(null);
      restart((n) => n + 1);
    } catch {
      setStatus({ kind: 'failed' });
      restart((n) => n + 1);
    } finally {
      acting.current = false;
      setBusy(false);
    }
  };

  if (!status) {
    if (!connected) return null;
    return (
      <div className="inbox-connected">
        <span role="status">
          <Icon name="lock" size={15} />
          {t.connected}
        </span>
        <button
          className="btn quiet small"
          type="button"
          aria-expanded={detail}
          onClick={() => {
            setDetail(!detail);
            if (!detail) restart((n) => n + 1);
          }}
        >
          {t.check}
        </button>
        {detail && <p>{t.idle}</p>}
      </div>
    );
  }
  const approve = status.kind === 'approve';
  const notice = (
    <aside className="inbox-sync" aria-label={approve ? t.question : t.title}>
      <div>
        {(!approve || hiddenApproval === status.pending.id) && (
          <strong>
            <Icon name="lock" size={17} /> {approve ? t.question : t.title}
          </strong>
        )}
        <p>{t[status.kind]}</p>
      </div>
      {'pending' in status ? (
        <>
          <code translate="no" dir="ltr">
            {status.code}
          </code>
          <div className="row">
            <button type="button" className="btn quiet" disabled={busy} onClick={() => act('reject')}>
              {approve ? t.deny : t.cancel}
            </button>
            {approve && (
              <button type="button" className="btn primary" disabled={busy} onClick={() => act('accept')}>
                {t.allow}
              </button>
            )}
          </div>
        </>
      ) : status.kind === 'busy' ? (
        <span className="spinner" aria-hidden="true" />
      ) : (
        <button type="button" className="btn" disabled={busy} onClick={() => act('retry')}>
          {retry}
        </button>
      )}
    </aside>
  );
  if (approve && hiddenApproval !== status.pending.id) {
    return (
      <Dialog title={t.question} onClose={() => setHiddenApproval(status.pending.id)}>
        {notice}
      </Dialog>
    );
  }
  return notice;
}
