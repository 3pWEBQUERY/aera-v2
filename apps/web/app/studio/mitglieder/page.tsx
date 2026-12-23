import { memberFilter } from '@aera/core/members';
import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Members } from '@/components/studio/members';
import { Locked } from '@/components/studio/member-parts';
import { loadArea } from '@/lib/area';
import { fromAddress } from '@/lib/members';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { loadMembers, loadSegments } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.people };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const data = await loadArea('/studio/mitglieder');
  if (!data.user.mfa_verified)
    return (
      <AreaProvider data={data}>
        <Locked view="people" />
      </AreaProvider>
    );
  // Ein ungültiger Wert in der Adresse zählt wie keiner.
  const filter = memberFilter.catch({}).parse(fromAddress(params));
  const cursor = typeof params.cursor === 'string' ? params.cursor : undefined;
  const [{ items, next_cursor }, segments] = await Promise.all([loadMembers(filter, cursor), loadSegments()]);
  return (
    <AreaProvider data={data}>
      <Members
        members={items}
        segments={segments}
        filter={filter}
        older={next_cursor}
        paged={cursor !== undefined}
      />
    </AreaProvider>
  );
}
