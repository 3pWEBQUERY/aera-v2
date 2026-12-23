import type { Metadata } from 'next';
import { Actions } from '@/components/admin/actions';
import { loadAdmin, readCursor, requireStaff } from '@/lib/admin';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import type { ModerationAction, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.actions };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff('/admin/massnahmen');
  const cursor = await readCursor(searchParams);
  const actions = await loadAdmin<ApiPage<ModerationAction>>('/moderation-actions', { cursor });
  return <Actions user={user} {...actions} paged={cursor !== undefined} />;
}
