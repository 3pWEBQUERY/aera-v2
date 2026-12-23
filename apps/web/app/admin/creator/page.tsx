import type { Metadata } from 'next';
import { Creators } from '@/components/admin/creators';
import { loadAdmin, readCursor, requireStaff } from '@/lib/admin';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import type { AdminCreator, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.creators };
}

const TABS = { freigegeben: 'approved', abgelehnt: 'rejected', alle: 'all' } as const;

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff('/admin/creator');
  const { stand, suche } = await searchParams;
  const query = typeof suche === 'string' ? suche.trim().slice(0, 100) : '';
  // Gesucht wird immer über alle.
  const tab = query ? 'all' : (TABS[stand as keyof typeof TABS] ?? 'pending');
  const cursor = await readCursor(searchParams);
  const creators = await loadAdmin<ApiPage<AdminCreator>>('/creators', {
    review_status: tab === 'all' ? undefined : tab,
    query,
    cursor,
  });
  return <Creators user={user} {...creators} tab={tab} query={query} paged={cursor !== undefined} />;
}
