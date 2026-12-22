import { monthDays, toLocal } from '@aera/core/time';
import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Calendar } from '@/components/studio/calendar';
import { loadArea } from '@/lib/area';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { loadDays } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.calendar };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { monat } = await searchParams;
  const data = await loadArea('/studio/kalender');
  const zone = data.user.time_zone;
  const today = toLocal(new Date(), zone).day;
  const month =
    typeof monat === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(monat) ? monat : today.slice(0, 7);
  const days = monthDays(month);
  return (
    <AreaProvider data={data}>
      <Calendar key={month} month={month} days={days} today={today} posts={await loadDays(days, zone)} />
    </AreaProvider>
  );
}
