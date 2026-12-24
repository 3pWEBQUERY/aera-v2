import type { Metadata } from 'next';
import { creatorUrl } from '@aera/core/page';
import { FanShell } from '@/components/fan-shell';
import { ReadingList } from '@/components/reading-list';
import { webOrigin } from '@/lib/config';
import { getMessages, requireUser, serverApi } from '@/lib/server';
import type { ReadingItem } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).reading.title };
}

/** Leseliste (F-8): gemerkte Beiträge, auch ohne Verbindung. */
export default async function Page() {
  const user = await requireUser('/leseliste');
  const [t, list] = await Promise.all([
    getMessages(),
    serverApi<{ items: ReadingItem[] }>('/library/reading-list'),
  ]);
  const items = (list?.items ?? []).map((item) => ({
    ...item,
    href: `${creatorUrl(webOrigin(), item.creator.handle)}/beitrag/${item.slug}`,
  }));
  return (
    <FanShell view="library" user={user} title={t.reading.title}>
      <ReadingList items={items} userId={user.id} />
    </FanShell>
  );
}
