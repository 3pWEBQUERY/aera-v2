import { addDays, toLocal } from '@aera/core/time';
import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Start } from '@/components/studio/start';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { OVERVIEW_DAYS } from '@/lib/stats';
import { loadDays, loadOverview, loadRecentActivity, loadScheduled } from '@/lib/studio';
import { may, mayOpen } from '@/lib/team';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).area.studio };
}
/** So viele Zeilen haben neben dem Diagramm Platz. */
const ROWS = 4;

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { tage } = await searchParams;
  const data = await loadArea('/studio');
  const { user, home } = data;
  const days = OVERVIEW_DAYS.find((n) => String(n) === tage) ?? OVERVIEW_DAYS[0];
  const editorial = may(user, 'editorial') && data.features.some((f) => f.key === 'posts' && f.enabled);
  const showActivity = !!home && mayOpen(user, '/studio/aktivitaet');
  const zone = user.time_zone;
  const to = toLocal(new Date(), zone).day;
  const [scheduled, overview, activity, posts] = await Promise.all([
    editorial ? loadScheduled() : [],
    home && loadOverview(days),
    showActivity ? loadRecentActivity(ROWS) : null,
    home && editorial ? loadDays([addDays(to, 1 - days), to], zone) : [],
  ]);
  return (
    <AreaProvider data={data}>
      <Start
        scheduled={scheduled}
        overview={overview}
        activity={activity?.items ?? null}
        activityMissing={showActivity && !activity}
        posts={posts
          .filter((post) => post.status === 'published')
          .map((post) => ({ day: toLocal(post.published_at!, zone).day, post }))}
      />
    </AreaProvider>
  );
}
