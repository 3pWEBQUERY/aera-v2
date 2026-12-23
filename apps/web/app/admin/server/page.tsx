import type { Metadata } from 'next';
import { ServerPage } from '@/components/admin/server';
import { loadAdmin, requireStaff } from '@/lib/admin';
import { getMessages } from '@/lib/server';
import type { ServerStatus } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.server };
}

export default async function Page() {
  const user = await requireStaff('/admin/server', 'admin');
  return <ServerPage user={user} status={await loadAdmin<ServerStatus>('/server')} />;
}
