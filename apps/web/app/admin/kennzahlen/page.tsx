import { addDays, toLocal } from '@aera/core/time';
import type { Metadata } from 'next';
import { Metrics } from '@/components/admin/metrics';
import { loadAdmin, requireStaff } from '@/lib/admin';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { PERIOD_DAYS } from '@/lib/stats';
import type { PlatformMetrics } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.metrics };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff('/admin/kennzahlen', 'admin');
  const { tage } = await searchParams;
  const days = PERIOD_DAYS.find((n) => String(n) === tage) ?? 30;
  // Die Tage der Plattform beginnen in der Schweiz um Mitternacht, wo auch immer ein Admin gerade ist.
  const to = toLocal(new Date(), 'Europe/Zurich').day;
  const from = addDays(to, 1 - days);
  const load = (start: string, end: string) =>
    loadAdmin<PlatformMetrics>('/metrics', { from: start, to: end });
  const [now, before] = await Promise.all([load(from, to), load(addDays(from, -days), addDays(from, -1))]);
  return <Metrics user={user} days={days} now={now} before={before} />;
}
