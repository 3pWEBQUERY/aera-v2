'use client';
import { FAN_NOTIFICATIONS } from '@aera/core/page';
import { useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import type { NotificationSettings } from '@/lib/types';
import { initials } from './creator-page';
import { useMessages } from './i18n';
import { useAction } from './use-action';

type Pref = NotificationSettings['prefs'][number];

/** E-Mails je Creator und Art (F-6). Jede Wahl gilt sofort. */
export function Notifications({
  initial,
  onDone,
}: {
  initial: NotificationSettings;
  onDone: (text: string) => void;
}) {
  const { notifications: t, account } = useMessages();
  const { run, error } = useAction();
  const [prefs, setPrefs] = useState(initial.prefs);
  const show = (pref: Pref) =>
    setPrefs((list) =>
      list.map((p) => (p.creator_id === pref.creator_id && p.kind === pref.kind ? pref : p)),
    );
  const change = (pref: Pref, email_enabled: boolean) =>
    run('save', async () => {
      const next = { ...pref, email_enabled };
      show(next);
      try {
        await api('PUT', '/me/notification-prefs', { prefs: [next] });
      } catch (err) {
        show(pref);
        throw err;
      }
      onDone(account.saved);
    });

  return (
    <div className="inner">
      <p className="sub">
        {initial.creators.length ? t.hint : t.empty} {t.always}
      </p>
      <p className="err" role="alert">
        {error}
      </p>
      {initial.creators.length > 0 && (
        <ul className="rows notify">
          {initial.creators.map((creator) => (
            <li key={creator.id}>
              <fieldset>
                <legend>
                  <span className="face" aria-hidden="true">
                    {creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
                  </span>
                  <strong>{creator.name}</strong>
                </legend>
                {FAN_NOTIFICATIONS.map((kind) => {
                  const pref = prefs.find((p) => p.creator_id === creator.id && p.kind === kind);
                  return (
                    pref && (
                      <label className="check" key={kind}>
                        <input
                          type="checkbox"
                          checked={pref.email_enabled}
                          onChange={(event) => void change(pref, event.target.checked)}
                        />
                        <span>{t.kinds[kind]}</span>
                      </label>
                    )
                  );
                })}
              </fieldset>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
