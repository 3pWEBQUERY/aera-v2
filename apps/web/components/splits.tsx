'use client';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { imagePath } from '@/lib/images';
import { confirmPath } from '@/lib/paths';
import { postDate } from '@/lib/post-time';
import type { CollabPartner, MySplits, Split, User } from '@/lib/types';
import { initials } from './creator-page';
import { Dialog } from './dialog';
import { useLocale, useMessages } from './i18n';
import { useAction } from './use-action';

/** «Beat Tape», «Mitgliedschaften und Trinkgeld»: worum es geht. */
export function useAbout() {
  const { splits: t, area } = useMessages();
  const locale = useLocale();
  return ({ target, kinds }: Split) =>
    target
      ? t.quoted(target.title || area.untitled)
      : new Intl.ListFormat(locale).format(kinds.map((kind) => t.kindShort[kind]));
}
/** 1250 Basispunkte als «12.5». */
export const percentOf = ({ share_bps }: Pick<Split, 'share_bps'>) => String(share_bps / 100);

export const PartnerFace = ({ partner }: { partner: Pick<CollabPartner, 'name' | 'avatar'> }) => (
  <span className="face" aria-hidden="true">
    {partner.avatar ? <img src={imagePath(partner.avatar)} alt="" /> : initials(partner.name)}
  </span>
);
export const SplitFace = ({ split }: { split: Split }) => (
  <PartnerFace partner={split.partner ?? { name: split.email ?? '', avatar: null }} />
);

/** Hinweis mit einem Weg weiter, bevor etwas geht. */
export const SplitHint = ({
  text: [title, text],
  children,
}: {
  text: string[];
  children: React.ReactNode;
}) => (
  <div className="blank">
    <span>
      <strong>{title}</strong>
      {text && <small>{text}</small>}
    </span>
    {children}
  </div>
);
export function SecondFactorLink({ user, path }: { user: User; path: string }) {
  const { team } = useMessages();
  return (
    <Link
      className="btn primary"
      href={user.mfa_enabled ? `${confirmPath(path)}&vorab=1` : '/konto/sicherheit'}
    >
      {user.mfa_enabled ? team.confirmAction : team.secureAction}
    </Link>
  );
}

/** Angebotene und laufende Anteile, die diese Person bekommt: annehmen, ablehnen, aufgeben (P-1, P-3). */
export function ReceivedSplits({
  mine,
  user,
  say,
}: {
  mine: MySplits;
  user: User;
  say: (text: string) => void;
}) {
  const { area, splits: t } = useMessages();
  const locale = useLocale();
  const router = useRouter();
  const about = useAbout();
  const [leaving, setLeaving] = useState<Split | null>(null);
  const { run, pending, error } = useAction();
  const day = (at: string) => postDate(at, user.time_zone, locale);
  const ready = mine.payout_ready && user.mfa_verified;
  const change = (action: () => Promise<unknown>, done: string) =>
    run('change', async () => {
      await action();
      setLeaving(null);
      say(done);
      router.refresh();
    });
  const drop = (split: Split, done: string) => change(() => api('DELETE', `/me/splits/${split.id}`), done);
  return (
    <>
      <ul>
        {mine.items.map((split) => {
          const name = split.partner?.name ?? '';
          return (
            <li className="post-row refer-row" key={split.id}>
              <SplitFace split={split} />
              <span className="post-info">
                <strong>
                  {split.partner?.url ? (
                    <a href={split.partner.url} target="_blank" rel="noopener">
                      {name}
                    </a>
                  ) : (
                    name
                  )}
                </strong>
                <small>{t.gives(percentOf(split), about(split))}</small>
                <small>
                  {[
                    split.role,
                    split.status === 'active'
                      ? t.since(day(split.accepted_at!))
                      : split.expires_at && t.until(day(split.expires_at)),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              <span className="refer-actions">
                {split.status === 'active' ? (
                  <button
                    type="button"
                    className="btn small"
                    aria-label={`${t.end}: ${name}, ${about(split)}`}
                    onClick={() => setLeaving(split)}
                  >
                    {t.end}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn small"
                      aria-label={`${t.decline}: ${name}, ${about(split)}`}
                      aria-disabled={pending !== null}
                      onClick={() => void drop(split, t.declined)}
                    >
                      {t.decline}
                    </button>
                    {ready && (
                      <button
                        type="button"
                        className="btn small primary"
                        aria-label={`${t.accept}: ${name}, ${about(split)}`}
                        aria-disabled={pending !== null}
                        onClick={() =>
                          void change(() => api('POST', `/me/splits/${split.id}/accept`), t.accepted)
                        }
                      >
                        {t.accept}
                      </button>
                    )}
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="err" role="alert">
        {!leaving && error}
      </p>
      {leaving && (
        <Dialog title={t.leaveTitle(leaving.partner?.name ?? '')} onClose={() => setLeaving(null)}>
          <p>{t.leaveText}</p>
          <p className="err" role="alert">
            {error}
          </p>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setLeaving(null)}>
              {area.cancel}
            </button>
            <button
              type="button"
              className="btn danger"
              aria-disabled={pending !== null}
              onClick={() => void drop(leaving, t.ended)}
            >
              {t.end}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Seite für Eingeladene, die noch keine eigene Seite haben. */
export function Invitee({ mine, user }: { mine: MySplits; user: User }) {
  const { splits: t } = useMessages();
  const [said, setSaid] = useState('');
  return (
    <div className="stack">
      <p className={said ? 'ok-line' : 'vh'} role="status">
        {said}
      </p>
      {mine.items.length ? (
        <>
          {!mine.has_page && (
            <SplitHint text={t.needsPage}>
              <Link className="btn primary" href="/start">
                {t.needsPageAction}
              </Link>
            </SplitHint>
          )}
          <section className="panel" aria-label={t.title}>
            <ReceivedSplits mine={mine} user={user} say={setSaid} />
          </section>
        </>
      ) : (
        <div className="panel nothing">
          <p>{t.empty}</p>
          <p className="sub">{t.emptyText(user.email)}</p>
        </div>
      )}
    </div>
  );
}
