'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { CommunityAuthor, CommunityMember } from '@/lib/community';
import { imagePath } from '@/lib/images';
import { Badges } from '../badges';
import { initials } from '../creator-page';
import { Dialog } from '../dialog';
import { useLocale, useMessages } from '../i18n';
import { useAction } from '../use-action';
import { Author, Flair, Time } from './parts';

/** Name, der das Profil öffnet. Ohne Anmeldung bleibt er Text. */
export function MemberName({
  author,
  handle,
  signedIn,
  small,
}: {
  author: CommunityAuthor;
  handle: string;
  signedIn: boolean;
  small?: boolean;
}) {
  const t = useMessages();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Author author={author} t={t} small={small} onOpen={signedIn ? () => setOpen(true) : undefined} />
      {open && <MemberDialog author={author} handle={handle} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Profil eines Mitglieds mit Abzeichen für Stufe und Dauer (C-4). */
function MemberDialog({
  author,
  handle,
  onClose,
}: {
  author: CommunityAuthor;
  handle: string;
  onClose: () => void;
}) {
  const t = useMessages();
  const f = t.forum;
  const p = f.profile;
  const locale = useLocale();
  const [member, setMember] = useState<CommunityMember | null>(null);
  const { run, error } = useAction();
  useEffect(() => {
    void run('load', async () =>
      setMember(await api<CommunityMember>('GET', `/creators/${handle}/community/members/${author.user_id}`)),
    );
  }, []);
  const name = author.name || t.comments.unnamed;
  const { role, badge, loyalty, avatar } = member ?? author;
  return (
    <Dialog title={name} onClose={onClose}>
      <div className="member-card" aria-busy={!member && !error}>
        <span className="face" aria-hidden="true">
          {avatar ? <img src={imagePath(avatar)} alt="" /> : initials(name)}
        </span>
        <div className="member-marks">
          {role !== 'member' && <span className="tag">{f.roles[role]}</span>}
          {badge && (
            <span className="fbadge">
              {badge.tier}
              <small>{f.memberSince(badge.months)}</small>
            </span>
          )}
          <Badges list={loyalty} />
          {role === 'member' && !badge && loyalty.length === 0 && <span className="sub">{p.noTier}</span>}
        </div>
      </div>
      <p className="err" role="alert">
        {error}
      </p>
      {member && (
        <dl className="member-facts">
          <div>
            <dt>{p.since}</dt>
            <dd>
              <Time at={member.since} locale={locale} />
            </dd>
          </div>
          <div>
            <dt>{p.entries}</dt>
            <dd>{member.entry_count}</dd>
          </div>
          {role !== 'creator' && (
            <div>
              <dt>{f.reputation}</dt>
              <dd>{member.reputation}</dd>
            </div>
          )}
          {member.flairs.length > 0 && (
            <div>
              <dt>{f.flairs}</dt>
              <dd>
                {member.flairs.map((flair) => (
                  <span key={flair.forum}>
                    <Flair flair={flair} /> <small>{flair.forum}</small>
                  </span>
                ))}
              </dd>
            </div>
          )}
          {member.ban && (
            <div>
              <dt>{f.moderation.banKinds[member.ban.kind]}</dt>
              <dd>
                {member.ban.reason}
                {member.ban.ends_at && (
                  <small>
                    {' '}
                    ({f.ban.until} <Time at={member.ban.ends_at} locale={locale} />)
                  </small>
                )}
              </dd>
            </div>
          )}
        </dl>
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>
          {t.area.close}
        </button>
      </div>
    </Dialog>
  );
}
