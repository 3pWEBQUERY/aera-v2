import type { Desk } from '@aera/core/episodes';
import { AreaProvider } from '@/components/area/area';
import { heading } from '@/components/episodes/formats';
import { Director } from '@/components/episodes/director';
import { loadArea } from '@/lib/area';
import { webOrigin } from '@/lib/config';
import { getLocale, serverApi } from '@/lib/server';
import { notFound } from 'next/navigation';

export async function generateMetadata() {
  return { title: heading((await getLocale()) === 'de') };
}
export default async function Page({ searchParams }: { searchParams: Promise<{ start?: string }> }) {
  const data = await loadArea('/studio/serien');
  const desk = await serverApi<Desk>('/episodes/studio');
  if (!desk) notFound();
  return (
    <AreaProvider data={data}>
      <Director initial={desk} origin={webOrigin()} welcome={(await searchParams).start === '1'} />
    </AreaProvider>
  );
}
