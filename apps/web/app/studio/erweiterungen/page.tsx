import type { StudioKit } from '@aera/core/ecosystem';
import { AreaProvider } from '@/components/area/area';
import { Ecosystem } from '@/components/ecosystem/studio';
import { loadArea } from '@/lib/area';
import { webOrigin } from '@/lib/config';
import { getLocale, serverApi } from '@/lib/server';
import { notFound } from 'next/navigation';

export async function generateMetadata() {
  return { title: (await getLocale()) === 'de' ? 'Erweiterungen' : 'Extensions' };
}
export default async function Page({ searchParams }: { searchParams: Promise<{ bereich?: string }> }) {
  const { bereich } = await searchParams;
  const target = bereich === 'sponsoring' || bereich === 'api' ? '?bereich=' + bereich : '';
  const data = await loadArea('/studio/erweiterungen' + target);
  const initial = await serverApi<StudioKit>('/ecosystem/studio');
  if (!initial) notFound();
  return (
    <AreaProvider data={data}>
      <Ecosystem initial={initial} origin={webOrigin()} start={bereich} />
    </AreaProvider>
  );
}
