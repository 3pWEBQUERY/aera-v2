'use client';
import { useEffect, useState } from 'react';
import { disablePush, enablePush, pushState, type PushState } from '@/lib/push';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { useAction } from './use-action';

/** Schaltet Mitteilungen auf diesem Gerät ein oder aus (F-8). */
export function DevicePush({ userId, publicKey }: { userId: string; publicKey: string }) {
  const t = useMessages().webApp;
  const { run, pending, error } = useAction();
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    pushState(userId).then(setState, () => setState('unsupported'));
  }, [userId]);
  const usable = state === 'on' || state === 'off';
  return (
    <>
      <label className="switch-row">
        <Icon name="bell" />
        <span>
          <strong>{t.push}</strong>
          <small>{t.pushState[state ?? 'off']}</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={state === 'on'}
          disabled={!usable}
          aria-busy={pending !== null}
          onChange={(event) => {
            const on = event.target.checked;
            void run('push', async () => {
              if (on) return setState(await enablePush(userId, publicKey));
              await disablePush();
              setState('off');
            });
          }}
        />
      </label>
      <p className="err" role="alert">
        {error}
      </p>
    </>
  );
}
