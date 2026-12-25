import { AreaProvider } from '@/components/area/area';
import { Shell } from '@/components/studio/shell';
import { Orders } from '@/components/shop/orders';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';
export async function generateMetadata() {
  return { title: (await getMessages()).studio.orders };
}
export default async function Page() {
  return (
    <AreaProvider data={await loadArea('/studio/bestellungen')}>
      <Shell view="orders">
        <Orders seller />
      </Shell>
    </AreaProvider>
  );
}
