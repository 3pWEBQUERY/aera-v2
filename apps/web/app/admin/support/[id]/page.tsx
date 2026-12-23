import type { Metadata } from 'next';
import { SupportView } from '@/components/admin/support';
import { loadAdmin, requireStaff } from '@/lib/admin';
import { getMessages } from '@/lib/server';
import type { SupportAccount } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.support };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = encodeURIComponent((await params).id);
  const user = await requireStaff(`/admin/support/${id}`, 'admin');
  const account = await loadAdmin<SupportAccount>(`/support-sessions/${id}/account`);
  return <SupportView user={user} account={account} />;
}
