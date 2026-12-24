import { addDays, toLocal } from '@aera/core/time';
import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Stats } from '@/components/studio/stats';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { PERIOD_DAYS } from '@/lib/stats';
import { loadAnalytics, loadCohorts } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.stats };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { tage } = await searchParams;
  const data = await loadArea('/studio/auswertungen');
  const days = PERIOD_DAYS.find((n) => String(n) === tage) ?? 30;
  const to = toLocal(new Date(), data.user.time_zone).day;
  const from = addDays(to, 1 - days);
  const [now, before, cohorts] = await Promise.all([
    loadAnalytics(from, to),
    loadAnalytics(addDays(from, -days), addDays(from, -1)),
    loadCohorts(),
  ]);
  return (
    <AreaProvider data={data}>
      <Stats days={days} now={now} before={before} cohorts={cohorts} />
    </AreaProvider>
  );
}
