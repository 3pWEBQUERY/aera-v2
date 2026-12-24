import { addDays, toLocal } from '@aera/core/time';
import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { ForumStats } from '@/components/studio/forum-stats';
import { loadArea } from '@/lib/area';
import { loadForumSettings } from '@/lib/forum';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { PERIOD_DAYS } from '@/lib/stats';
import { loadForumAnalytics } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).forumStudio.stats.title };
}

/** Auswertung der Foren (FO-20). */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { tage, forum } = await searchParams;
  const [data, forums] = await Promise.all([loadArea('/studio/forum/auswertung'), loadForumSettings()]);
  const days = PERIOD_DAYS.find((n) => String(n) === tage) ?? 30;
  const chosen = forums.find(({ id }) => id === forum)?.id;
  const to = toLocal(new Date(), data.user.time_zone).day;
  const from = addDays(to, 1 - days);
  const [now, before] = await Promise.all([
    loadForumAnalytics(from, to, chosen),
    loadForumAnalytics(addDays(from, -days), addDays(from, -1), chosen),
  ]);
  return (
    <AreaProvider data={data}>
      <ForumStats
        days={days}
        now={now}
        before={before}
        chosen={chosen}
        forums={forums.map(({ id, name }) => ({ id, name }))}
      />
    </AreaProvider>
  );
}
