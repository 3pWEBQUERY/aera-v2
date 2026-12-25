import { AreaProvider } from '@/components/area/area';
import { Shell } from '@/components/studio/shell';
import { Shipping } from '@/components/shop/shipping';
import { loadArea } from '@/lib/area';
import { getMessages } from '@/lib/server';
export async function generateMetadata() {
  return { title: (await getMessages()).studio.shipping };
}
export default async function Page() {
  return (
    <AreaProvider data={await loadArea('/studio/versand')}>
      <Shell view="shipping">
        <Shipping />
      </Shell>
    </AreaProvider>
  );
}
