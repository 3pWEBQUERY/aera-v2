'use client';
import { FORUM_ALERTS, type ForumAlerts } from '@aera/core/forum';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { Forum } from '@/lib/community';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { useSaid } from './said';

export function ForumSubscriptions({ forum }: { forum: Forum }) {
  const {
    forum: { inbox: t },
    area,
  } = useMessages();
  const [level, setLevel] = useState(forum.notifications);
  const { run, pending, error } = useAction();
  const [toast, say] = useSaid();
  function change(notifications: ForumAlerts) {
    void run('save', async () => {
      await api('PUT', '/forums/' + forum.id + '/notifications', { notifications });
      setLevel(notifications);
      say(area.saved);
    });
  }
  return (
    <>
      <label className="btn forum-alerts" title={`${t.alerts} – ${t.levels[level]}`}>
        <Icon name="bell" size={18} />
        <span aria-hidden="true">{t.summary[level]}</span>
        <Icon name="down" size={15} />
        <select
          aria-label={t.alerts}
          value={level}
          disabled={pending !== null}
          onChange={(e) => change(e.target.value as ForumAlerts)}
        >
          {FORUM_ALERTS.map((key) => (
            <option key={key} value={key}>
              {t.levels[key]}
            </option>
          ))}
        </select>
      </label>
      <p className="err" role="alert">
        {error}
      </p>
      {toast}
    </>
  );
}
