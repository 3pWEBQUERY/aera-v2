import type { Metadata } from 'next';
import { ReportDetail } from '@/components/admin/report-detail';
import { loadAdmin, requireStaff } from '@/lib/admin';
import { getMessages } from '@/lib/server';
import type { AdminReportDetail } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.types.report };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = encodeURIComponent((await params).id);
  const user = await requireStaff(`/admin/meldungen/${id}`);
  return <ReportDetail user={user} detail={await loadAdmin<AdminReportDetail>(`/reports/${id}`)} />;
}
