import type { Metadata } from 'next';
import { Notices } from '@/components/admin/notices';
import { loadAdmin, readCursor, requireStaff } from '@/lib/admin';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import type { Page as ApiPage, SystemMessage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.notices };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff('/admin/plattform/hinweise', 'admin');
  const cursor = await readCursor(searchParams);
  const messages = await loadAdmin<ApiPage<SystemMessage>>('/system-messages', { cursor });
  return <Notices user={user} {...messages} now={Date.now()} paged={cursor !== undefined} />;
}
