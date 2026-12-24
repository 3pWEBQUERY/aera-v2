'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import { confirmPath, MEMBER_HOME } from '@/lib/paths';
import type { CreatorRef, TeamMembership, User } from '@/lib/types';
import { initials } from './creator-page';
import { Dialog } from './dialog';
import { useMessages } from './i18n';
import { Icon } from './icons';
import { useAction } from './use-action';

const Picture = ({ creator }: { creator: CreatorRef }) => (
  <span className="face" aria-hidden="true">
    {creator.avatar ? <img src={imagePath(creator.avatar)} alt="" /> : initials(creator.name)}
  </span>
);

/** Einladungen annehmen und zwischen eigenen und fremden Seiten wechseln (ST-9). */
export function Teams({ user, items }: { user: User; items: TeamMembership[] }) {
  const t = useMessages().team;
  const router = useRouter();
  const { run, pending, error } = useAction();
  const [said, setSaid] = useState('');
  const [leaving, setLeaving] = useState<TeamMembership | null>(null);
  const invitations = items.filter((item) => item.status === 'invited');
  const teams = items.filter((item) => item.status === 'active');
  const rolesOf = ({ roles }: TeamMembership) => roles.map((role) => t.roles[role][0]).join(', ');

  /** Lädt danach ganz neu, damit nichts von der anderen Seite stehen bleibt. */
  const enter = (creator_id: string | null, path: string) =>
    run('enter', async () => {
      await api('PUT', '/me/workspace', { creator_id });
      location.assign(path);
    });
  const change = (action: () => Promise<unknown>, done: string) =>
    run('change', async () => {
      await action();
      setSaid(done);
      setLeaving(null);
      router.refresh();
    });

  return (
    <div className="stack">
      <p className="sub">{t.teamsLead}</p>
      <p className="err" role="alert">
        {!leaving && error}
      </p>
      <p className={said ? 'ok-line' : 'vh'} role="status">
        {said}
      </p>
      {invitations.length > 0 && (
        <section className="panel" aria-labelledby="team-invitations">
          <header>
            <h2 id="team-invitations">{t.invitations}</h2>
          </header>
          <ul className="rows inner-rows">
            {invitations.map((item) => (
              <li className="between" key={item.id}>
                <div className="person">
                  <Picture creator={item.creator} />
                  <span>
                    <strong>{item.creator.name}</strong>
                    <small>{t.invitation(rolesOf(item))}</small>
                  </span>
                </div>
                <span className="actions">
                  <button
                    type="button"
                    className="btn small"
                    aria-label={t.declineName(item.creator.name)}
                    aria-disabled={pending !== null}
                    onClick={() => change(() => api('DELETE', `/me/teams/${item.id}`), t.declined)}
                  >
                    {t.decline}
                  </button>
                  <button
                    type="button"
                    className="btn small primary"
                    aria-label={t.acceptName(item.creator.name)}
                    aria-disabled={pending !== null}
                    onClick={() =>
                      change(() => api('POST', `/me/teams/${item.id}/accept`), t.accepted(item.creator.name))
                    }
                  >
                    {t.accept}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {teams.length > 0 && !user.mfa_verified && (
        <div className="blank">
          <span>
            <strong>{t.memberSecure[0]}</strong>
            <small>{t.memberSecure[1]}</small>
          </span>
          <Link
            className="btn primary"
            href={user.mfa_enabled ? `${confirmPath('/team')}&vorab=1` : '/konto/sicherheit'}
          >
            {user.mfa_enabled ? t.confirmAction : t.secureAction}
          </Link>
        </div>
      )}
      {teams.length > 0 && (
        <section className="panel" aria-labelledby="team-pages">
          <header>
            <h2 id="team-pages">{t.pages}</h2>
          </header>
          <ul className="rows inner-rows">
            {(user.creator_id || user.team) && (
              <li className="between">
                <div className="person">
                  <span className="face" aria-hidden="true">
                    <Icon name={user.creator_id ? 'page' : 'person'} size={18} />
                  </span>
                  <span>
                    <strong>{user.creator_id ? t.own : t.noOwn}</strong>
                    {!user.creator_id && <small>{t.noOwnText}</small>}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn small"
                  aria-label={t.openName(user.creator_id ? t.own : t.noOwn)}
                  aria-disabled={pending !== null}
                  onClick={() => enter(null, user.creator_id ? '/seite' : MEMBER_HOME)}
                >
                  {t.open}
                </button>
              </li>
            )}
            {teams.map((item) => (
              <li className="between" key={item.id}>
                <div className="person">
                  <Picture creator={item.creator} />
                  <span>
                    <strong>{item.creator.name}</strong>
                    <small>{item.available ? rolesOf(item) : t.unavailable}</small>
                  </span>
                </div>
                <span className="actions">
                  {item.current && <span className="tag">{t.current}</span>}
                  <button
                    type="button"
                    className="btn small quiet"
                    aria-label={t.leaveName(item.creator.name)}
                    onClick={() => setLeaving(item)}
                  >
                    {t.leave}
                  </button>
                  {item.available && user.mfa_verified && (
                    <button
                      type="button"
                      className="btn small primary"
                      aria-label={t.openName(item.creator.name)}
                      aria-disabled={pending !== null}
                      onClick={() => enter(item.creator.id, '/studio')}
                    >
                      {t.open}
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!items.length && (
        <div className="panel nothing">
          <p>{t.empty}</p>
          <p className="sub">{t.emptyText(user.email)}</p>
        </div>
      )}
      {leaving && (
        <Dialog title={t.leaveTitle(leaving.creator.name)} onClose={() => setLeaving(null)}>
          <p>{t.leaveText}</p>
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setLeaving(null)}>
              {t.cancel}
            </button>
            <button
              type="button"
              className="btn danger"
              aria-disabled={pending !== null}
              onClick={() => change(() => api('DELETE', `/me/teams/${leaving.id}`), t.left)}
            >
              {t.leave}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
