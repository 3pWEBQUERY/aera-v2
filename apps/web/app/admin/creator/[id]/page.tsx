import type { Metadata } from 'next';
import { CreatorDetail } from '@/components/admin/creator-detail';
import { loadAdmin, requireStaff } from '@/lib/admin';
import { getMessages } from '@/lib/server';
import type { AdminCreatorDetail } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.creators };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = encodeURIComponent((await params).id);
  const user = await requireStaff(`/admin/creator/${id}`);
  return <CreatorDetail user={user} detail={await loadAdmin<AdminCreatorDetail>(`/creators/${id}`)} />;
}
