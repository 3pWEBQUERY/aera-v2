'use client';
import type { QueueItem } from '@/lib/community';
import type { Page } from '@/lib/types';
import { useArea } from '../area/area';
import { Queue } from '../forum/moderation';
import { useMessages } from '../i18n';
import { Shell } from './shell';

export function ForumReports({ first }: { first: Page<QueueItem> }) {
  const {
    data: { creator, user },
  } = useArea();
  const { forum, forumStudio } = useMessages();
  return (
    <Shell
      view="forum"
      title={forum.inbox.reports}
      back={{ href: '/studio/forum', label: forumStudio.stats.back }}
    >
      <section className="panel inner" aria-label={forum.inbox.reports}>
        <Queue
          status="reported"
          channel="forum"
          handle={creator.handle}
          home={creator.url}
          self={user.id}
          first={first}
        />
      </section>
    </Shell>
  );
}
