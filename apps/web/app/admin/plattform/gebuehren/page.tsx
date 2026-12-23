import type { Metadata } from 'next';
import { Fees } from '@/components/admin/fees';
import { loadAdmin, requireStaff } from '@/lib/admin';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import type { AdminCreatorDetail, FeeRule, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).admin.fees };
}

/** Mit `creator` lässt sich eine Ausnahme für diese Seite festlegen. */
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireStaff('/admin/plattform/gebuehren', 'admin');
  const { creator: id } = await searchParams;
  const rules: FeeRule[] = [];
  let cursor: string | undefined;
  do {
    const page = await loadAdmin<ApiPage<FeeRule>>('/fee-rules', { current: 'true', limit: '100', cursor });
    rules.push(...page.items);
    cursor = page.next_cursor ?? undefined;
  } while (cursor);
  const detail =
    typeof id === 'string'
      ? await loadAdmin<AdminCreatorDetail>(`/creators/${encodeURIComponent(id)}`)
      : null;
  return <Fees user={user} rules={rules} creator={detail?.creator ?? null} />;
}
