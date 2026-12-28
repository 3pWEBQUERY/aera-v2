import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Domains } from '@/components/studio/domains';
import { loadArea } from '@/lib/area';
import { namecheapLink } from '@/lib/namecheap';
import { getMessages, serverApi } from '@/lib/server';
import type { Domain, Page as ApiPage } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.domain };
}

export default async function Page() {
  const data = await loadArea('/studio/domain');
  const domains = await serverApi<ApiPage<Domain>>('/domains');
  if (!domains) notFound();
  return (
    <AreaProvider data={data}>
      <Domains first={domains.items} namecheap={namecheapLink(process.env.NAMECHEAP_AFFILIATE_URL)} />
    </AreaProvider>
  );
}
