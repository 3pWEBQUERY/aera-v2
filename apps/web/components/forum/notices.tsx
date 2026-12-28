'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { CommunityNotice, NoticePage } from '@/lib/community';
import { imagePath } from '@/lib/images';
import { announce, useRealtime } from '@/lib/realtime';
import { initials } from '../creator-page';
import { useLocale, useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { useAction } from '../use-action';
import { Time } from './parts';

const ICONS: Record<CommunityNotice['kind'], IconName> = {
  topic: 'community',
  announcement: 'bell',
  reply: 'community',
  mention: 'at',
  approved: 'ok',
  removed: 'trash',
  post_comment: 'chat',
  question: 'help',
};

function NoticeAvatar({ notice }: { notice: CommunityNotice }) {
  const [failed, setFailed] = useState<string>();
  const icon = ICONS[notice.kind];
  const src = notice.actor_avatar ? imagePath(notice.actor_avatar) : null;
  if (notice.actor === null && !src) {
    return (
      <span className="face" aria-hidden="true">
        <Icon name={icon} />
      </span>
    );
  }
  return (
    <span className="notice-avatar" aria-hidden="true">
      <span className="face">
        {src && src !== failed ? (
          <img
            key={src}
            src={src}
            alt=""
            width={44}
            height={44}
            loading="lazy"
            ref={(img) => {
              // Auch Ladefehler vor der Hydrierung abfangen.
              if (img?.complete && !img.naturalWidth) setFailed(src);
            }}
            onError={() => setFailed(src)}
          />
        ) : notice.actor ? (
          initials(notice.actor)
        ) : (
          <Icon name="person" />
        )}
      </span>
      <span className="notice-kind">
        <Icon name={icon} size={13} />
      </span>
    </span>
  );
}

export function NoticeRow({
  notice,
  site,
  fresh,
  time,
}: {
  notice: CommunityNotice;
  site: string;
  fresh: boolean;
  time?: string;
}) {
  const t = useMessages();
  const n = t.forum.notices;
  const locale = useLocale();
  return (
    <li className={fresh ? 'fresh' : undefined}>
      <NoticeAvatar notice={notice} />
      <a href={`${site}${notice.path}`}>
        <strong>
          {fresh && <span className="vh">{n.fresh}: </span>}
          {n.kinds[notice.kind](
            notice.actor || t.comments.unnamed,
            (notice.post ?? notice.thread)?.title ?? '',
          )}
        </strong>
        {notice.excerpt && <span className="clamp">{notice.excerpt}</span>}
        {notice.reason && (
          <span>
            {t.forum.reason}: {notice.reason}
          </span>
        )}
        <small>
          {notice.creator.name},{' '}
          {time ? (
            <time dateTime={notice.created_at}>{time}</time>
          ) : (
            <Time at={notice.created_at} locale={locale} />
          )}
        </small>
      </a>
    </li>
  );
}

/** Antworten, Erwähnungen und Entscheide der Moderation aus allen Foren, dazu Kommentare zu den eigenen Beiträgen. */
export function Notices({ first, sites }: { first: NoticePage; sites: Record<string, string> }) {
  const t = useMessages();
  const n = t.forum.notices;
  const router = useRouter();
  const [read, setRead] = useState(false);
  const { run, pending, error } = useAction();
  const empty = first.items.length === 0;
  useRealtime((event) => {
    if (event.type === 'community' || event.type === 'resume') router.refresh();
  }, empty);

  if (empty) {
    return (
      <section className="panel notices-empty" aria-labelledby="notices-empty-title">
        <img src="/fan/notices.webp" width="720" height="480" alt="" fetchPriority="high" />
        <h2 id="notices-empty-title">{n.none}</h2>
        <p>{n.emptyText}</p>
        <div className="notices-actions">
          <Link className="btn primary" href="/entdecken">
            <Icon name="discover" size={18} />
            {t.member.discover}
          </Link>
          <Link className="btn" href="/konto/benachrichtigungen">
            <Icon name="settings" size={18} />
            {n.settings}
          </Link>
        </div>
      </section>
    );
  }

  return (
    <>
      {first.unread > 0 && !read && (
        <button
          type="button"
          className="btn small self-start"
          aria-disabled={pending !== null}
          onClick={() =>
            run('read', async () => {
              await api('POST', '/community-notices/read', {});
              setRead(true);
              announce({ type: 'resume' });
              router.refresh();
            })
          }
        >
          {n.readAll}
        </button>
      )}
      <p className="err" role="alert">
        {error}
      </p>
      <section className="panel spill" aria-label={n.title}>
        <ul className="notices">
          {first.items.map((notice) => (
            <NoticeRow
              key={notice.id}
              notice={notice}
              site={sites[notice.creator.handle]!}
              fresh={!notice.read && !read}
            />
          ))}
        </ul>
      </section>
    </>
  );
}
