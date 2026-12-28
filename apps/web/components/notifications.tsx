'use client';
import { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import type { NotificationSettings } from '@/lib/types';
import { initials } from './creator-page';
import { DevicePush } from './device-push';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { useAction } from './use-action';
import { InstallRow } from './web-app';

type Pref = NotificationSettings['prefs'][number];
type Channel = 'email_enabled' | 'push_enabled';

/** Jede Einstellung speichert unabhängig. Bei einem Fehler bleibt der letzte gespeicherte Wert. */
function Preference({
  pref,
  channel,
  label,
  onDone,
}: {
  pref: Pref;
  channel: Channel;
  label: string;
  onDone: (text: string) => void;
}) {
  const { account } = useMessages();
  const { run, pending, error } = useAction();
  const [saved, setSaved] = useState(pref[channel]);
  return (
    <>
      <label className="notify-option">
        <input
          type="checkbox"
          className="switch"
          aria-label={label}
          aria-disabled={pending !== null}
          checked={pending ? !saved : saved}
          onChange={(event) => {
            const on = event.target.checked;
            void run('save', async () => {
              const { creator_id, kind } = pref;
              await api('PUT', '/me/notification-prefs', { prefs: [{ creator_id, kind, [channel]: on }] });
              setSaved(on);
              onDone(account.saved);
            });
          }}
        />
      </label>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/** E-Mails und Mitteilungen je Creator und Art (F-6, F-8). */
export function Notifications({
  userId,
  initial,
  onDone,
}: {
  userId: string;
  initial: NotificationSettings;
  onDone: (text: string) => void;
}) {
  const { notifications: t, member } = useMessages();
  const [search, setSearch] = useState('');
  const push = initial.push_key;
  const byCreator = useMemo(() => {
    const groups = new Map<string, Pref[]>();
    for (const pref of initial.prefs) {
      const group = groups.get(pref.creator_id);
      if (group) group.push(pref);
      else groups.set(pref.creator_id, [pref]);
    }
    return groups;
  }, [initial.prefs]);
  const query = search.trim().toLowerCase();
  const matches = (creator: NotificationSettings['creators'][number]) =>
    `${creator.name} @${creator.handle}`.toLowerCase().includes(query);

  return (
    <div className="inner notification-settings">
      <div className="notify-device">
        {push && <DevicePush userId={userId} publicKey={push} />}
        <InstallRow />
      </div>
      <p className="sub">
        {!initial.creators.length ? t.empty : push ? t.hintBoth : t.hint} {t.always}
      </p>
      {initial.creators.length > 3 && (
        <label className="notify-search">
          <Icon name="search" size={18} />
          <input
            type="search"
            aria-label={t.search}
            placeholder={t.search}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      )}
      {query && !initial.creators.some(matches) && (
        <p className="sub" role="status">
          {member.nobodyFound}
        </p>
      )}
      {initial.creators.length > 0 && (
        <ul className="notify">
          {initial.creators.map((creator) => {
            const prefs = byCreator.get(creator.id) ?? [];
            // Kommentare erscheinen auch ohne Geräte-Push in der Glocke. Angebote kommen nur per E-Mail.
            const showPush = !!push || prefs.some((p) => p.kind === 'post_comment');
            return (
              <li key={creator.id} hidden={!matches(creator)}>
                <div
                  className={showPush ? 'notify-card has-push' : 'notify-card'}
                  role="group"
                  aria-label={creator.name}
                >
                  <div className="notify-head">
                    <div className="notify-creator">
                      <span className="face" aria-hidden="true">
                        {creator.avatar ? (
                          <img src={imagePath(creator.avatar)} alt="" />
                        ) : (
                          initials(creator.name)
                        )}
                      </span>
                      <div>
                        <strong>{creator.name}</strong>
                        <small>@{creator.handle}</small>
                      </div>
                    </div>
                    <span>
                      <Icon name="inbox" size={16} />
                      {t.email}
                    </span>
                    {showPush && (
                      <span>
                        <Icon name="bell" size={16} />
                        {t.push}
                      </span>
                    )}
                  </div>
                  {prefs.map((pref) => {
                    const name = t.kinds[pref.kind];
                    const unavailable = (
                      <span className="notify-none" aria-hidden="true">
                        —
                      </span>
                    );
                    return (
                      <div className="notify-kind" key={pref.kind}>
                        <span>{name}</span>
                        {pref.kind === 'post_comment' ? (
                          unavailable
                        ) : (
                          <Preference
                            pref={pref}
                            channel="email_enabled"
                            label={`${name}: ${t.email}`}
                            onDone={onDone}
                          />
                        )}
                        {showPush &&
                          (pref.kind === 'offer' || (!push && pref.kind !== 'post_comment') ? (
                            unavailable
                          ) : (
                            <Preference
                              pref={pref}
                              channel="push_enabled"
                              label={`${name}: ${t.push}`}
                              onDone={onDone}
                            />
                          ))}
                      </div>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
