'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { CommunityNotice, NoticePage } from '@/lib/community';
import { announce } from '@/lib/realtime';
import { useLocale, useMessages } from '../i18n';
import { Icon, type IconName } from '../icons';
import { useAction } from '../use-action';
import { Time } from './parts';

const ICONS: Record<CommunityNotice['kind'], IconName> = {
  reply: 'community',
  mention: 'at',
  approved: 'ok',
  removed: 'trash',
  post_comment: 'chat',
  question: 'help',
};

/** Antworten, Erwähnungen und Entscheide der Moderation aus allen Foren, dazu Kommentare zu den eigenen Beiträgen. */
export function Notices({ first, sites }: { first: NoticePage; sites: Record<string, string> }) {
  const t = useMessages();
  const n = t.forum.notices;
  const locale = useLocale();
  const router = useRouter();
  const [read, setRead] = useState(false);
  const { run, pending, error } = useAction();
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
        {first.items.length ? (
          <ul className="notices">
            {first.items.map((notice) => {
              const fresh = !notice.read && !read;
              return (
                <li key={notice.id} className={fresh ? 'fresh' : undefined}>
                  <Icon name={ICONS[notice.kind]} />
                  <a href={`${sites[notice.creator.handle]}${notice.path}`}>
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
                      {notice.creator.name}, <Time at={notice.created_at} locale={locale} />
                    </small>
                  </a>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="sub">{n.none}</p>
        )}
      </section>
    </>
  );
}
