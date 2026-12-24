import type { Metadata } from 'next';
import { AccountDetail } from '@/components/admin/account-detail';
import { loadAdmin, requireStaff } from '@/lib/admin';
import { getMessages } from '@/lib/server';
import type { AdminUserDetail } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.accounts };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = encodeURIComponent((await params).id);
  const user = await requireStaff(`/admin/konten/${id}`, 'admin');
  return <AccountDetail user={user} detail={await loadAdmin<AdminUserDetail>(`/users/${id}`)} />;
}
