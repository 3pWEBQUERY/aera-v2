import type { Metadata } from 'next';
import { Reports } from '@/components/admin/reports';
import { loadAdmin, readCursor, requireStaff } from '@/lib/admin';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import type { AdminReport, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.reports };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff('/admin/meldungen');
  const closed = (await searchParams).stand === 'erledigt';
  const cursor = await readCursor(searchParams);
  const reports = await loadAdmin<ApiPage<AdminReport>>('/reports', {
    status: closed ? 'actioned,dismissed' : 'open,in_review',
    cursor,
  });
  return <Reports user={user} {...reports} closed={closed} paged={cursor !== undefined} now={Date.now()} />;
}
