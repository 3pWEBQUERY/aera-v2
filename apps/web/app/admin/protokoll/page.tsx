import type { Metadata } from 'next';
import { AuditLog } from '@/components/admin/audit-log';
import { loadAdmin, readCursor, requireStaff } from '@/lib/admin';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import type { AuditEntry, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.log };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff('/admin/protokoll', 'admin');
  const cursor = await readCursor(searchParams);
  const entries = await loadAdmin<ApiPage<AuditEntry>>('/audit-log', { cursor, limit: '50' });
  return <AuditLog user={user} {...entries} paged={cursor !== undefined} />;
}
