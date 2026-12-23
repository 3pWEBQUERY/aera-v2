import type { Metadata } from 'next';
import { Flags } from '@/components/admin/platform';
import { loadAdmin, requireStaff } from '@/lib/admin';
import { getMessages } from '@/lib/server';
import type { FeatureFlag, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.platform };
}

export default async function Page() {
  const user = await requireStaff('/admin/plattform', 'admin');
  const { items } = await loadAdmin<ApiPage<FeatureFlag>>('/feature-flags');
  return <Flags user={user} flags={items} />;
}
