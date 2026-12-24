'use client';
import { TEAM_ROLES, type TeamRole } from '@aera/core/team';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { confirmPath } from '@/lib/paths';
import type { Team as TeamData, TeamMember } from '@/lib/types';
import { useArea } from '../area/area';
import { Menu } from '../area/menu';
import { Dialog } from '../dialog';
import { useMessages } from '../i18n';
import { Icon } from '../icons';
import { useAction } from '../use-action';
import { Face } from './member-parts';
import { Shell } from './shell';

type Open = { kind: 'invite' } | { kind: 'change' | 'remove'; member: TeamMember };
const nameOf = (member: TeamMember) => member.name || member.email;

/** Hinweis mit einem Weg, der weiterhilft. */
function Hint({ text: [title, hint], href, action }: { text: string[]; href: string; action: string }) {
  return (
    <div className="blank">
      <span>
        <strong>{title}</strong>
        <small>{hint}</small>
      </span>
      <Link className="btn primary" href={href}>
        {action}
      </Link>
    </div>
  );
}

/** Personen, die auf der Seite mitarbeiten (ST-9). Nur der Inhaber sieht diese Seite. */
export function Team({ team }: { team: TeamData }) {
  const t = useMessages().team;
  const { data, act } = useArea();
  const { user } = data;
  const [open, setOpen] = useState<Open | null>(null);
  const ready = team.available && user.mfa_verified;
  const close = () => setOpen(null);
  return (
    <Shell
      view="team"
      actions={
        ready && (
          <button type="button" className="btn" onClick={() => setOpen({ kind: 'invite' })}>
            {t.invite}
          </button>
        )
      }
    >
      <p className="sub">{t.lead}</p>
      {!team.available ? (
        <Hint text={t.plan} href="/studio/tarif" action={t.planAction} />
      ) : (
        !user.mfa_verified && (
          <Hint
            text={t.secure}
            href={user.mfa_enabled ? `${confirmPath('/studio/team')}&vorab=1` : '/konto/sicherheit'}
            action={user.mfa_enabled ? t.confirmAction : t.secureAction}
          />
        )
      )}
      {!team.available && team.items.length > 0 && <p className="note">{t.paused}</p>}
      {(team.available || team.items.length > 0) && (
        <section className="panel" aria-labelledby="team-list">
          <header className="between">
            <h2 id="team-list">{t.list}</h2>
            <small>{t.count(team.items.length, team.limit)}</small>
          </header>
          {team.items.length ? (
            <ul className="rows inner-rows">
              {team.items.map((member) => (
                <li className="between" key={member.id}>
                  <div className="person">
                    <Face name={member.name} />
                    <span>
                      <strong>{nameOf(member)}</strong>
                      {member.name && <small>{member.email}</small>}
                      <small>{member.roles.map((role) => t.roles[role][0]).join(', ')}</small>
                    </span>
                  </div>
                  <span className="actions">
                    {member.status !== 'active' && (
                      <span className={member.status === 'expired' ? 'tag warn' : 'tag calm'}>
                        {t.status[member.status]}
                      </span>
                    )}
                    {user.mfa_verified && (
                      <Menu
                        className="icon-btn"
                        label={t.options(nameOf(member))}
                        button={<Icon name="dots" />}
                      >
                        <button type="button" onClick={() => setOpen({ kind: 'change', member })}>
                          <Icon name="edit" />
                          {t.change}
                        </button>
                        {member.status !== 'active' && team.available && (
                          <button
                            type="button"
                            onClick={() =>
                              act(
                                () => api('POST', `/team/members/${member.id}/invite`),
                                t.invited(member.email),
                              )
                            }
                          >
                            <Icon name="redo" />
                            {t.resend}
                          </button>
                        )}
                        <button type="button" onClick={() => setOpen({ kind: 'remove', member })}>
                          <Icon name="trash" />
                          {t.remove}
                        </button>
                      </Menu>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="nothing">
              <p>{t.none}</p>
              <p className="sub">{t.noneText}</p>
            </div>
          )}
        </section>
      )}
      <p className="sub">{t.owner}</p>
      {open?.kind === 'invite' && <MemberDialog onClose={close} />}
      {open?.kind === 'change' && <MemberDialog member={open.member} onClose={close} />}
      {open?.kind === 'remove' && <RemoveDialog member={open.member} onClose={close} />}
    </Shell>
  );
}

/** Lädt jemanden ein oder ändert die Rollen von `member`. */
function MemberDialog({ member, onClose }: { member?: TeamMember; onClose: () => void }) {
  const t = useMessages().team;
  const { say, refresh } = useArea();
  const { run, pending, error, setError } = useAction();
  const [email, setEmail] = useState('');
  const [roles, setRoles] = useState<TeamRole[]>(member?.roles ?? []);
  const [wrong, setWrong] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const group = useRef<HTMLFieldSetElement>(null);
  const failEmail = (text: string) => {
    setWrong(text);
    field.current?.focus();
  };
  const save = () => {
    setWrong('');
    setError('');
    if (!member && !(email.trim() && field.current!.checkValidity())) return failEmail(t.emailMissing);
    if (!roles.length) {
      setError(t.rolesMissing);
      group.current?.querySelector('input')?.focus();
      return;
    }
    void run('save', async () => {
      try {
        if (member) await api('PATCH', `/team/members/${member.id}`, { roles });
        else await api('POST', '/team/members', { email: email.trim(), roles });
      } catch (err) {
        const code = err instanceof ApiError ? err.fields.email : undefined;
        if (!code) throw err;
        failEmail((t.emailErrors as Record<string, string>)[code] ?? t.emailMissing);
        return;
      }
      onClose();
      refresh();
      say(member ? t.changed : t.invited(email.trim()));
    });
  };
  return (
    <Dialog title={member ? t.changeTitle(nameOf(member)) : t.inviteTitle} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        {!member && (
          <div className="field">
            <label htmlFor="team-email">{t.email}</label>
            <input
              ref={field}
              id="team-email"
              type="email"
              autoComplete="off"
              maxLength={254}
              value={email}
              onChange={({ target }) => {
                setEmail(target.value);
                setWrong('');
              }}
              aria-invalid={Boolean(wrong)}
              aria-describedby="team-email-hint team-email-error"
            />
            <small id="team-email-hint">{t.emailHint}</small>
            <p className="err" id="team-email-error" role="alert">
              {wrong}
            </p>
          </div>
        )}
        <fieldset ref={group} className="stack" aria-describedby="team-roles-error">
          <legend>{t.choose}</legend>
          {TEAM_ROLES.map((role) => (
            <label className="check boxed" key={role}>
              <input
                type="checkbox"
                checked={roles.includes(role)}
                onChange={({ target }) => {
                  setError('');
                  setRoles((list) => (target.checked ? [...list, role] : list.filter((r) => r !== role)));
                }}
              />
              <span>
                <strong>{t.roles[role][0]}</strong>
                <small>{t.roles[role][1]}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="err" id="team-roles-error" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button className="btn primary" aria-disabled={pending !== null}>
            {member ? t.save : t.send}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function RemoveDialog({ member, onClose }: { member: TeamMember; onClose: () => void }) {
  const t = useMessages().team;
  const { say, refresh } = useArea();
  const { run, pending, error } = useAction();
  const name = nameOf(member);
  return (
    <Dialog title={t.removeTitle(name)} onClose={onClose}>
      <p>{member.status === 'active' ? t.removeText : t.removeInvite}</p>
      <p className="err" role="alert">
        {error}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {t.cancel}
        </button>
        <button
          type="button"
          className="btn danger"
          aria-disabled={pending !== null}
          onClick={() =>
            run('remove', async () => {
              await api('DELETE', `/team/members/${member.id}`);
              onClose();
              refresh();
              say(t.removed(name));
            })
          }
        >
          {t.remove}
        </button>
      </div>
    </Dialog>
  );
}
