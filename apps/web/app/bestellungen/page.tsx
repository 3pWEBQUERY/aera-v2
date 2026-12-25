import { FanShell } from '@/components/fan-shell';
import { Orders } from '@/components/shop/orders';
import { getMessages, requireUser } from '@/lib/server';
export default async function Page() {
  const user = await requireUser('/bestellungen');
  return (
    <FanShell view="library" user={user} title={(await getMessages()).studio.orders}>
      <Orders seller={false} />
    </FanShell>
  );
}
