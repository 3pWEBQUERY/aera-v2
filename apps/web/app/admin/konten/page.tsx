import type { Metadata } from 'next';
import { Accounts } from '@/components/admin/accounts';
import { loadAdmin, readCursor, requireStaff } from '@/lib/admin';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import type { AdminUser, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.accounts };
}

const TABS = {
  creator: 'creator',
  mitglieder: 'member',
  gaeste: 'guest',
  team: 'team',
  gesperrt: 'suspended',
} as const;

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff('/admin/konten', 'admin');
  const { gruppe, suche } = await searchParams;
  const query = typeof suche === 'string' ? suche.trim().slice(0, 100) : '';
  // Gesucht wird immer über alle.
  const tab = query ? 'all' : (TABS[gruppe as keyof typeof TABS] ?? 'all');
  const cursor = await readCursor(searchParams);
  const accounts = await loadAdmin<ApiPage<AdminUser> & { total: number }>('/users', {
    group: tab === 'all' ? undefined : tab,
    query,
    cursor,
  });
  return <Accounts user={user} {...accounts} tab={tab} query={query} paged={cursor !== undefined} />;
}
