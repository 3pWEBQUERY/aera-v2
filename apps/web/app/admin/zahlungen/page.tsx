import type { Metadata } from 'next';
import { Payments } from '@/components/admin/payments';
import { loadAdmin, readCursor, requireStaff } from '@/lib/admin';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import type { Page as ApiPage, PlanPayment, RiskPayment } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.payments };
}

const TABS = { erstattungen: 'refunds', verdacht: 'risk', alle: 'all' } as const;
const FILTERS = {
  disputes: { has_dispute: 'true' },
  refunds: { has_refund: 'true' },
  risk: { risk_level: 'elevated,highest' },
  all: {},
};

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff('/admin/zahlungen', 'admin');
  const { ansicht, beleg } = await searchParams;
  const receipt = typeof beleg === 'string' ? beleg.trim().slice(0, 60) : '';
  const tab = receipt ? 'all' : (TABS[ansicht as keyof typeof TABS] ?? 'disputes');
  const cursor = await readCursor(searchParams);
  const payments = await loadAdmin<ApiPage<RiskPayment | PlanPayment>>('/payments', {
    ...FILTERS[tab],
    receipt_number: receipt,
    cursor,
  });
  return <Payments user={user} {...payments} tab={tab} receipt={receipt} paged={cursor !== undefined} />;
}
