import { toLocal } from '@aera/core/time';
import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { Income } from '@/components/studio/income';
import { Locked } from '@/components/studio/member-parts';
import { loadArea } from '@/lib/area';
import { PAYMENT_KINDS, periodDays, PERIODS } from '@/lib/income';
import type { SearchParams } from '@/lib/paths';
import { getMessages } from '@/lib/server';
import { loadBalance, loadPayments, loadPayouts, loadStatements } from '@/lib/studio';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.income };
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { art, zeit, cursor } = await searchParams;
  const data = await loadArea('/studio/einnahmen');
  if (!data.user.mfa_verified)
    return (
      <AreaProvider data={data}>
        <Locked view="income" />
      </AreaProvider>
    );
  const filter = {
    kind: PAYMENT_KINDS.find((kind) => kind === art),
    period: PERIODS.find((period) => period === zeit) ?? 'all',
  };
  const from = typeof cursor === 'string' ? cursor : undefined;
  const [balance, payouts, statements, { items, next_cursor }] = await Promise.all([
    loadBalance(),
    loadPayouts(),
    loadStatements(),
    loadPayments({
      kind: filter.kind,
      ...periodDays(filter.period, toLocal(new Date(), data.user.time_zone).day),
      cursor: from,
    }),
  ]);
  return (
    <AreaProvider data={data}>
      <Income
        balance={balance}
        payouts={payouts}
        statements={statements}
        payments={items}
        filter={filter}
        older={next_cursor}
        paged={from !== undefined}
      />
    </AreaProvider>
  );
}
