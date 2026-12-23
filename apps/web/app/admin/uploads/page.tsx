import type { Metadata } from 'next';
import { Uploads } from '@/components/admin/uploads';
import { loadAdmin, readCursor, requireStaff } from '@/lib/admin';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import type { ContentScan, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.uploads };
}

const TABS = { freigegeben: 'clean', gesperrt: 'flagged' } as const;

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff('/admin/uploads');
  const { stand } = await searchParams;
  const tab = TABS[stand as keyof typeof TABS] ?? 'pending';
  const cursor = await readCursor(searchParams);
  const scans = await loadAdmin<ApiPage<ContentScan>>('/scans', {
    result: tab,
    // Was ein Dienst für gut befindet, muss niemand nachlesen. Seine Treffer schon.
    kind: tab === 'flagged' ? undefined : 'manual_sample',
    cursor,
    limit: '24',
  });
  return <Uploads user={user} {...scans} tab={tab} paged={cursor !== undefined} />;
}
