import { notFound } from 'next/navigation';
import type { Library } from '@aera/core/fm';
import { FanShell } from '@/components/fan-shell';
import { Personal } from '@/components/fm/personal';
import { requireUser, serverApi } from '@/lib/server';
export default async function Page({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const { before } = await searchParams;
  const user = await requireUser('/mein-heft');
  const library = await serverApi<Library>(
    '/fm/library' + (before ? '?before=' + encodeURIComponent(before) : ''),
    'null',
  );
  if (!library) notFound();
  return (
    <FanShell view="football" user={user}>
      <Personal library={library} />
    </FanShell>
  );
}
