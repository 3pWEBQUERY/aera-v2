'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { NoticePage } from '@/lib/community';
import { announce, useRealtime } from '@/lib/realtime';
import { useMessages } from './i18n';
import { Icon } from './icons';

/** Zählt an der Glocke nicht mehr, was gerade vor einem steht. */
export function SeenComments({ postId }: { postId?: string }) {
  useEffect(() => {
    api('POST', '/community-notices/read', { kind: 'post_comment', post_id: postId }).then(
      () => announce({ type: 'resume' }),
      () => {},
    );
  }, [postId]);
  return null;
}

/** Glocke mit den Mitteilungen aus Foren und Beiträgen, laufend nachgeführt (FO-12). */
export function NoticeBell({ initial, here }: { initial: number; here: boolean }) {
  const t = useMessages().forum.notices;
  const [unread, setUnread] = useState(initial);
  useRealtime((event) => {
    if (event.type !== 'community' && event.type !== 'resume') return;
    // Die Zahl ist nur ein Hinweis; die nächste Meldung versucht es wieder.
    api<NoticePage>('GET', '/community-notices?limit=1').then(
      (page) => setUnread(page.unread),
      () => {},
    );
  });
  return (
    <Link
      href="/mitteilungen"
      className="icon-btn notice-bell"
      aria-label={unread ? t.unread(unread) : t.title}
      aria-current={here ? 'page' : undefined}
    >
      <Icon name="bell" />
      {unread > 0 && <b aria-hidden="true">{unread}</b>}
    </Link>
  );
}
