import type { Metadata } from 'next';
import { SupportForm } from '@/components/admin/support';
import { requireStaff } from '@/lib/admin';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.support };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff('/admin/support', 'admin');
  const { konto } = await searchParams;
  return <SupportForm user={user} account={typeof konto === 'string' ? konto : ''} />;
}
