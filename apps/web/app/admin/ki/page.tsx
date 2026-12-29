import type { AiReport } from '@aera/core/ai';
import type { Metadata } from 'next';
import { AiAdmin } from '@/components/admin/ai';
import { loadAdmin, requireStaff } from '@/lib/admin';
import { AI_PERIODS } from '@/lib/admin-ai';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.ai };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { tage } = await searchParams;
  const days = AI_PERIODS.find((n) => String(n) === tage) ?? 30;
  const user = await requireStaff(`/admin/ki?tage=${days}`, 'admin');
  const report = await loadAdmin<AiReport>('/ai', { days: String(days) });
  return <AiAdmin user={user} report={report} />;
}
