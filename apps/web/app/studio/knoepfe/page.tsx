import { creatorUrl } from '@aera/core/page';
import type { Metadata } from 'next';
import { AreaProvider } from '@/components/area/area';
import { BuyButtons } from '@/components/studio/buy-buttons';
import { loadArea } from '@/lib/area';
import { webOrigin } from '@/lib/config';
import { getMessages } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.buttons };
}

export default async function Page() {
  const data = await loadArea('/studio/knoepfe');
  return (
    <AreaProvider data={data}>
      {/* Nicht die eigene Domain: Die Kasse steht nur unter name.<Domain>. */}
      <BuyButtons home={creatorUrl(webOrigin(), data.creator.handle)} />
    </AreaProvider>
  );
}
