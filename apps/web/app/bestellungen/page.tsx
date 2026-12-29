import type { SearchParams } from '@/lib/paths';
import { FanShell } from '@/components/fan-shell';
import { Orders } from '@/components/shop/orders';
import { getMessages, requireUser } from '@/lib/server';
export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const { vor } = await searchParams;
  const before =
    typeof vor === 'string' &&
    /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(vor)
      ? vor
      : undefined;
  const user = await requireUser(before ? `/bestellungen?vor=${before}` : '/bestellungen');
  return (
    <FanShell view="library" user={user} title={(await getMessages()).studio.orders}>
      <Orders key={before} before={before} seller={false} />
    </FanShell>
  );
}
