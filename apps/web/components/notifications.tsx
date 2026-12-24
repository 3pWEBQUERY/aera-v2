'use client';
import { NOTIFICATIONS } from '@aera/core/page';
import { Fragment, useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import type { NotificationSettings } from '@/lib/types';
import { initials } from './creator-page';
import { DevicePush } from './device-push';
import { useMessages } from './i18n';
import { useAction } from './use-action';
import { InstallRow } from './web-app';

type Pref = NotificationSettings['prefs'][number];

type Channel = 'email_enabled' | 'push_enabled';

/** E-Mails und Mitteilungen je Creator und Art (F-6, F-8). Jede Wahl gilt sofort. */
export function Notifications({
  userId,
  initial,
  onDone,
}: {
  userId: string;
  initial: NotificationSettings;
  onDone: (text: string) => void;
}) {
  const { notifications: t, account } = useMessages();
  const { run, error } = useAction();
  const [prefs, setPrefs] = useState(initial.prefs);
  const push = initial.push_key;
  const show = (pref: Pref) =>
    setPrefs((list) =>
      list.map((p) => (p.creator_id === pref.creator_id && p.kind === pref.kind ? pref : p)),
    );
  const change = (pref: Pref, channel: Channel, on: boolean) =>
    run('save', async () => {
      const { creator_id, kind } = pref;
      show({ ...pref, [channel]: on });
      try {
        await api('PUT', '/me/notification-prefs', { prefs: [{ creator_id, kind, [channel]: on }] });
      } catch (err) {
        show(pref);
        throw err;
      }
      onDone(account.saved);
    });

  const box = (pref: Pref, channel: Channel, text: string, label?: string) => (
    <label className="check">
      <input
        type="checkbox"
        aria-label={label}
        checked={pref[channel]}
        onChange={(event) => void change(pref, channel, event.target.checked)}
      />
      <span>{text}</span>
    </label>
  );

  return (
    <div className="inner">
      <div>
        {push && <DevicePush userId={userId} publicKey={push} />}
        <InstallRow />
      </div>
      <p className="sub">
        {!initial.creators.length ? t.empty : push ? t.hintBoth : t.hint} {t.always}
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
                {NOTIFICATIONS.map((kind) => {
                  const pref = prefs.find((p) => p.creator_id === creator.id && p.kind === kind);
                  if (!pref) return null;
                  const name = t.kinds[kind];
                  // Zu Kommentaren gibt es keine E-Mail. Der Schalter gilt auch für die Glocke, darum steht er immer da.
                  if (kind === 'post_comment' && !push)
                    return <Fragment key={kind}>{box(pref, 'push_enabled', name)}</Fragment>;
                  if (!push) return <Fragment key={kind}>{box(pref, 'email_enabled', name)}</Fragment>;
                  return (
                    <div className="notify-kind" key={kind}>
                      <span>{name}</span>
                      {kind !== 'post_comment' && box(pref, 'email_enabled', t.email, `${name}: ${t.email}`)}
                      {/* Angebote kommen nur per E-Mail. */}
                      {kind !== 'offer' && box(pref, 'push_enabled', t.push, `${name}: ${t.push}`)}
                    </div>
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
