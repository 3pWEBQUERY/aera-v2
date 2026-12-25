import { creatorUrl } from '@aera/core/page';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { FanShell } from '@/components/fan-shell';
import { Notices } from '@/components/forum/notices';
import { webOrigin } from '@/lib/config';
import { loadNotices } from '@/lib/forum';
import { textParam, type SearchParams } from '@/lib/paths';
import { getMessages, requireUser } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).forum.notices.title };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser('/mitteilungen');
  const cursor = textParam((await searchParams).cursor);
  const [t, notices] = await Promise.all([getMessages(), loadNotices(cursor)]);
  if (!notices) redirect('/anmelden');
  if (cursor && !notices.items.length) redirect('/mitteilungen');
  const handles = notices.items.map((notice) => notice.creator.handle);
  return (
    <FanShell view="notices" user={user}>
      <Notices
        first={notices}
        sites={Object.fromEntries(handles.map((handle) => [handle, creatorUrl(webOrigin(), handle)]))}
      />
      {notices.next_cursor && (
        <a
          className="btn small more"
          href={`/mitteilungen?cursor=${encodeURIComponent(notices.next_cursor)}`}
        >
          {t.forum.older}
        </a>
      )}
    </FanShell>
  );
}
