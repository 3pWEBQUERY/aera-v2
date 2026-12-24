import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AreaProvider } from '@/components/area/area';
import { Languages } from '@/components/studio/languages';
import { loadArea } from '@/lib/area';
import { getMessages, serverApi } from '@/lib/server';
import type { PageTranslation } from '@/lib/types';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).studio.languages };
}

export default async function Page() {
  const data = await loadArea('/studio/sprachen');
  const translation = await serverApi<PageTranslation>('/creators/me/translation');
  if (!translation) redirect('/anmelden');
  return (
    <AreaProvider data={data}>
      <Languages key={translation.locale} translation={translation} />
    </AreaProvider>
  );
}
